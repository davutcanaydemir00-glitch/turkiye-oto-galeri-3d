import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  canEnterVehicle,
  canExitVehicle,
  canWalkTo,
  findSafeExitPosition,
  purchaseMarketVehicle,
  snapshotParkedVehiclePose,
  WALKER_MODEL_FORWARD_OFFSET,
  walkerHeadingAfterTurn,
} from './journeyRules';
import {
  createIstanbulDistrict,
  ISTANBUL_MARKET_CENTER,
  ISTANBUL_START_POSITION,
  ISTANBUL_START_YAW,
  ISTANBUL_WORLD_BOUNDS,
} from './istanbulDistrict';
import { resetWorldControls } from './touchControls';
import { effectiveRenderPixelRatio, MAX_RENDER_PIXELS } from './renderBudget';
import { trafficPositionAt } from './driveSafety';
import { CITY_AUTHORED_BUILDING_SITES } from './cityAssets';
import { createCity } from './sceneKit';
import { makeNewGame, validateSave } from './types';
import { planIstanbulStreetParcels } from './istanbulStreetArchitecture';
import { CITY_ROADS, CITY_ROAD_HALF_WIDTH } from './cityLayout';

const game = makeNewGame();
const firstCar = game.marketCars[0];
assert.ok(firstCar);
const purchase = purchaseMarketVehicle(game, firstCar.id);
assert.equal(purchase.success, true);
assert.equal(purchase.save.money, game.money - firstCar.price);
assert.equal(purchase.save.marketCars.some((car) => car.id === firstCar.id), false);
assert.equal(purchase.save.ownedCars.some((car) => car.id === firstCar.id), true);
assert.deepEqual(validateSave(JSON.parse(JSON.stringify(purchase.save)))?.ownedCars.map((car) => car.id), purchase.save.ownedCars.map((car) => car.id));
assert.equal(purchaseMarketVehicle(purchase.save, firstCar.id).success, false, 'removed listings cannot be purchased a second time');
const boardWidth = 7778;
const boardHeight = 5294;
const boardPixels = boardWidth * boardHeight;
for (const quality of ['low', 'medium', 'high'] as const) {
  const ratio = effectiveRenderPixelRatio(boardWidth, boardHeight, 2, quality === 'low' ? 0.9 : quality === 'medium' ? 1.05 : 1.5, MAX_RENDER_PIXELS[quality]);
  assert.ok(boardPixels * ratio * ratio <= MAX_RENDER_PIXELS[quality] + 1, `${quality} stays within its 7,778×5,294 render-pixel budget`);
}
assert.equal(effectiveRenderPixelRatio(915, 412, 2, 0.9, MAX_RENDER_PIXELS.low), 0.9);
assert.equal(effectiveRenderPixelRatio(915, 412, 2, 1.05, MAX_RENDER_PIXELS.medium), 1.05);
assert.equal(effectiveRenderPixelRatio(915, 412, 2, 1.5, MAX_RENDER_PIXELS.high), 1.5);
assert.deepEqual(trafficPositionAt(0, 0, 1, 60, 480), { x: -480, z: 62.6 }, 'traffic uses the expanded street span and avoids the market plaza lane');

