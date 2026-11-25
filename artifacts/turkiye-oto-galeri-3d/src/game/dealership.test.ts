import assert from 'node:assert/strict';
import { ANNEX_LOT, assignDefaultDealershipPoses, dealershipPlaceOf, freeDealershipPose, PARKING_BAYS, SHOWROOM, SHOWROOM_SLOTS } from './dealership';
import { galleryCapacity } from './types';
import { insideWashBay, nearPump } from './serviceStations';

assert.equal(SHOWROOM_SLOTS.length, 8, 'showroom displays eight cars');
assert.equal(galleryCapacity(1), 8);
assert.equal(galleryCapacity(3), 16);
assert.ok(PARKING_BAYS.length >= galleryCapacity(3) - 8, 'car park holds every expansion car');
assert.equal(PARKING_BAYS.length, 36, 'side lot plus the annex across the street');
for (const bay of PARKING_BAYS.slice(12)) {
  assert.ok(bay.x - 2.6 > ANNEX_LOT.minX && bay.x + 2.6 < ANNEX_LOT.maxX && bay.z > ANNEX_LOT.minZ && bay.z < ANNEX_LOT.maxZ, 'annex bay inside the lot');
  assert.ok(Math.abs(bay.x - ANNEX_LOT.aisleX) > 5, 'aisle stays clear');
  assert.ok(!nearPump(bay), 'annex does not block the pumps');
}
assert.equal(new Set(PARKING_BAYS.map((b) => b.x + ',' + b.z)).size, PARKING_BAYS.length, 'bays are unique');
for (const slot of SHOWROOM_SLOTS) {
  assert.ok(slot.x - 1.6 > SHOWROOM.minX && slot.x + 1.6 < SHOWROOM.maxX, 'slot inside showroom walls');
  assert.ok(slot.x + 1.1 < SHOWROOM.doorMinX || slot.x - 1.1 > SHOWROOM.doorMaxX, 'door lane stays clear');
}

const ids = Array.from({ length: 11 }, (_, i) => `car-${i}`);
const assigned = assignDefaultDealershipPoses(ids, { 'car-0': SHOWROOM_SLOTS[0] });
assert.equal(assigned['car-0'], undefined, 'existing parking is kept');
const places = ids.slice(1).map((id) => dealershipPlaceOf(assigned[id]));
assert.equal(places.filter((p) => p.kind === 'showroom').length, 7, 'showroom fills first');
assert.equal(places.filter((p) => p.kind === 'parking').length, 3, 'overflow goes to car park');
const keys = new Set(Object.values(assigned).map((p) => `${p.x},${p.z}`));
assert.equal(keys.size, 10, 'no bay is double-booked');

const full = Object.fromEntries(SHOWROOM_SLOTS.map((slot, i) => [`s${i}`, slot]));
assert.equal(freeDealershipPose(full, 'showroom'), undefined);
assert.deepEqual(freeDealershipPose(full), PARKING_BAYS[0]);
assert.deepEqual(freeDealershipPose(full, 'showroom', 's3'), SHOWROOM_SLOTS[3], 'a car can move within the showroom');

assert.ok(nearPump({ x: -18, z: 12.7 }) && nearPump({ x: -12, z: 17.4 }));
assert.ok(!nearPump({ x: -15, z: 30 }));
assert.ok(insideWashBay({ x: 45, z: 15 }) && !insideWashBay({ x: 45, z: 20 }));
console.log('dealership tests passed');
