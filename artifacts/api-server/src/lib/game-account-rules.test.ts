import assert from "node:assert/strict";
import test from "node:test";
import { parseGameSnapshot, validateSaveTransition } from "./game-account-rules";

const car = (id: string, price: number) => ({
  id,
  name: id === "starter-01" ? "Anadolu Rota 1.4" : "Marmara Lale 1.6",
  category: id === "starter-01" ? "Şehir otomobili" : "Sedan",
  visualProfile: id === "starter-01" ? "hatch-city" : "sedan-stock",
  price,
  year: 2018,
  km: 90_000,
  color: "#ffffff",
  condition: 90,
  fuel: 70,
  topSpeed: 180,
  acceleration: 10,
  engine: 90,
  partHealth: { engine: 100, oil: 100, battery: 100, brakes: 100, tires: 100, suspension: 100, radiator: 100, transmission: 100, body: 100 },
});

function snapshot(overrides: Record<string, unknown> = {}) {
  return {
    version: 1,
    catalogRevision: 2,
    money: 50_000_000,
    day: 1,
    activeVehicleId: "starter-01",
    ownedCars: [car("starter-01", 185_000)],
    marketCars: [car("market-1", 300_000)],
    listings: {},
    history: [],
    totalProfit: 0,
    level: 1,
    partsInventory: { engine: 0, oil: 0, battery: 0, brakes: 0, tires: 0, suspension: 0, radiator: 0, transmission: 0, body: 0 },
    galleryLevel: 1,
    employees: { sales: 1, mechanic: 0, manager: 0 },
    ...overrides,
  };
}

test("rejects arbitrary money increases", () => {
  const before = parseGameSnapshot(snapshot());
  const after = parseGameSnapshot(snapshot({ money: 50_001_000 }));
  assert.ok(before && after);
  assert.deepEqual(validateSaveTransition(before, after), { ok: false, reason: "unearned_balance" });
});

test("allows the exact daily ledger result", () => {
  const before = parseGameSnapshot(snapshot());
  const after = parseGameSnapshot(snapshot({ day: 2, money: 49_999_400 }));
  assert.ok(before && after);
  assert.equal(validateSaveTransition(before, after).ok, true);
});

test("allows a market vehicle only when the balance covers its price", () => {
  const before = parseGameSnapshot(snapshot());
  const purchased = { ...car("market-1", 294_000) };
  const after = parseGameSnapshot(snapshot({
    money: 49_706_000,
    ownedCars: [car("starter-01", 185_000), purchased],
    marketCars: [],
  }));
  assert.ok(before && after);
  assert.equal(validateSaveTransition(before, after).ok, true);
  const free = parseGameSnapshot(snapshot({
    ownedCars: [car("starter-01", 185_000), purchased],
    marketCars: [],
  }));
  assert.ok(free);
  assert.deepEqual(validateSaveTransition(before, free), { ok: false, reason: "unpaid_purchase" });
});

test("rejects hiring staff without paying the listed cost", () => {
  const before = parseGameSnapshot(snapshot());
  const after = parseGameSnapshot(snapshot({
    day: 2,
    employees: { sales: 5, mechanic: 0, manager: 0 },
    money: 49_999_400,
  }));
  assert.ok(before && after);
  assert.deepEqual(validateSaveTransition(before, after), { ok: false, reason: "unpaid_purchase" });
});

test("rejects an injected vehicle appraisal increase without spending", () => {
  const before = parseGameSnapshot(snapshot());
  const boosted = { ...car("starter-01", 185_000), modValue: 500_000 };
  const after = parseGameSnapshot(snapshot({ ownedCars: [boosted] }));
  assert.ok(before && after);
  assert.deepEqual(validateSaveTransition(before, after), { ok: false, reason: "unpaid_purchase" });
});