const wall = new THREE.Box3(new THREE.Vector3(4, 0, -1), new THREE.Vector3(8, 4, 1));
assert.equal(canExitVehicle(0, new THREE.Vector3(2, 0, 0), ISTANBUL_WORLD_BOUNDS, [wall]), true);
assert.equal(canExitVehicle(4, new THREE.Vector3(2, 0, 0), ISTANBUL_WORLD_BOUNDS, [wall]), false);
assert.equal(canExitVehicle(0, new THREE.Vector3(5, 0, 0), ISTANBUL_WORLD_BOUNDS, [wall]), false);
assert.equal(canWalkTo(new THREE.Vector3(2, 0, 0), ISTANBUL_WORLD_BOUNDS, [wall]), true);
assert.equal(canWalkTo(new THREE.Vector3(6, 0, 0), ISTANBUL_WORLD_BOUNDS, [wall]), false);
assert.equal(canWalkTo(new THREE.Vector3(3.8, 0, 0), ISTANBUL_WORLD_BOUNDS, [wall]), false, 'the 0.3m foot radius clears nearby walls instead of checking only its center');
assert.equal(canWalkTo(new THREE.Vector3(3.5, 0, 0), ISTANBUL_WORLD_BOUNDS, [wall]), true);
const parkedHeroCar = new THREE.Box3(new THREE.Vector3(-1, 0, -2), new THREE.Vector3(1, 1.8, 2));
assert.equal(canWalkTo(new THREE.Vector3(1.2, 0, 0), ISTANBUL_WORLD_BOUNDS, [], [parkedHeroCar]), false, 'walking collides with the parked hero vehicle bounds');
const waterBarrier = new THREE.Box3(new THREE.Vector3(492, 0, -490), new THREE.Vector3(494, 4, 490));
assert.equal(canWalkTo(new THREE.Vector3(491.8, 0, 0), ISTANBUL_WORLD_BOUNDS, [waterBarrier]), false, 'the foot collider cannot edge into the water barrier');
const rightTurnForward = new THREE.Vector3(0, 0, -1).applyAxisAngle(
  new THREE.Vector3(0, 1, 0),
  walkerHeadingAfterTurn(0, 1, 1, 1),
);
const leftTurnForward = new THREE.Vector3(0, 0, -1).applyAxisAngle(
  new THREE.Vector3(0, 1, 0),
  walkerHeadingAfterTurn(0, -1, 1, 1),
);
assert.ok(rightTurnForward.x > 0, 'right input at north heading moves the walker forward toward world +X');
assert.ok(leftTurnForward.x < 0, 'left input at north heading moves the walker forward toward world -X');
const samForward = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), WALKER_MODEL_FORWARD_OFFSET);
assert.ok(samForward.z < -0.99, 'the +Z-facing Sam source is visually aligned to the actor’s -Z movement axis');
assert.equal(canWalkTo(new THREE.Vector3(ISTANBUL_WORLD_BOUNDS, 0, 0), ISTANBUL_WORLD_BOUNDS, []), false);
assert.equal(canEnterVehicle(3.1, 0), true);
assert.equal(canEnterVehicle(3.3, 0), false);
assert.equal(canEnterVehicle(2, 1), false);
const vehiclePosition = new THREE.Vector3(2, 0, -4);
const savedVehiclePosition = vehiclePosition.clone();
const savedVehicleYaw = -0.534791;
const parkedPose = snapshotParkedVehiclePose(vehiclePosition, savedVehicleYaw);
const exitPosition = findSafeExitPosition(vehiclePosition, Math.PI / 2, 0, ISTANBUL_WORLD_BOUNDS, [wall]);
assert.ok(exitPosition);
assert.equal(vehiclePosition.equals(savedVehiclePosition), true, 'exiting leaves the parked vehicle pose stable');
exitPosition!.z -= 2;
assert.equal(vehiclePosition.equals(savedVehiclePosition), true, 'walking cannot move the parked vehicle');
assert.equal(parkedPose.yaw, savedVehicleYaw, 're-entry restores the car yaw rather than the changed pedestrian heading');
assert.equal(parkedPose.position.equals(savedVehiclePosition), true, 're-entry retains the parked car position');
assert.equal(findSafeExitPosition(vehiclePosition, 0, 2, ISTANBUL_WORLD_BOUNDS, []), null);
assert.equal(findSafeExitPosition(new THREE.Vector3(0, 0, 0), 0, 0, ISTANBUL_WORLD_BOUNDS, [])?.x, -2.3, 'the driver exits through the cabin profile’s local -X door first');
const blockedDriverDoor = new THREE.Box3(new THREE.Vector3(-3, 0, -1), new THREE.Vector3(-1, 3, 1));
assert.equal(findSafeExitPosition(new THREE.Vector3(0, 0, 0), 0, 0, ISTANBUL_WORLD_BOUNDS, [blockedDriverDoor])?.x, 2.3, 'the passenger side remains a safe fallback');
const keyboard = new Set(['w', 'a']);
const touchPointers = new Map<number, 'left' | 'throttle'>([[1, 'left'], [2, 'throttle']]);
const activeTouches = new Set<'left' | 'throttle'>(['left', 'throttle']);
resetWorldControls(keyboard, touchPointers, activeTouches);
assert.equal(keyboard.size + touchPointers.size + activeTouches.size, 0, 'mode switch and blur clear keyboard and multitouch state');

