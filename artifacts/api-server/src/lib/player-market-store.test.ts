import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { and, eq } from "drizzle-orm";
import {
  db,
  pool,
  gameAccountsTable,
  gameLedgerTable,
  gameOwnedVehiclesTable,
  gameSaveSnapshotsTable,
  gameVehicleListingsTable,
  gameVehicleTradesTable,
} from "@workspace/db";
import { commitGameSave } from "./game-save-store";
import {
  cancelPlayerListing,
  createPlayerListing,
  getPlayerMarket,
  getPlayerTradeHistory,
  PlayerMarketError,
  purchasePlayerListing,
  updatePlayerListing,
} from "./player-market-store";

function gameSave(userPrefix: string, money: number, cars = 1) {
  const vehicle = (id: string, name: string) => ({
    id, name, category: "Sedan", price: 100_000, year: 2020, km: 1_000,
    color: "#ffffff", condition: 90, fuel: 70, topSpeed: 180, acceleration: 10, engine: 90,
  });
  const ownedCars = Array.from({ length: cars }, (_, index) => vehicle(
    `${userPrefix}-car-${index + 1}`, `${userPrefix} ${index + 1}`,
  ));
  return {
    version: 1,
    catalogRevision: 2,
    testFundsRevision: 2,
    money,
    day: 1,
    activeVehicleId: ownedCars[0].id,
    ownedCars,
    marketCars: [],
    listings: {},
    partsInventory: {
      engine: 0, oil: 0, battery: 0, brakes: 0, tires: 0,
      suspension: 0, radiator: 0, transmission: 0, body: 0,
    },
    employees: { sales: 1, mechanic: 0, manager: 0 },
    galleryLevel: 1,
    history: [],
    totalProfit: 0,
    level: 1,
  };
}

