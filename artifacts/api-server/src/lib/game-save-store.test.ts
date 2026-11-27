import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { eq } from "drizzle-orm";
import { db, pool, gameAccountsTable, gameLedgerTable, gameSaveSnapshotsTable } from "@workspace/db";
import { parseGameSnapshot } from "./game-account-rules";
import { commitGameSave, GameSaveError } from "./game-save-store";

test("cloud save import, idempotency and concurrent revision guards", async () => {
  const userId = `cloud-test-${randomUUID()}`;
  const parts = { engine: 0, oil: 0, battery: 0, brakes: 0, tires: 0, suspension: 0, radiator: 0, transmission: 0, body: 0 };
  const save = parseGameSnapshot({
    version: 1, catalogRevision: 2, testFundsRevision: 2, money: 50_000_000, day: 1,
    activeVehicleId: "test-car", ownedCars: [{
      id: "test-car", name: "Test", category: "Sedan", price: 100000,
      year: 2020, km: 1000, color: "#ffffff", condition: 90,
      fuel: 70, topSpeed: 180, acceleration: 10, engine: 90,
    }], marketCars: [], listings: {}, partsInventory: parts,
    employees: { sales: 1, mechanic: 0, manager: 0 }, galleryLevel: 1,
    history: [], totalProfit: 0, level: 1,
  });
  assert.ok(save);
  try {
    await db.insert(gameAccountsTable).values({ userId, username: `t_${randomUUID().slice(0, 16)}`, characterId: "m08" });
    const op = randomUUID();
    const [first, repeated] = await Promise.all([
      commitGameSave({ userId, operationId: op, save }),
      commitGameSave({ userId, operationId: op, save }),
    ]);
    assert.deepEqual(first, repeated, "concurrent retries return exactly the same result");
    assert.equal(first.revision, 1);
    await assert.rejects(commitGameSave({ userId, operationId: randomUUID(), save }), (error) =>
      error instanceof GameSaveError && error.status === 409);
    await assert.rejects(commitGameSave({ userId, operationId: op, save: { ...save, money: save.money + 1 } }),
      (error) => error instanceof GameSaveError && error.status === 409);
    const operationId = randomUUID();
    const changed = { ...save, money: save.money - 15 };
    const updated = await commitGameSave({ userId, operationId, save: changed, expectedRevision: 1 });
    assert.equal(updated.revision, 2);
    assert.deepEqual(await commitGameSave({ userId, operationId, save: changed, expectedRevision: 1 }), updated);
    await assert.rejects(commitGameSave({
      userId, operationId: randomUUID(), save: { ...changed, money: changed.money + 1000 }, expectedRevision: 2,
    }), (error) => error instanceof GameSaveError && error.status === 409);
    await assert.rejects(commitGameSave({
      userId, operationId: randomUUID(), save: changed, expectedRevision: 1,
    }), (error) => error instanceof GameSaveError && error.status === 409);
    const races = await Promise.allSettled([
      commitGameSave({ userId, operationId: randomUUID(), save: { ...changed, money: changed.money - 15 }, expectedRevision: 2 }),
      commitGameSave({ userId, operationId: randomUUID(), save: { ...changed, money: changed.money - 45 }, expectedRevision: 2 }),
    ]);
    assert.equal(races.filter((result) => result.status === "fulfilled").length, 1);
    const ledger = await db.select().from(gameLedgerTable).where(eq(gameLedgerTable.ownerUserId, userId));
    assert.equal(ledger.length, 3);
    assert.deepEqual(ledger.map((entry) => entry.saveRevision).sort(), [1, 2, 3]);
    const [snapshot] = await db.select().from(gameSaveSnapshotsTable).where(eq(gameSaveSnapshotsTable.userId, userId));
    assert.equal(snapshot.revision, 3);
    assert.equal(snapshot.save.catalogRevision, 2, "full game fields survive serialization");
  } finally {
    await db.delete(gameAccountsTable).where(eq(gameAccountsTable.userId, userId));
    await pool.end();
  }
});
