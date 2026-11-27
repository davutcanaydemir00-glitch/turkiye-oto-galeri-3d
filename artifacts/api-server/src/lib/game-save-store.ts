import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { and, eq } from "drizzle-orm";
import { db, gameAccountsTable, gameLedgerTable, gameOwnedVehiclesTable, gameSaveSnapshotsTable, gameVehicleListingsTable } from "@workspace/db";
import { parseGameSnapshot, validateSaveTransition, type GameSnapshot } from "./game-account-rules";

export class GameSaveError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Account row locking serializes imports, updates and retries for this player. */
export async function commitGameSave(input: {
  userId: string;
  operationId: string;
  save: GameSnapshot;
  expectedRevision?: number;
}) {
  const kind = input.expectedRevision === undefined ? "import" : "save";
  const op = `${kind}:${input.operationId}`;
  const hash = createHash("sha256").update(JSON.stringify({
    save: input.save, expectedRevision: input.expectedRevision,
  })).digest("hex");
  return db.transaction(async (tx) => {
    const [account] = await tx.select().from(gameAccountsTable)
      .where(eq(gameAccountsTable.userId, input.userId)).for("update").limit(1);
    if (!account) throw new GameSaveError(409, "Önce oyun profilini oluştur.");
    const [retry] = await tx.select().from(gameLedgerTable).where(and(
      eq(gameLedgerTable.ownerUserId, input.userId),
      eq(gameLedgerTable.operationId, op),
    )).limit(1);
    if (retry) {
      if (retry.payloadHash !== hash) throw new GameSaveError(409, "Aynı işlem kimliği farklı bir kayıt için kullanılamaz.");
      return { revision: retry.saveRevision, balance: retry.balanceAfter, savedAt: retry.createdAt.toISOString() };
    }
    const [current] = await tx.select().from(gameSaveSnapshotsTable)
      .where(eq(gameSaveSnapshotsTable.userId, input.userId)).limit(1);
    if (kind === "import") {
      if (account.claimedAt || current) throw new GameSaveError(409, "Bu hesaba bir kayıt zaten aktarılmış.");
    } else {
      if (!account.claimedAt || !current) throw new GameSaveError(409, "Önce yerel kaydını buluta aktar.");
      if (current.revision !== input.expectedRevision || current.revision !== account.saveRevision) {
        throw new GameSaveError(409, "Bulut kaydı başka bir cihazda değişmiş. Yerel kaydın korunuyor.");
      }
      const previous = parseGameSnapshot(current.save);
      if (!previous) throw new GameSaveError(500, "Sunucudaki kayıt okunamadı.");
      const transition = validateSaveTransition(previous, input.save);
      if (!transition.ok) throw new GameSaveError(409, "Bu kayıt para veya araç sahipliği kurallarını geçemedi.");
      const lockedListings = await tx.select().from(gameVehicleListingsTable).where(and(
        eq(gameVehicleListingsTable.sellerUserId, input.userId),
        eq(gameVehicleListingsTable.status, "active"),
      )).for("update");
      for (const listing of lockedListings) {
        const beforeCar = previous.ownedCars.find((car) => String(car.id) === listing.vehicleId);
        const afterCar = input.save.ownedCars.find((car) => String(car.id) === listing.vehicleId);
        if (!beforeCar || !afterCar || !isDeepStrictEqual(afterCar, listing.vehicle) ||
            input.save.activeVehicleId === listing.vehicleId || input.save.listings[listing.vehicleId] !== undefined) {
          throw new GameSaveError(409, "Oyuncu pazarındaki araç satılamaz, sürülemez veya değiştirilemez.");
        }
      }
    }
    const now = new Date();
    const revision = (current?.revision ?? 0) + 1;
    await tx.insert(gameSaveSnapshotsTable).values({
      userId: input.userId, revision, save: input.save, updatedAt: now,
    }).onConflictDoUpdate({
      target: gameSaveSnapshotsTable.userId,
      set: { revision, save: input.save, updatedAt: now },
    });
    // Update by id instead of deleting/reinserting retained vehicles; acquisition dates stay intact.
    const retained = new Set(input.save.ownedCars.map((car) => String(car.id)));
    const oldVehicles = await tx.select().from(gameOwnedVehiclesTable)
      .where(eq(gameOwnedVehiclesTable.ownerUserId, input.userId));
    for (const old of oldVehicles) {
      if (!retained.has(old.vehicleId)) await tx.delete(gameOwnedVehiclesTable).where(and(
        eq(gameOwnedVehiclesTable.ownerUserId, input.userId), eq(gameOwnedVehiclesTable.vehicleId, old.vehicleId),
      ));
    }
    for (const car of input.save.ownedCars) {
      await tx.insert(gameOwnedVehiclesTable).values({
        ownerUserId: input.userId, vehicleId: String(car.id), data: car,
      }).onConflictDoUpdate({
        target: [gameOwnedVehiclesTable.ownerUserId, gameOwnedVehiclesTable.vehicleId],
        set: { data: car, updatedAt: now },
      });
    }
    await tx.update(gameAccountsTable).set({
      balance: input.save.money, saveRevision: revision,
      ...(kind === "import" ? { claimedAt: now } : {}), updatedAt: now,
    }).where(eq(gameAccountsTable.userId, input.userId));
    await tx.insert(gameLedgerTable).values({
      ownerUserId: input.userId, operationId: op, kind, saveRevision: revision,
      payloadHash: hash, amount: input.save.money - account.balance,
      balanceAfter: input.save.money, createdAt: now,
    });
    return { revision, balance: input.save.money, savedAt: now.toISOString() };
  });
}