test("player market listings and purchase settlement are atomic and idempotent", async () => {
  const suffix = randomUUID();
  const sellerId = `market-seller-${suffix}`;
  const buyerId = `market-buyer-${suffix}`;
  const sellerUsername = `s_${suffix.slice(0, 16)}`;
  const buyerUsername = `b_${suffix.slice(0, 16)}`;
  const sellerSave = gameSave("seller", 1_000_000, 2);
  const buyerSave = gameSave("buyer", 500_000);
  try {
    await db.insert(gameAccountsTable).values([
      { userId: sellerId, username: sellerUsername, characterId: "m08" },
      { userId: buyerId, username: buyerUsername, characterId: "m02" },
    ]);
    await Promise.all([
      commitGameSave({ userId: sellerId, operationId: randomUUID(), save: sellerSave }),
      commitGameSave({ userId: buyerId, operationId: randomUUID(), save: buyerSave }),
    ]);

    await assert.rejects(
      createPlayerListing({
        userId: sellerId, operationId: randomUUID(), expectedRevision: 1,
        vehicleId: "seller-car-1", price: 100_000,
      }),
      (error) => error instanceof PlayerMarketError && error.status === 409,
      "the active vehicle cannot be listed",
    );

    const firstOperationId = randomUUID();
    const listing = await createPlayerListing({
      userId: sellerId,
      operationId: firstOperationId,
      expectedRevision: 1,
      vehicleId: "seller-car-2",
      price: 120_000,
    });
    assert.equal(listing.isOwn, true);
    assert.equal(listing.price, 120_000);
    assert.deepEqual(
      await createPlayerListing({
        userId: sellerId,
        operationId: firstOperationId,
        expectedRevision: 1,
        vehicleId: "seller-car-2",
        price: 120_000,
      }),
      listing,
      "a repeated listing request returns the original listing",
    );
    await assert.rejects(
      commitGameSave({
        userId: sellerId,
        operationId: randomUUID(),
        expectedRevision: 1,
        save: { ...sellerSave, activeVehicleId: "seller-car-2" },
      }),
      (error) => error instanceof Error && error.message.toLocaleLowerCase("tr-TR").includes("pazarındaki araç"),
      "a listed car cannot become the active vehicle",
    );
    await assert.rejects(
      createPlayerListing({
        userId: sellerId, operationId: randomUUID(), expectedRevision: 1,
        vehicleId: "seller-car-2", price: 90_000,
      }),
      (error) => error instanceof PlayerMarketError && error.status === 409,
      "a car cannot be listed twice",
    );

    const edited = await updatePlayerListing({
      userId: sellerId, listingId: listing.id, operationId: randomUUID(), price: 150_000,
    });
    assert.equal(edited.price, 150_000);
    const cancelled = await cancelPlayerListing({
      userId: sellerId, listingId: listing.id, operationId: randomUUID(),
    });
    assert.equal(cancelled.id, listing.id);
    assert.equal((await getPlayerMarket(buyerId)).listings.some((item) => item.id === listing.id), false);
    assert.equal((await cancelPlayerListing({
      userId: sellerId, listingId: listing.id, operationId: randomUUID(),
    })).id, listing.id, "repeated cancellation stays successful");

    const saleListing = await createPlayerListing({
      userId: sellerId,
      operationId: randomUUID(),
      expectedRevision: 1,
      vehicleId: "seller-car-2",
      price: 100_000,
    });
    const purchaseOperationIds = [randomUUID(), randomUUID()];
    const attempts = await Promise.allSettled([
      purchasePlayerListing({
        userId: buyerId, listingId: saleListing.id, operationId: purchaseOperationIds[0], expectedRevision: 1,
      }),
      purchasePlayerListing({
        userId: buyerId, listingId: saleListing.id, operationId: purchaseOperationIds[1], expectedRevision: 1,
      }),
    ]);
    const successful = attempts.filter((result) => result.status === "fulfilled");
    const rejected = attempts.filter((result) => result.status === "rejected");
    assert.equal(successful.length, 1, "only one simultaneous purchase can commit");
    assert.equal(rejected.length, 1, "the losing request receives a conflict");
    assert.ok(rejected[0].status === "rejected" && rejected[0].reason instanceof PlayerMarketError);
    assert.equal((rejected[0] as PromiseRejectedResult).reason.status, 409);
    const winnerIndex = attempts.findIndex((result) => result.status === "fulfilled");
    const settled = (successful[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof purchasePlayerListing>>>).value;
    assert.equal(settled.trade.commission, 10_000);
    assert.equal(settled.trade.sellerProceeds, 90_000);
    assert.equal(settled.revision, 2);

    const repeated = await purchasePlayerListing({
      userId: buyerId,
      listingId: saleListing.id,
      operationId: purchaseOperationIds[winnerIndex],
      expectedRevision: 1,
    });
    assert.equal(repeated.trade.id, settled.trade.id, "retrying the winner's operation does not charge twice");

    const [sellerSnapshot] = await db.select().from(gameSaveSnapshotsTable)
      .where(eq(gameSaveSnapshotsTable.userId, sellerId));
    const [buyerSnapshot] = await db.select().from(gameSaveSnapshotsTable)
      .where(eq(gameSaveSnapshotsTable.userId, buyerId));
    assert.equal(sellerSnapshot.save.money, 1_090_000);
    assert.equal((sellerSnapshot.save.ownedCars as Array<{ id: string }>).length, 1);
    assert.equal(buyerSnapshot.save.money, 400_000);
    assert.equal((buyerSnapshot.save.ownedCars as Array<{ id: string }>).length, 2);
    assert.ok((buyerSnapshot.save.ownedCars as Array<{ id: string }>).some((car) => car.id === `trade-${saleListing.id}`));

    const [storedListing] = await db.select().from(gameVehicleListingsTable)
      .where(eq(gameVehicleListingsTable.id, saleListing.id));
    assert.equal(storedListing.status, "sold");
    const trades = await db.select().from(gameVehicleTradesTable)
      .where(eq(gameVehicleTradesTable.listingId, saleListing.id));
    assert.equal(trades.length, 1);
    assert.equal((await getPlayerTradeHistory(buyerId)).trades[0].side, "buy");
    assert.equal((await getPlayerTradeHistory(sellerId)).trades[0].side, "sell");
    const buyerLedger = await db.select().from(gameLedgerTable).where(and(
      eq(gameLedgerTable.ownerUserId, buyerId),
      eq(gameLedgerTable.kind, "market-buy"),
    ));
    const sellerLedger = await db.select().from(gameLedgerTable).where(and(
      eq(gameLedgerTable.ownerUserId, sellerId),
      eq(gameLedgerTable.kind, "market-sale"),
    ));
    assert.equal(buyerLedger.length, 1);
    assert.equal(sellerLedger.length, 1);
    const [buyerVehicle] = await db.select().from(gameOwnedVehiclesTable).where(and(
      eq(gameOwnedVehiclesTable.ownerUserId, buyerId),
      eq(gameOwnedVehiclesTable.vehicleId, `trade-${saleListing.id}`),
    ));
    assert.ok(buyerVehicle);
  } finally {
    await db.delete(gameAccountsTable).where(eq(gameAccountsTable.userId, sellerId));
    await db.delete(gameAccountsTable).where(eq(gameAccountsTable.userId, buyerId));
    await pool.end();
  }
});
