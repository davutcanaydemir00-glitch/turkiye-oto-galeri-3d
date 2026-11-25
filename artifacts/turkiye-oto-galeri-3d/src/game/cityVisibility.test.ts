import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCityArchitectureLod } from './cityArchitectureLod';
import { createCityAssetController } from './cityAssets';
import { isProtectedCityPlot } from './istanbulDistrict';

for (const [x, z] of [[90, 30], [-15, 15], [-24, -26], [-46, -30], [45, 15], [-30, -210], [390, -390]]) {
  assert.ok(isProtectedCityPlot(x, z, 14, 14), `Destinations must not be covered by generated buildings: ${x}/${z}`);
}
assert.equal(isProtectedCityPlot(270, 270, 12, 12), false, 'Ordinary blocks still contain buildings');

const sites = [
  { id: 'city-tower' as const, x: 400, z: -320, rotation: Math.PI / 2, scale: 0.82 },
  { id: 'city-garage' as const, x: -330, z: 210, rotation: 0, scale: 0.9 },
];
const scene = new THREE.Scene();
const proxyObstacles: THREE.Box3[] = [];
const lod = createCityArchitectureLod(scene, sites, 'low', proxyObstacles);
const body = scene.getObjectByName('city-architecture-distance-lod:0') as THREE.InstancedMesh;
assert.equal(body.count, 2, 'Far reserved sites must be visible before any GLB finishes');
assert.equal(proxyObstacles.length, 2, 'visible fallback buildings must collide before their downloads finish');
const matrix = new THREE.Matrix4();
body.getMatrixAt(0, matrix);
assert.ok(new THREE.Vector3().setFromMatrixPosition(matrix).distanceTo(new THREE.Vector3(400, 86.95 * .82 / 2 - .05, -320)) < .001);
lod.sync(new Set([sites[0]]));
assert.equal(body.count, 1, 'Detailed and distant versions must not overlap');
assert.equal(proxyObstacles.length, 1, 'a detailed building replaces rather than doubles its fallback collider');
lod.sync(new Set());
assert.equal(body.count, 2, 'Unloading detail must restore the distant silhouette');
assert.equal(proxyObstacles.length, 2, 'unloading detail preserves the building collision boundary');
lod.dispose();
assert.equal(scene.children.length, 0);
assert.equal(proxyObstacles.length, 0);

const loaded = new Set<string>();
const errors: unknown[] = [];
const streamed = new THREE.Scene();
const controller = createCityAssetController(streamed, [], 'high', (_, error) => errors.push(error), undefined, async (id) => {
  loaded.add(id);
  return {
    batches: [{ geometry: new THREE.BoxGeometry(10, 10, 10), material: new THREE.MeshStandardMaterial() }],
    bounds: new THREE.Box3(new THREE.Vector3(-5, 0, -5), new THREE.Vector3(5, 10, 5)),
    instances: [],
  };
});
controller.updateFocus(new THREE.Vector3(-210, 0, 90));
for (let attempt = 0; attempt < 10; attempt++) await new Promise<void>((resolve) => setImmediate(resolve));
assert.equal(errors.length, 0);
for (const id of ['city-garage', 'city-villa', 'city-retail', 'city-tower', 'city-olive']) {
  assert.ok(loaded.has(id), `Stationary loading must drain the two-request queue: ${id}`);
}
controller.dispose();
assert.equal(streamed.children.length, 0);
console.log('City distant visibility, detail replacement and stationary queue regressions passed');
