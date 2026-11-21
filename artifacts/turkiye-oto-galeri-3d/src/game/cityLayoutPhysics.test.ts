import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CITY_ROAD_HALF_WIDTH, CITY_SIDEWALK_OUTER, distanceToCityRoadAxis, sidewalkSites, cityGroundHeight } from './cityLayout';
import { createCityStreets } from './cityStreets';
import { CITY_TREE_POINTS } from './cityAssets';
import { groundVehicleOnWheels, sweepVehicle, vehicleIntersectsObstacle, visibleMeshBounds } from './worldCollisions';
import { acceptWorldBuyer, buyerOffer } from './worldTrading';
import { makeNewGame, validateSave } from './types';
import { purchaseMarketVehicle } from './journeyRules';

const poles = sidewalkSites('lamp');
assert.equal(cityGroundHeight(0, 30), .02, 'wheel/foot height matches asphalt');
assert.equal(cityGroundHeight(7.3, 30), .2, 'raised sidewalks cannot swallow tyres or feet');
assert.equal(cityGroundHeight(90, 44), .025, 'market cars stand on the market paving');
assert.equal(cityGroundHeight(-270, 270), -.05, 'leaving the road follows the actual terrain, not an invisible higher plane');
assert.equal(new Set(poles.map((p) => `${p.x}:${p.z}`)).size, poles.length, 'no duplicate poles');
for (const site of poles) {
  const x = distanceToCityRoadAxis(site.x), z = distanceToCityRoadAxis(site.z);
  assert.ok(x > CITY_ROAD_HALF_WIDTH + .2 && z > CITY_ROAD_HALF_WIDTH + .2, 'every pole is outside both intersecting roads');
  assert.ok(Math.min(x, z) < CITY_SIDEWALK_OUTER, 'every pole is on a sidewalk, not a building lot');
}
for (const site of CITY_TREE_POINTS) {
  assert.ok(Math.min(distanceToCityRoadAxis(site.x), distanceToCityRoadAxis(site.z)) - 2.6 > CITY_ROAD_HALF_WIDTH,
    'tree canopies do not extend into the asphalt');
}
const scene = new THREE.Scene();
const obstacles: THREE.Box3[] = [];
const batches = createCityStreets(scene, obstacles);
assert.equal(scene.children.length, 7, 'all street infrastructure uses seven instanced batches');
assert.equal(obstacles.length, poles.length, 'every visible pole has a collider');
const zebra = batches.get('zebra')!;
assert.equal(zebra.length, 17 * 17 * 4 * 11);
const stripeKeys = new Set(zebra.map((m) => {
  const p = new THREE.Vector3().setFromMatrixPosition(m);
  return `${p.x.toFixed(2)}:${p.z.toFixed(2)}:${m.elements[0].toFixed(2)}`;
}));
assert.equal(stripeKeys.size, zebra.length, 'no double-drawn crosswalk stripes');
for (const m of zebra) {
  const p = new THREE.Vector3().setFromMatrixPosition(m);
  const perpendicular = m.elements[0] < 1 ? 3 : .5;
  assert.ok(stripeKeys.has(`${p.z.toFixed(2)}:${p.x.toFixed(2)}:${perpendicular.toFixed(2)}`),
    'crosswalk geometry is symmetric and perpendicular at each junction');
}
const body = new THREE.Box3(new THREE.Vector3(-1, 0, -2), new THREE.Vector3(1, 1.8, 2));
const post = new THREE.Box3(new THREE.Vector3(5, 0, -.1), new THREE.Vector3(5.2, 6, .1));
const impact = sweepVehicle(new THREE.Vector3(), new THREE.Vector3(20, 0, 0), 0, body, [post]);
assert.ok(impact.collided && impact.position.x < 4, 'fast movement cannot tunnel through a thin pole');
assert.ok(vehicleIntersectsObstacle(new THREE.Vector3(4.1, 0, 0), 0, body, post), 'side of car collides while center remains outside obstacle');
assert.equal(vehicleIntersectsObstacle(new THREE.Vector3(0, 0, 0), Math.PI / 4, body,
  new THREE.Box3(new THREE.Vector3(2, 0, 2), new THREE.Vector3(2.1, 4, 2.1))), false, 'OBB does not turn empty diagonal corners into solid walls');
const vehicle = new THREE.Group();
const wheel = new THREE.Mesh(new THREE.BoxGeometry(.3, .8, .8));
wheel.position.y = .65; wheel.scale.y = 1.15;
vehicle.add(wheel);
const hidden = new THREE.Group();
hidden.visible = false;
const helper = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
helper.position.y = -99; hidden.add(helper); wheel.add(hidden);
groundVehicleOnWheels(vehicle, [wheel]);
assert.ok(Math.abs(visibleMeshBounds(wheel).min.y) < 1e-8, 'upgraded wheel bottoms touch asphalt; hidden descendants cannot move the origin');

const game = makeNewGame();
const bought = purchaseMarketVehicle(game, game.marketCars[0].id).save;
const id = bought.ownedCars[1].id;
bought.listings[id] = 400_000;
bought.worldParking = { [id]: { x: 76, z: 16, yaw: 0 } };
const restored = validateSave(JSON.parse(JSON.stringify(bought)))!;
assert.deepEqual(restored.worldParking, bought.worldParking, 'parking and ownership persist together');
assert.equal(restored.money, bought.money, 'migration does not refill test money');
const offer = buyerOffer(restored, id);
const sold = acceptWorldBuyer(restored, id, offer);
assert.equal(sold.money, restored.money + offer - Math.round(offer * .04));
assert.equal(sold.ownedCars.some((car) => car.id === id), false);
assert.equal(sold.worldParking?.[id], undefined);
assert.equal(sold.listings[id], undefined);
assert.equal(acceptWorldBuyer(sold, id, offer), sold, 'double-click cannot credit a sale twice');
assert.equal(acceptWorldBuyer({ ...restored, ownedCars: [restored.ownedCars[1]] }, id, offer).ownedCars.length, 1, 'last vehicle is protected');
assert.equal(validateSave({ ...bought, worldParking: { [id]: { x: NaN, z: 0, yaw: 0 } } })?.money, bought.money, 'malformed parking never discards a financial save');
console.log('Street placement, crosswalk symmetry, swept body collision, tyre grounding and trade persistence passed');
