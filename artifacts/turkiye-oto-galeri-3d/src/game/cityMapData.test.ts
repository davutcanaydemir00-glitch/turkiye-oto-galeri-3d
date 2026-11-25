import assert from 'node:assert/strict';
import {
  CITY_MAP_PLACES,
  CITY_MAP_STREET_COORDINATES,
  CITY_MAP_NEARBY_EXTENT,
  worldToCityMap,
  projectCityMapPoint,
  getCityMapStreetCoordinates,
} from './cityMapData';
import { ISTANBUL_ROAD_SPACING, ISTANBUL_WORLD_BOUNDS } from './istanbulDistrict';

assert.equal(CITY_MAP_STREET_COORDINATES.length, 17, 'map includes all 17 city street centerlines');
assert.equal(CITY_MAP_STREET_COORDINATES[0], -480);
assert.equal(CITY_MAP_STREET_COORDINATES.at(-1), 480);
assert.equal(
  CITY_MAP_STREET_COORDINATES[1] - CITY_MAP_STREET_COORDINATES[0],
  ISTANBUL_ROAD_SPACING,
  'street grid uses the scene-authored 60m spacing',
);

assert.deepEqual(worldToCityMap({ x: -ISTANBUL_WORLD_BOUNDS, z: -ISTANBUL_WORLD_BOUNDS }), { x: 0, y: 0 });
assert.deepEqual(worldToCityMap({ x: ISTANBUL_WORLD_BOUNDS, z: ISTANBUL_WORLD_BOUNDS }), { x: 100, y: 100 });
assert.deepEqual(worldToCityMap({ x: 0, z: 0 }), { x: 50, y: 50 });
const byId = new Map(CITY_MAP_PLACES.map((place) => [place.id, place]));
const nearbyCenter = { x: 65, z: 60 };
assert.deepEqual(projectCityMapPoint(nearbyCenter, 'nearby', nearbyCenter), { x: 50, y: 50 });
assert.deepEqual(
  projectCityMapPoint({ x: nearbyCenter.x + CITY_MAP_NEARBY_EXTENT / 2, z: nearbyCenter.z }, 'nearby', nearbyCenter),
  { x: 100, y: 50 },
  'nearby view spans 280m and remains centered on the player',
);
assert.ok(getCityMapStreetCoordinates('nearby', nearbyCenter).length > 0);
assert.equal(projectCityMapPoint({ x: 0, z: 0 }, 'city', nearbyCenter).x, worldToCityMap({ x: 0, z: 0 }).x);
const fuel = byId.get('fuel')!;
const service = byId.get('service')!;
const nearbyFuel = projectCityMapPoint(fuel, 'nearby', nearbyCenter);
const nearbyService = projectCityMapPoint(service, 'nearby', nearbyCenter);
const fullFuel = projectCityMapPoint(fuel, 'city', nearbyCenter);
const fullService = projectCityMapPoint(service, 'city', nearbyCenter);
assert.ok(
  Math.hypot(nearbyFuel.x - nearbyService.x, nearbyFuel.y - nearbyService.y) >
    Math.hypot(fullFuel.x - fullService.x, fullFuel.y - fullService.y) * 3,
  'nearby view separates close scene-authored service pins for legibility',
);

assert.deepEqual([byId.get('market')?.x, byId.get('market')?.z], [90, 30], 'market matches ISTANBUL_MARKET_CENTER');
assert.deepEqual([byId.get('fuel')?.x, byId.get('fuel')?.z], [-15, 15], 'fuel fixture matches sceneKit station block');
assert.deepEqual([byId.get('wash')?.x, byId.get('wash')?.z], [45, 15], 'wash fixture matches sceneKit wash bay');
assert.deepEqual([byId.get('dealer')?.x, byId.get('dealer')?.z], [-24, -26], 'dealership pin sits on the showroom built by dealership.ts');
assert.deepEqual([byId.get('service')?.x, byId.get('service')?.z], [15, 20.5], 'service matches sceneKit garage center');
assert.deepEqual([byId.get('galata')?.x, byId.get('galata')?.z], [390, -390], 'Galata matches istanbulDistrict landmark');
assert.deepEqual([byId.get('mosque')?.x, byId.get('mosque')?.z], [-30, -210], 'mosque matches istanbulDistrict landmark');
assert.deepEqual([byId.get('minaret')?.x, byId.get('minaret')?.z], [50.8, -50.8], 'minaret matches sceneKit landmark');
