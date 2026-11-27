import { createHash, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { and, asc, desc, eq, inArray, or } from "drizzle-orm";
import {
  db,
  gameAccountsTable,
  gameLedgerTable,
  gameOwnedVehiclesTable,
  gameSaveSnapshotsTable,
  gameVehicleListingsTable,
  gameVehicleTradesTable,
} from "@workspace/db";
import { parseGameSnapshot, type GameSnapshot } from "./game-account-rules";

const MAX_BALANCE = 2_000_000_000;

export class PlayerMarketError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function hash(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function listingDto(
  listing: typeof gameVehicleListingsTable.$inferSelect,
  sellerUsername: string,
  isOwn: boolean,
) {
  return {
    id: listing.id,
    sellerUsername,
    vehicleId: listing.vehicleId,
    vehicle: listing.vehicle,
    price: listing.price,
    createdAt: listing.createdAt.toISOString(),
    isOwn,
  };
}

async function findListing(listingId: string) {
  const [listing] = await db.select().from(gameVehicleListingsTable)
    .where(eq(gameVehicleListingsTable.id, listingId)).limit(1);
  return listing;
}

async function accountAndSnapshotForUpdate(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], userId: string) {
  const [account] = await tx.select().from(gameAccountsTable)
    .where(eq(gameAccountsTable.userId, userId)).for("update").limit(1);
  if (!account?.claimedAt) throw new PlayerMarketError(409, "Önce oyun kaydını buluta aktar.");
  const [snapshot] = await tx.select().from(gameSaveSnapshotsTable)
    .where(eq(gameSaveSnapshotsTable.userId, userId)).limit(1);
  const save = parseGameSnapshot(snapshot?.save);
  if (!snapshot || !save || snapshot.revision !== account.saveRevision || save.money !== account.balance) {
    throw new PlayerMarketError(409, "Bulut kaydı güncel değil. Önce eşitlemeyi tamamla.");
  }
  return { account, snapshot, save };
}

async function writeSnapshot(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  userId: string,
  save: GameSnapshot,
  revision: number,
  now: Date,
) {
  await tx.update(gameSaveSnapshotsTable).set({ save, revision, updatedAt: now })
    .where(eq(gameSaveSnapshotsTable.userId, userId));
  const retained = new Set(save.ownedCars.map((car) => String(car.id)));
  const existing = await tx.select().from(gameOwnedVehiclesTable)
    .where(eq(gameOwnedVehiclesTable.ownerUserId, userId));
  for (const vehicle of existing) {
    if (!retained.has(vehicle.vehicleId)) {
      await tx.delete(gameOwnedVehiclesTable).where(and(
        eq(gameOwnedVehiclesTable.ownerUserId, userId),
        eq(gameOwnedVehiclesTable.vehicleId, vehicle.vehicleId),
      ));
    }
  }
  for (const car of save.ownedCars) {
    await tx.insert(gameOwnedVehiclesTable).values({
      ownerUserId: userId,
      vehicleId: String(car.id),
      data: car,
      updatedAt: now,
    }).onConflictDoUpdate({
      target: [gameOwnedVehiclesTable.ownerUserId, gameOwnedVehiclesTable.vehicleId],
      set: { data: car, updatedAt: now },
    });
  }
  await tx.update(gameAccountsTable).set({
    balance: save.money,
    saveRevision: revision,
    updatedAt: now,
  }).where(eq(gameAccountsTable.userId, userId));
}

export async function getPlayerMarket(userId: string) {
  const publicRows = await db.select({
    listing: gameVehicleListingsTable,
    sellerUsername: gameAccountsTable.username,
  }).from(gameVehicleListingsTable)
    .innerJoin(gameAccountsTable, eq(gameAccountsTable.userId, gameVehicleListingsTable.sellerUserId))
    .where(eq(gameVehicleListingsTable.status, "active"))
    .orderBy(desc(gameVehicleListingsTable.createdAt))
    .limit(200);
  const ownRows = await db.select({
    listing: gameVehicleListingsTable,
    sellerUsername: gameAccountsTable.username,
  }).from(gameVehicleListingsTable)
    .innerJoin(gameAccountsTable, eq(gameAccountsTable.userId, gameVehicleListingsTable.sellerUserId))
    .where(and(
      eq(gameVehicleListingsTable.sellerUserId, userId),
      eq(gameVehicleListingsTable.status, "active"),
    ));
  const rows = [...new Map([...publicRows, ...ownRows].map((row) => [row.listing.id, row])).values()];
  return {
    listings: rows.map(({ listing, sellerUsername }) =>
      listingDto(listing, sellerUsername, listing.sellerUserId === userId)),
  };
}

export async function createPlayerListing(input: {
  userId: string;
  operationId: string;
  expectedRevision: number;
  vehicleId: string;
  price: number;
}) {
  const payloadHash = hash({
    expectedRevision: input.expectedRevision,
    vehicleId: input.vehicleId,
    price: input.price,
  });
  return db.transaction(async (tx) => {
    const { account, snapshot, save } = await accountAndSnapshotForUpdate(tx, input.userId);
    const [prior] = await tx.select().from(gameVehicleListingsTable).where(and(
      eq(gameVehicleListingsTable.sellerUserId, input.userId),
      eq(gameVehicleListingsTable.createOperationId, input.operationId),
    )).limit(1);
    if (prior) {
      if (prior.createPayloadHash !== payloadHash) {
        throw new PlayerMarketError(409, "Aynı işlem kimliği farklı bir ilan için kullanılamaz.");
      }
      return listingDto(prior, account.username, true);
    }
    if (snapshot.revision !== input.expectedRevision) {
      throw new PlayerMarketError(409, "Bulut kaydı başka bir işlemde değişti. Yeniden eşitle.");
    }
    const car = save.ownedCars.find((vehicle) => String(vehicle.id) === input.vehicleId);
    if (!car || save.ownedCars.length <= 1) {
      throw new PlayerMarketError(409, "Araç artık galerinde değil veya son aracın.");
    }
    if (String(save.activeVehicleId) === input.vehicleId) {
      throw new PlayerMarketError(409, "Önce başka bir araca geç; kullandığın araç ilana konamaz.");
    }
    if (save.listings[input.vehicleId] !== undefined) {
      throw new PlayerMarketError(409, "Bu araç galerinin kendi satış ilanında.");
    }
    const [existing] = await tx.select().from(gameVehicleListingsTable).where(and(
      eq(gameVehicleListingsTable.sellerUserId, input.userId),
      eq(gameVehicleListingsTable.vehicleId, input.vehicleId),
      eq(gameVehicleListingsTable.status, "active"),
    )).limit(1);
    if (existing) throw new PlayerMarketError(409, "Bu araç zaten oyuncu pazarında.");

    const now = new Date();
    const [listing] = await tx.insert(gameVehicleListingsTable).values({
      id: randomUUID(),
      sellerUserId: input.userId,
      vehicleId: input.vehicleId,
      vehicle: car,
      price: input.price,
      status: "active",
      createOperationId: input.operationId,
      createPayloadHash: payloadHash,
      createdAt: now,
      updatedAt: now,
    }).returning();
    await tx.insert(gameLedgerTable).values({
      ownerUserId: input.userId,
      operationId: `market-list:${input.operationId}`,
      saveRevision: account.saveRevision,
      payloadHash,
      kind: "market-list",
      amount: 0,
      balanceAfter: account.balance,
      createdAt: now,
    });
    return listingDto(listing, account.username, true);
  });
}

async function priorListingOperation(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  userId: string,
  operationId: string,
  operationKind: "edit" | "cancel",
  payloadHash: string,
) {
  const [prior] = await tx.select().from(gameLedgerTable).where(and(
    eq(gameLedgerTable.ownerUserId, userId),
    eq(gameLedgerTable.operationId, `market-${operationKind}:${operationId}`),
  )).limit(1);
  if (!prior) return false;
  if (prior.payloadHash !== payloadHash) {
    throw new PlayerMarketError(409, "Aynı işlem kimliği farklı bir pazar işlemi için kullanılamaz.");
  }
  return true;
}

export async function updatePlayerListing(input: {
  userId: string;
  listingId: string;
  operationId: string;
  price: number;
}) {
  const payloadHash = hash({ listingId: input.listingId, price: input.price });
  return db.transaction(async (tx) => {
    const { account } = await accountAndSnapshotForUpdate(tx, input.userId);
    const [listing] = await tx.select().from(gameVehicleListingsTable)
      .where(eq(gameVehicleListingsTable.id, input.listingId)).for("update").limit(1);
    if (!listing || listing.sellerUserId !== input.userId) throw new PlayerMarketError(404, "İlan bulunamadı.");
    if (await priorListingOperation(tx, input.userId, input.operationId, "edit", payloadHash)) {
      return listingDto(listing, account.username, true);
    }
    if (listing.status !== "active") throw new PlayerMarketError(409, "Bu ilan artık aktif değil.");
    const now = new Date();
    const [updated] = await tx.update(gameVehicleListingsTable).set({
      price: input.price,
      updatedAt: now,
    }).where(eq(gameVehicleListingsTable.id, input.listingId)).returning();
    await tx.insert(gameLedgerTable).values({
      ownerUserId: input.userId,
      operationId: `market-edit:${input.operationId}`,
      saveRevision: account.saveRevision,
      payloadHash,
      kind: "market-edit",
      amount: 0,
      balanceAfter: account.balance,
      createdAt: now,
    });
    return listingDto(updated, account.username, true);
  });
}

export async function cancelPlayerListing(input: {
  userId: string;
  listingId: string;
  operationId: string;
}) {
  const payloadHash = hash({ listingId: input.listingId });
  return db.transaction(async (tx) => {
    const { account } = await accountAndSnapshotForUpdate(tx, input.userId);
    const [listing] = await tx.select().from(gameVehicleListingsTable)
      .where(eq(gameVehicleListingsTable.id, input.listingId)).for("update").limit(1);
    if (!listing || listing.sellerUserId !== input.userId) throw new PlayerMarketError(404, "İlan bulunamadı.");
    if (listing.status === "cancelled") return listingDto(listing, account.username, true);
    if (await priorListingOperation(tx, input.userId, input.operationId, "cancel", payloadHash)) {
      return listingDto(listing, account.username, true);
    }
    if (listing.status !== "active") throw new PlayerMarketError(409, "Bu ilan artık aktif değil.");
    const now = new Date();
    const [cancelled] = await tx.update(gameVehicleListingsTable).set({
      status: "cancelled",
      updatedAt: now,
    }).where(eq(gameVehicleListingsTable.id, input.listingId)).returning();
    await tx.insert(gameLedgerTable).values({
      ownerUserId: input.userId,
      operationId: `market-cancel:${input.operationId}`,
      saveRevision: account.saveRevision,
      payloadHash,
      kind: "market-cancel",
      amount: 0,
      balanceAfter: account.balance,
      createdAt: now,
    });
    return listingDto(cancelled, account.username, true);
  });
}

function tradeDto(
  trade: typeof gameVehicleTradesTable.$inferSelect,
  otherUsername: string,
  side: "buy" | "sell",
) {
  return {
    id: trade.id,
    listingId: trade.listingId,
    side,
    vehicle: trade.vehicle,
    price: trade.price,
    commission: trade.commission,
    sellerProceeds: trade.sellerProceeds,
    otherUsername,
    createdAt: trade.createdAt.toISOString(),
    buyerRevision: trade.buyerRevision,
    sellerRevision: trade.sellerRevision,
  };
}

export async function getPlayerTradeHistory(userId: string) {
  const trades = await db.select().from(gameVehicleTradesTable).where(or(
    eq(gameVehicleTradesTable.buyerUserId, userId),
    eq(gameVehicleTradesTable.sellerUserId, userId),
  )).orderBy(desc(gameVehicleTradesTable.createdAt)).limit(100);
  const otherIds = [...new Set(trades.map((trade) =>
    trade.buyerUserId === userId ? trade.sellerUserId : trade.buyerUserId))];
  const accounts = otherIds.length
    ? await db.select().from(gameAccountsTable).where(inArray(gameAccountsTable.userId, otherIds))
    : [];
  const usernames = new Map(accounts.map((account) => [account.userId, account.username]));
  return {
    trades: trades.map((trade) => tradeDto(
      trade,
      usernames.get(trade.buyerUserId === userId ? trade.sellerUserId : trade.buyerUserId) ?? "Oyuncu",
      trade.buyerUserId === userId ? "buy" : "sell",
    )),
  };
}

export async function purchasePlayerListing(input: {
  userId: string;
  listingId: string;
  operationId: string;
  expectedRevision: number;
}) {
  const payloadHash = hash({ listingId: input.listingId, expectedRevision: input.expectedRevision });
  return db.transaction(async (tx) => {
    const preliminary = await tx.select({
      sellerUserId: gameVehicleListingsTable.sellerUserId,
    }).from(gameVehicleListingsTable)
      .where(eq(gameVehicleListingsTable.id, input.listingId)).limit(1);
    const sellerUserId = preliminary[0]?.sellerUserId;
    if (!sellerUserId) throw new PlayerMarketError(404, "İlan bulunamadı.");
    if (sellerUserId === input.userId) throw new PlayerMarketError(409, "Kendi ilanını satın alamazsın.");

    const accounts = await tx.select().from(gameAccountsTable).where(inArray(
      gameAccountsTable.userId,
      [input.userId, sellerUserId],
    )).orderBy(asc(gameAccountsTable.userId)).for("update");
    const buyerAccount = accounts.find((account) => account.userId === input.userId);
    const sellerAccount = accounts.find((account) => account.userId === sellerUserId);
    if (!buyerAccount?.claimedAt || !sellerAccount?.claimedAt) {
      throw new PlayerMarketError(409, "Her iki oyuncunun da buluta aktarılmış oyun kaydı olmalı.");
    }

    const [retry] = await tx.select().from(gameVehicleTradesTable).where(and(
      eq(gameVehicleTradesTable.buyerUserId, input.userId),
      eq(gameVehicleTradesTable.buyerOperationId, input.operationId),
    )).limit(1);
    if (retry) {
      if (retry.payloadHash !== payloadHash || retry.listingId !== input.listingId) {
        throw new PlayerMarketError(409, "Aynı işlem kimliği farklı bir satın alma için kullanılamaz.");
      }
      const [snapshot] = await tx.select().from(gameSaveSnapshotsTable)
        .where(eq(gameSaveSnapshotsTable.userId, input.userId)).limit(1);
      const save = parseGameSnapshot(snapshot?.save);
      if (!snapshot || !save) throw new PlayerMarketError(500, "Satın alma kaydı okunamadı.");
      return {
        trade: tradeDto(retry, sellerAccount.username, "buy"),
        revision: snapshot.revision,
        save,
      };
    }

    const [listing] = await tx.select().from(gameVehicleListingsTable)
      .where(eq(gameVehicleListingsTable.id, input.listingId)).for("update").limit(1);
    if (!listing || listing.status !== "active" || listing.sellerUserId !== sellerUserId) {
      throw new PlayerMarketError(409, "Bu ilan artık satışta değil.");
    }
    const [buyerSnapshot] = await tx.select().from(gameSaveSnapshotsTable)
      .where(eq(gameSaveSnapshotsTable.userId, input.userId)).limit(1);
    const [sellerSnapshot] = await tx.select().from(gameSaveSnapshotsTable)
      .where(eq(gameSaveSnapshotsTable.userId, sellerUserId)).limit(1);
    const buyerSave = parseGameSnapshot(buyerSnapshot?.save);
    const sellerSave = parseGameSnapshot(sellerSnapshot?.save);
    if (!buyerSnapshot || !sellerSnapshot || !buyerSave || !sellerSave ||
        buyerSnapshot.revision !== input.expectedRevision ||
        buyerSnapshot.revision !== buyerAccount.saveRevision ||
        sellerSnapshot.revision !== sellerAccount.saveRevision ||
        buyerSave.money !== buyerAccount.balance || sellerSave.money !== sellerAccount.balance) {
      throw new PlayerMarketError(409, "Bulut kaydı değişti. Eşitleyip yeniden dene.");
    }
    if (buyerSave.money < listing.price) throw new PlayerMarketError(409, "Bu araç için bakiyen yetersiz.");
    if (buyerSave.ownedCars.length >= 80) throw new PlayerMarketError(409, "Garajında yeni araç için yer yok.");
    if (sellerSave.ownedCars.length <= 1) throw new PlayerMarketError(409, "Satıcı son aracını satamaz.");
    const sellerCar = sellerSave.ownedCars.find((car) => String(car.id) === listing.vehicleId);
    if (!sellerCar || !isDeepStrictEqual(sellerCar, listing.vehicle) ||
        String(sellerSave.activeVehicleId) === listing.vehicleId ||
        sellerSave.listings[listing.vehicleId] !== undefined) {
      throw new PlayerMarketError(409, "Satıcı aracının durumu değişti; ilanı yenilemesi gerekiyor.");
    }
    const buyerVehicleId = `trade-${listing.id}`;
    if (buyerSave.ownedCars.some((car) => String(car.id) === buyerVehicleId)) {
      throw new PlayerMarketError(409, "Bu araç zaten alıcının garajında.");
    }

    const commission = Math.round(listing.price * 0.1);
    const sellerProceeds = listing.price - commission;
    if (sellerSave.money + sellerProceeds > MAX_BALANCE) {
      throw new PlayerMarketError(409, "Satıcının bakiyesi işlem için fazla yüksek.");
    }
    const now = new Date();
    const buyerRevision = buyerSnapshot.revision + 1;
    const sellerRevision = sellerSnapshot.revision + 1;
    const transferredCar = { ...listing.vehicle, id: buyerVehicleId };
    const buyerSaveNext = {
      ...buyerSave,
      money: buyerSave.money - listing.price,
      ownedCars: [...buyerSave.ownedCars, transferredCar],
    };
    const sellerOwnedCars = sellerSave.ownedCars.filter((car) => String(car.id) !== listing.vehicleId);
    const sellerListings = { ...sellerSave.listings };
    delete sellerListings[listing.vehicleId];
    const sellerParking = { ...record(sellerSave.worldParking) };
    delete sellerParking[listing.vehicleId];
    const sellerSaveNext = {
      ...sellerSave,
      money: sellerSave.money + sellerProceeds,
      ownedCars: sellerOwnedCars,
      activeVehicleId: sellerOwnedCars.some((car) => car.id === sellerSave.activeVehicleId)
        ? sellerSave.activeVehicleId : String(sellerOwnedCars[0]?.id ?? ""),
      listings: sellerListings,
      worldParking: sellerParking,
    };
    const validatedBuyerSave = parseGameSnapshot(buyerSaveNext);
    const validatedSellerSave = parseGameSnapshot(sellerSaveNext);
    if (!validatedBuyerSave || !validatedSellerSave) {
      throw new PlayerMarketError(409, "Yeni oyun kayıtları doğrulanamadı; işlem iptal edildi.");
    }

    await writeSnapshot(tx, input.userId, validatedBuyerSave, buyerRevision, now);
    await writeSnapshot(tx, sellerUserId, validatedSellerSave, sellerRevision, now);
    await tx.delete(gameOwnedVehiclesTable).where(and(
      eq(gameOwnedVehiclesTable.ownerUserId, sellerUserId),
      eq(gameOwnedVehiclesTable.vehicleId, listing.vehicleId),
    ));
    await tx.update(gameVehicleListingsTable).set({
      status: "sold",
      buyerUserId: input.userId,
      soldAt: now,
      updatedAt: now,
    }).where(eq(gameVehicleListingsTable.id, listing.id));

    const [trade] = await tx.insert(gameVehicleTradesTable).values({
      id: randomUUID(),
      listingId: listing.id,
      sellerUserId,
      buyerUserId: input.userId,
      buyerOperationId: input.operationId,
      payloadHash,
      vehicle: transferredCar,
      price: listing.price,
      commission,
      sellerProceeds,
      buyerRevision,
      sellerRevision,
      createdAt: now,
    }).returning();
    await tx.insert(gameLedgerTable).values([
      {
        ownerUserId: input.userId,
        operationId: `market-buy:${input.operationId}`,
        saveRevision: buyerRevision,
        payloadHash,
        kind: "market-buy",
        amount: -listing.price,
        balanceAfter: validatedBuyerSave.money,
        createdAt: now,
      },
      {
        ownerUserId: sellerUserId,
        operationId: `market-sale:${listing.id}`,
        saveRevision: sellerRevision,
        payloadHash,
        kind: "market-sale",
        amount: sellerProceeds,
        balanceAfter: validatedSellerSave.money,
        createdAt: now,
      },
    ]);
    return {
      trade: tradeDto(trade, sellerAccount.username, "buy"),
      revision: buyerRevision,
      save: validatedBuyerSave,
    };
  });
}

export async function getActiveListingIds(userId: string) {
  const rows = await db.select({ vehicleId: gameVehicleListingsTable.vehicleId })
    .from(gameVehicleListingsTable)
    .where(and(
      eq(gameVehicleListingsTable.sellerUserId, userId),
      eq(gameVehicleListingsTable.status, "active"),
    ));
  return rows.map((row) => row.vehicleId);
}