const originalDocument = globalThis.document;
const gradient = { addColorStop() {} };
const canvasContext = new Proxy({
  fillStyle: '',
  font: '',
  textAlign: 'center',
  textBaseline: 'middle',
  globalCompositeOperation: 'source-over',
}, {
  get(target, property, receiver) {
    if (property === 'createLinearGradient' || property === 'createRadialGradient') return () => gradient;
    const existing = Reflect.get(target, property, receiver);
    return existing ?? (() => undefined);
  },
});
Object.defineProperty(globalThis, 'document', {
  configurable: true,
  value: { createElement: () => ({ width: 0, height: 0, getContext: () => canvasContext }) },
});
try {
  const scene = new THREE.Scene();
  const city = createCity(scene, false, {
    proceduralBuildings: false,
    proceduralTrees: false,
    proceduralLandmarks: false,
    proceduralFacilities: true,
    streetGrid: false,
    serviceFixtures: true,
  });
  assert.equal(scene.getObjectByName('city-block-sidewalk-instanced'), undefined,
    'the old raised 30 m block slabs must not bury cars or cover the shared 60 m street layout');
  const district = createIstanbulDistrict(scene, CITY_AUTHORED_BUILDING_SITES);
  assert.equal(scene.userData.istanbulWorldBounds, 510);
  assert.equal(scene.userData.istanbulRoadSpacing, 60);
  assert.equal(scene.userData.istanbulExpandedRoadSpan, 960);
  assert.equal(district.marketBays.length, 9);
    const parcelLayout = scene.userData.istanbulProceduralBuildingFootprints as ReturnType<typeof planIstanbulStreetParcels>;
    assert.ok(parcelLayout.length > 300, `parcel-level exclusions retain a dense district (${parcelLayout.length} procedural buildings)`);
    assert.ok(parcelLayout.filter((building) =>
      Math.hypot(building.x - ISTANBUL_START_POSITION.x, building.z - ISTANBUL_START_POSITION.z) < 150,
    ).length >= 18, 'the opening 150 m contains street-facing architecture instead of erased blocks');
    for (let i = 0; i < parcelLayout.length; i++) {
      const a = parcelLayout[i];
      for (let j = i + 1; j < parcelLayout.length; j++) {
        const b = parcelLayout[j];
        assert.ok(
          Math.abs(a.x - b.x) >= (a.width + b.width) / 2 + 0.64 ||
          Math.abs(a.z - b.z) >= (a.depth + b.depth) / 2 + 0.64,
          `procedural parcel footprints do not overlap (${i}, ${j})`,
        );
      }
      for (const site of CITY_AUTHORED_BUILDING_SITES) {
        const dx = Math.max(Math.abs(a.x - site.x) - a.width / 2, 0);
        const dz = Math.max(Math.abs(a.z - site.z) - a.depth / 2, 0);
        assert.ok(dx * dx + dz * dz >= (site.clearance + 1.5) ** 2,
          'procedural parcel keeps the authored city asset clearance');
      }
      for (const road of CITY_ROADS) {
        assert.ok(Math.abs(a.x - road) - a.width / 2 > CITY_ROAD_HALF_WIDTH &&
          Math.abs(a.z - road) - a.depth / 2 > CITY_ROAD_HALF_WIDTH,
        'procedural building footprints stay clear of both axes of every 60 m road');
      }
    }
    const facadeShells = scene.getObjectByName('istanbul-parcel-building-shells') as THREE.InstancedMesh | undefined;
    const parcelRoofs = scene.getObjectByName('istanbul-parcel-roofs') as THREE.InstancedMesh | undefined;
    const shopAwnings = scene.getObjectByName('istanbul-parcel-shop-awnings') as THREE.InstancedMesh | undefined;
    assert.ok(facadeShells && parcelRoofs && shopAwnings, 'instanced facade, roof and shop materials are present');
    const facadeMaterial = facadeShells!.material as THREE.MeshStandardMaterial;
    const windowFrames = scene.getObjectByName('istanbul-parcel-window-reveals') as THREE.InstancedMesh;
    const windowGlazing = scene.getObjectByName('istanbul-parcel-window-glazing') as THREE.InstancedMesh;
    assert.equal(windowFrames.count, windowGlazing.count);
    const frameTransform = new THREE.Matrix4(), glassTransform = new THREE.Matrix4();
    const frameCenter = new THREE.Vector3(), glassCenter = new THREE.Vector3(), outward = new THREE.Vector3();
    for (let index = 0; index < windowFrames.count; index++) {
      windowFrames.getMatrixAt(index, frameTransform);
      windowGlazing.getMatrixAt(index, glassTransform);
      frameCenter.setFromMatrixPosition(frameTransform);
      glassCenter.setFromMatrixPosition(glassTransform).sub(frameCenter);
      outward.set(0, 0, 1).transformDirection(frameTransform);
      assert.ok(glassCenter.dot(outward) > .1,
        'glazing clears its opaque reveal on all four rotated facade faces');
    }
    assert.equal(facadeShells!.geometry.getAttribute('color'), undefined, 'procedural shells rely on instance colors, not absent vertex colors');
    assert.equal(facadeMaterial.vertexColors, false, 'a missing geometry color attribute cannot black out facade instance colors');
    assert.ok(facadeShells!.instanceColor, 'building tint is carried by the instanceColor buffer');
    const firstFacadeTint = new THREE.Color();
    facadeShells!.getColorAt(0, firstFacadeTint);
    assert.ok(firstFacadeTint.r > 0.3 && firstFacadeTint.g > 0.3 && firstFacadeTint.b > 0.3,
      'facade instance tint remains a warm plaster color rather than near-black');
    for (const mesh of [parcelRoofs!, shopAwnings!]) {
      assert.equal(mesh.geometry.getAttribute('color'), undefined);
      assert.equal((mesh.material as THREE.MeshStandardMaterial).vertexColors, false,
        `${mesh.name} does not enable vertex colors without a geometry color attribute`);
      assert.ok(mesh.instanceColor);
    }
    const windowFrameMesh = scene.getObjectByName('istanbul-parcel-window-reveals') as THREE.InstancedMesh;
    assert.equal((windowFrameMesh.material as THREE.MeshStandardMaterial).color.getHexString(), 'b8aa91',
      'window frames use muted limestone rather than glaring white');
    const halfTurnIndex = parcelLayout.findIndex((parcel) => Math.abs(Math.sin(parcel.yaw)) < 0.1 && parcel.yaw > 2);
    assert.ok(halfTurnIndex >= 0, 'the procedural district includes a 180-degree-facing facade');
    const halfTurnMatrix = new THREE.Matrix4();
    const halfTurnScale = new THREE.Vector3();
    facadeShells!.getMatrixAt(halfTurnIndex, halfTurnMatrix);
    halfTurnMatrix.decompose(new THREE.Vector3(), new THREE.Quaternion(), halfTurnScale);
    assert.ok(Math.abs(halfTurnScale.x - parcelLayout[halfTurnIndex].width) < 0.001 &&
      Math.abs(halfTurnScale.z - parcelLayout[halfTurnIndex].depth) < 0.001,
    'a 180-degree yaw preserves the planned world footprint dimensions');
    const marketGround = scene.children
      .filter((object): object is THREE.Mesh => object instanceof THREE.Mesh)
      .find((mesh) => mesh.geometry instanceof THREE.PlaneGeometry &&
        Math.abs(mesh.position.x - ISTANBUL_MARKET_CENTER.x) < 0.01 &&
        Math.abs(mesh.position.z - ISTANBUL_MARKET_CENTER.z) < 0.01);
    assert.equal(marketGround?.receiveShadow, true, 'the asphalt market apron receives sun shadows');
    const districtBatches = scene.children.filter((object): object is THREE.InstancedMesh =>
      object instanceof THREE.InstancedMesh && object.name === 'istanbul-district-instanced',
    );
    assert.ok(districtBatches.length > 0, 'distant skyline and landmark instance batches are generated');
    for (const batch of districtBatches) {
      assert.equal((batch.material as THREE.MeshStandardMaterial).vertexColors, false,
        'district instance-color batches do not require a missing geometry color attribute');
    }
  assert.ok(ISTANBUL_START_POSITION.distanceTo(ISTANBUL_MARKET_CENTER) < 70, 'the first drive spawn is staged at the market approach');
  const toMarket = ISTANBUL_MARKET_CENTER.clone().sub(ISTANBUL_START_POSITION).setY(0).normalize();
  const openingForward = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), ISTANBUL_START_YAW);
  assert.ok(openingForward.dot(toMarket) > 0.98, 'the opening camera and drive heading frame the market and adjacent gallery');
  const landmarkNames: string[] = [];
  scene.traverse((object) => {
    if (object.name.includes('galata-tower') || object.name.includes('mosque-landmark') || object.name.includes('bridge-deck')) {
      landmarkNames.push(object.name);
    }
  });
  assert.ok(landmarkNames.includes('galata-tower-landmark'));
  assert.ok(landmarkNames.includes('istanbul-mosque-landmark'));
  assert.ok(landmarkNames.includes('bosphorus-suspension-bridge-deck'));
  const galata = scene.getObjectByName('galata-tower-landmark');
  assert.ok(galata && new THREE.Box3().setFromObject(galata).getCenter(new THREE.Vector3()).distanceTo(ISTANBUL_START_POSITION) < 600, 'Galata is within the clear skyline sightline from spawn');
  assert.equal(scene.userData.istanbulDistantSkylineBuildings, 5, 'five lightweight Istanbul silhouettes carry the far horizon');
  assert.ok(scene.children.filter((object) => object instanceof THREE.InstancedMesh).length >= 6, 'expanded street/building layers stay instanced');
  const authoredAssetObstacle = (
    bounds: THREE.Box3,
    x: number,
    z: number,
    scale: number,
    yaw: number,
  ) => bounds.clone()
    .applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(x, 0, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
      new THREE.Vector3(scale, scale, scale),
    ))
    .expandByScalar(0.32);
  const actualCityObstacles = [
    ...city.obstacles,
    ...district.obstacles,
    authoredAssetObstacle(new THREE.Box3(new THREE.Vector3(-22.598, 0, -16.388), new THREE.Vector3(22.598, 6.733, 16.388)), 150, 30, 0.72, 0),
    authoredAssetObstacle(new THREE.Box3(new THREE.Vector3(-16.6, 0, -12.6), new THREE.Vector3(16.6, 86.95, 14.2)), 150, -150, 0.82, 0),
    authoredAssetObstacle(new THREE.Box3(new THREE.Vector3(-16.6, 0, -12.6), new THREE.Vector3(16.6, 86.95, 14.2)), -90, -210, 0.78, Math.PI / 2),
    authoredAssetObstacle(new THREE.Box3(new THREE.Vector3(-16.6, 0, -12.6), new THREE.Vector3(16.6, 86.95, 14.2)), 100, -90, 0.74, Math.PI / 2),
  ];
  const openingExit = findSafeExitPosition(
    ISTANBUL_START_POSITION,
    ISTANBUL_START_YAW,
    0,
    ISTANBUL_WORLD_BOUNDS,
    actualCityObstacles,
  );
  assert.ok(openingExit, `fresh Istanbul spawn must have a safe door in the live city/district/authored colliders (city=${city.obstacles.length}, district=${district.obstacles.length})`);
  const driverDoor = ISTANBUL_START_POSITION.clone().addScaledVector(
    new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), ISTANBUL_START_YAW),
    -2.3,
  );
  assert.ok(openingExit!.distanceTo(driverDoor) < 0.001, 'the unobstructed Turkish driver-side door is preferred at the actual city spawn');
  assert.equal(canExitVehicle(0, new THREE.Vector3(65, 0, 60), ISTANBUL_WORLD_BOUNDS, [
    new THREE.Box3(new THREE.Vector3(64, 0, 59), new THREE.Vector3(66, 0.2, 61)),
  ]), true, 'thin walkable paving at the spawn does not trap the exit collider');
  assert.equal(canExitVehicle(0, new THREE.Vector3(65, 0, 60), ISTANBUL_WORLD_BOUNDS, [
    new THREE.Box3(new THREE.Vector3(64, 0, 59), new THREE.Vector3(66, 1.6, 61)),
  ]), false, 'full-height static city obstacles still block a door');
} finally {
  if (originalDocument) Object.defineProperty(globalThis, 'document', { configurable: true, value: originalDocument });
  else Reflect.deleteProperty(globalThis, 'document');
}

// A diagonal parked car must not trap a driver walking along its side.
const carLocal = new THREE.Box3(new THREE.Vector3(-1, 0, -2.2), new THREE.Vector3(1, 1.6, 2.2));
const carWorld = new THREE.Matrix4().makeRotationY(-0.534791);
carWorld.setPosition(65, 0, 60);
const carInverse = carWorld.clone().invert();
for (const forward of [0, -0.2, -0.8, -1.5, -3]) {
  const footWorld = new THREE.Vector3(-2.3, 0, forward).applyMatrix4(carWorld);
  assert.equal(canWalkTo(footWorld.clone().applyMatrix4(carInverse), Infinity, [carLocal]), true);
}
const throughCar = new THREE.Vector3(0, 0, 0).applyMatrix4(carWorld);
assert.equal(canWalkTo(throughCar.applyMatrix4(carInverse), Infinity, [carLocal]), false);

console.log('world journey CPU regressions passed');
