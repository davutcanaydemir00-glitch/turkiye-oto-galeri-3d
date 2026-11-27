import assert from 'node:assert/strict';
import { FRONT_SHOWROOM_COUNT, ANNEX_LOT, assignDefaultDealershipPoses, dealershipPlaceOf, freeDealershipPose, INDOOR_SHOWROOM_COUNT, PARKING_BAYS, SHOWROOM, SHOWROOM_SLOTS } from './dealership';
import { galleryCapacity } from './types';
import { insideWashBay, nearPump } from './serviceStations';

assert.equal(INDOOR_SHOWROOM_COUNT, 8, 'indoor showroom displays eight cars');
assert.equal(SHOWROOM_SLOTS.length, 36, 'indoor, forecourt and open-air showroom');
assert.equal(galleryCapacity(1), 36);
assert.equal(galleryCapacity(3), 44);
assert.equal(PARKING_BAYS.length, 12, 'side car park');
assert.ok(PARKING_BAYS.length >= galleryCapacity(3) - SHOWROOM_SLOTS.length, 'car park holds every expansion car');
for (const slot of SHOWROOM_SLOTS.slice(INDOOR_SHOWROOM_COUNT, INDOOR_SHOWROOM_COUNT + FRONT_SHOWROOM_COUNT)) {
  assert.ok(slot.z - 2.6 > SHOWROOM.maxZ + 0.2 && slot.z + 2.6 < -9.2, 'forecourt car between facade and pavement');
  assert.ok(slot.x + 1.3 < SHOWROOM.doorMinX || slot.x - 1.3 > SHOWROOM.doorMaxX, 'entrance lane stays clear');
}
for (const bay of SHOWROOM_SLOTS.slice(INDOOR_SHOWROOM_COUNT + FRONT_SHOWROOM_COUNT)) {
  assert.ok(bay.x - 2.6 > ANNEX_LOT.minX && bay.x + 2.6 < ANNEX_LOT.maxX && bay.z > ANNEX_LOT.minZ && bay.z < ANNEX_LOT.maxZ, 'open-air bay inside the lot');
  assert.ok(Math.abs(bay.x - ANNEX_LOT.aisleX) > 5, 'aisle stays clear');
  assert.ok(!nearPump(bay), 'open-air showroom does not block the pumps');
}
const allBays = [...SHOWROOM_SLOTS, ...PARKING_BAYS];
assert.equal(new Set(allBays.map((b) => b.x + ',' + b.z)).size, allBays.length, 'bays are unique');
for (const slot of SHOWROOM_SLOTS.slice(0, INDOOR_SHOWROOM_COUNT)) {
  assert.ok(slot.x - 1.6 > SHOWROOM.minX && slot.x + 1.6 < SHOWROOM.maxX, 'slot inside showroom walls');
  assert.ok(slot.x + 1.1 < SHOWROOM.doorMinX || slot.x - 1.1 > SHOWROOM.doorMaxX, 'door lane stays clear');
}

const ids = Array.from({ length: 39 }, (_, i) => `car-${i}`);
const assigned = assignDefaultDealershipPoses(ids, { 'car-0': SHOWROOM_SLOTS[0] });
assert.equal(assigned['car-0'], undefined, 'existing parking is kept');
const places = ids.slice(1).map((id) => dealershipPlaceOf(assigned[id]));
assert.ok(places.slice(0, 7).every((p) => p.kind === 'showroom' && p.index < INDOOR_SHOWROOM_COUNT), 'indoor showroom fills first');
assert.equal(places.filter((p) => p.kind === 'showroom').length, 35, 'then forecourt and open-air showroom');
assert.equal(places.filter((p) => p.kind === 'parking').length, 3, 'overflow goes to car park');
const keys = new Set(Object.values(assigned).map((p) => `${p.x},${p.z}`));
assert.equal(keys.size, 38, 'no bay is double-booked');

const full = Object.fromEntries(SHOWROOM_SLOTS.map((slot, i) => [`s${i}`, slot]));
assert.equal(freeDealershipPose(full, 'showroom'), undefined);
assert.deepEqual(freeDealershipPose(full), PARKING_BAYS[0]);
assert.deepEqual(freeDealershipPose(full, 'showroom', 's3'), SHOWROOM_SLOTS[3], 'a car can move within the showroom');

assert.ok(nearPump({ x: -18, z: 12.7 }) && nearPump({ x: -12, z: 17.4 }));
assert.ok(!nearPump({ x: -15, z: 30 }));
assert.ok(insideWashBay({ x: 45, z: 15 }) && !insideWashBay({ x: 45, z: 20 }));
console.log('dealership tests passed');

// Gallery frontage has no raised kerb; the paving runs to the asphalt.
{
  const { cityGroundHeight } = await import('./cityLayout');
  assert.ok(cityGroundHeight(-30, -7) < 0.05, 'no sidewalk in front of the gallery');
  assert.equal(cityGroundHeight(-30, 7), 0.2, 'other side of the street keeps its sidewalk');
  assert.equal(cityGroundHeight(-70, -7), 0.2, 'next block keeps its sidewalk');
}

// Pump attendant orders and the fuel-station market never overcharge.
{
  const { attendantServicePoint, buyFuelShopItem, FUEL_SHOP_ITEMS, fuelOrderRoom, PUMP_STOPS, FUEL_PRICE_PER_PERCENT } = await import('./serviceStations');
  const { makeNewGame } = await import('./types');
  assert.equal(fuelOrderRoom('full', 0, 40), 60);
  assert.equal(fuelOrderRoom(1000, 0, 40), 1000 / FUEL_PRICE_PER_PERCENT);
  assert.equal(fuelOrderRoom(500, 500, 40), 0, 'budget order stops at its amount');
  assert.equal(fuelOrderRoom(1000, 0, 99), 1, 'never past a full tank');
  for (const stop of PUMP_STOPS) {
    const point = attendantServicePoint(stop);
    assert.ok(Math.abs(point.z - 15) > 0.75 && Math.abs(point.z - stop.z) < 1.5, 'attendant stands between island and car');
  }
  const save = makeNewGame();
  const car = save.ownedCars.find((item) => item.id === save.activeVehicleId) ?? save.ownedCars[0];
  const thirsty = { ...save, money: 5000, ownedCars: save.ownedCars.map((item) => item.id === car.id ? { ...item, fuel: 30, cleanliness: 50 } : item) };
  const jerrycan = FUEL_SHOP_ITEMS.find((item) => item.id === 'jerrycan')!;
  const bought = buyFuelShopItem(thirsty, 'jerrycan');
  assert.equal(bought.save.money, 5000 - jerrycan.price);
  assert.equal(bought.save.ownedCars.find((item) => item.id === car.id)!.fuel, 50);
  const full = { ...thirsty, ownedCars: thirsty.ownedCars.map((item) => item.id === car.id ? { ...item, fuel: 100 } : item) };
  assert.equal(buyFuelShopItem(full, 'jerrycan').save.money, 5000, 'full tank: jerrycan not charged');
  const poor = { ...thirsty, money: 10 };
  assert.equal(buyFuelShopItem(poor, 'tea-simit').save, poor, 'no purchase without money');
  assert.equal(buyFuelShopItem(thirsty, 'water').save.money, 5000 - 15);
}
