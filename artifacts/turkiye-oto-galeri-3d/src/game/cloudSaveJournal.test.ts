import assert from 'node:assert/strict';
import test from 'node:test';
import { getDailyLedger, makeNewGame, MARKET_STOCK, normalizeVehicle, REPAIR_PARTS, STARTER_CAR } from './types';
import { acknowledgeSnapshot, enqueueSnapshot, freezeHeadRequest, latestJournalSave, readJournal, storeJournal, type CloudJournal } from './cloudSaveJournal';
import { parseGameSnapshot, validateSaveTransition } from '../../../api-server/src/lib/game-account-rules';
import { purchaseMarketVehicle } from './journeyRules';
import { buyFuelShopItem } from './serviceStations';

test('offline queue retains money action order and reconstructs state after reload', () => {
  const base = makeNewGame();
  let journal: CloudJournal = { revision: 1, base, entries: [] };
  const purchase = purchaseMarketVehicle(base, base.marketCars[0].id).save;
  journal = enqueueSnapshot(journal, purchase);
  const listed = { ...purchase, listings: { [purchase.ownedCars[1].id]: 250000 } };
  journal = enqueueSnapshot(journal, listed);
  const afterReload = JSON.parse(JSON.stringify(journal)) as CloudJournal;
  assert.equal(afterReload.entries.length, 2);
  assert.deepEqual(latestJournalSave(afterReload), listed);
  const acknowledged = acknowledgeSnapshot(afterReload, afterReload.entries[0].id, 2);
  assert.equal(acknowledged.entries.length, 1);
  assert.deepEqual(latestJournalSave(acknowledged), listed);
});

test('driving-only updates combine without changing an in-flight request', () => {
  const base = makeNewGame();
  const driven = (fuel: number) => ({ ...base, ownedCars: base.ownedCars.map((car) => ({ ...car, fuel })) });
  let journal = enqueueSnapshot({ revision: 1, base, entries: [] }, driven(60));
  const headId = journal.entries[0].id;
  journal = enqueueSnapshot(journal, driven(59), headId);
  journal = enqueueSnapshot(journal, driven(58), headId);
  assert.equal(journal.entries.length, 2);
  assert.equal(journal.entries[0].id, headId);
  assert.equal(journal.entries[0].patch.ownedCars?.[0].fuel, 60);
  assert.equal(latestJournalSave(journal).ownedCars[0].fuel, 58);
});

test('offline reload records multiple money actions before a second reload', () => {
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  } });
  try {
    const base = makeNewGame();
    storeJournal('offline-player', { revision: 1, base, entries: [] });
    // Restore using local storage alone: no profile response or cloud GET exists.
    let restored = readJournal('offline-player')!;
    const bought = purchaseMarketVehicle(latestJournalSave(restored), base.marketCars[0].id).save;
    restored = enqueueSnapshot(restored, bought);
    const afterShop = buyFuelShopItem(bought, 'tea-simit').save;
    restored = enqueueSnapshot(restored, afterShop);
    storeJournal('offline-player', restored);
    const secondReload = readJournal('offline-player')!;
    assert.equal(secondReload.entries.length, 2);
    assert.deepEqual(latestJournalSave(secondReload), afterShop);
    assert.equal(latestJournalSave(secondReload).ownedCars.length, 2);
    assert.equal(latestJournalSave(secondReload).money, base.money - base.marketCars[0].price - 45);
  } finally {
    if (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

test('committed request with a lost response stays immutable after driving and reload', () => {
  const base = makeNewGame();
  const driven = (fuel: number) => ({ ...base, ownedCars: base.ownedCars.map((car) => ({ ...car, fuel })) });
  let journal = freezeHeadRequest(enqueueSnapshot({ revision: 7, base, entries: [] }, driven(60)));
  const originalRequest = JSON.stringify({
    operationId: journal.entries[0].id,
    expectedRevision: journal.entries[0].attemptedRevision,
    save: { ...journal.base, ...journal.entries[0].patch },
  });
  // The server committed it, but the response was lost. No in-flight id survives.
  journal = enqueueSnapshot(journal, driven(59));
  journal = JSON.parse(JSON.stringify(journal));
  journal = enqueueSnapshot(journal, driven(58));
  journal = freezeHeadRequest(journal);
  assert.equal(journal.entries.length, 2);
  assert.equal(JSON.stringify({
    operationId: journal.entries[0].id,
    expectedRevision: journal.entries[0].attemptedRevision,
    save: { ...journal.base, ...journal.entries[0].patch },
  }), originalRequest);
  journal = acknowledgeSnapshot(journal, journal.entries[0].id, 8);
  assert.equal(latestJournalSave(journal).ownedCars[0].fuel, 58);
  journal = freezeHeadRequest(journal);
  assert.equal(journal.entries[0].attemptedRevision, 8);
});

test('real game purchase, refuel and shop transitions pass server validation', () => {
  const base = makeNewGame();
  const bought = purchaseMarketVehicle(base, base.marketCars[0].id).save;
  function passes(before: unknown, after: unknown) {
    const previous = parseGameSnapshot(before);
    const next = parseGameSnapshot(after);
    assert.ok(previous && next);
    assert.equal(validateSaveTransition(previous, next).ok, true);
  }
  passes(base, bought);
  const shop = buyFuelShopItem(bought, 'jerrycan').save;
  passes(bought, shop);
  const fueled = {
    ...shop, money: shop.money - Math.ceil((100 - shop.ownedCars[0].fuel) * 42),
    ownedCars: shop.ownedCars.map((car, i) => i ? car : { ...car, fuel: 100 }),
  };
  passes(shop, fueled);
});

test('bargain prices and free stock upgrades are rejected on the server', () => {
  const base = makeNewGame();
  const cheap = purchaseMarketVehicle(base, base.marketCars[0].id, 1).save;
  const before = parseGameSnapshot(base)!;
  assert.equal(validateSaveTransition(before, parseGameSnapshot(cheap)!).ok, false);
  const changedStock = {
    ...base, marketCars: base.marketCars.map((car, i) => i ? car : { ...car, modValue: 1000000 }),
  };
  assert.equal(validateSaveTransition(before, parseGameSnapshot(changedStock)!).ok, false);
});

test('real game day-end sale and repaired vehicle updates remain valid', () => {
  const base = makeNewGame();
  const purchased = purchaseMarketVehicle(base, base.marketCars[0].id).save;
  const soldCar = purchased.ownedCars[1];
  const salePrice = 250000;
  const listed = { ...purchased, listings: { [soldCar.id]: salePrice } };
  const returned = normalizeVehicle({
    ...(MARKET_STOCK.find((car) => car.name === soldCar.name) ?? STARTER_CAR),
    id: `market-2-0-${soldCar.id}`, price: Math.round(salePrice * 1.04), year: soldCar.year,
    km: soldCar.km + 500, color: soldCar.color, condition: soldCar.condition,
    engine: soldCar.engine, fuel: soldCar.fuel - 3, repairCost: 0,
  });
  const afterSale = {
    ...listed, day: 2, money: listed.money + getDailyLedger(1, listed.employees).net + salePrice * .96,
    listings: {}, ownedCars: [listed.ownedCars[0]], marketCars: [...listed.marketCars, returned],
  };
  assert.equal(validateSaveTransition(parseGameSnapshot(listed)!, parseGameSnapshot(afterSale)!).ok, true);
  const part = REPAIR_PARTS.find((entry) => entry.id === 'body')!;
  const stocked = { ...base, money: base.money - part.price, partsInventory: { ...base.partsInventory, body: 1 } };
  assert.equal(validateSaveTransition(parseGameSnapshot(base)!, parseGameSnapshot(stocked)!).ok, true);
  const repaired = {
    ...stocked, money: stocked.money - part.labor, partsInventory: { ...stocked.partsInventory, body: 0 },
    ownedCars: stocked.ownedCars.map((car) => ({
      ...car, condition: 100, repairCost: part.price + part.labor, partHealth: { ...car.partHealth!, body: 100 },
    })),
  };
  assert.equal(validateSaveTransition(parseGameSnapshot(stocked)!, parseGameSnapshot(repaired)!).ok, true);
});
