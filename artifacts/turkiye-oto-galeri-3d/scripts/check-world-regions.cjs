const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const THREE = require('three');

const regionPath = path.resolve(__dirname, '../src/game/worldRegions.ts');
const source = fs.readFileSync(regionPath, 'utf8');
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const loadedModule = { exports: {} };
new Function('require', 'module', 'exports', output)((name) => {
  if (name === 'three') return THREE;
  throw new Error(`Unexpected module: ${name}`);
}, loadedModule, loadedModule.exports);

const { createNonCityRegion, getRoadCenter } = loadedModule.exports;
for (const region of ['village', 'mountain', 'highway']) {
  const scene = new THREE.Scene();
  const dry = createNonCityRegion(scene, region, 'clear');
  const road = scene.children.find((child) => child instanceof THREE.Mesh && child.geometry.index?.count === 720);
  assert.ok(road, `${region} needs a segmented driveable road mesh`);
  assert.equal(road.geometry.getAttribute('position').count, 242);
  const normals = road.geometry.getAttribute('normal');
  let averageUp = 0;
  for (let i = 0; i < normals.count; i++) averageUp += normals.getY(i);
  assert.ok(averageUp / normals.count > 0.96, `${region} road triangles must face upward`);
  assert.ok(dry.spawn.x > -7 && dry.spawn.x < 7, `${region} spawn must be road-adjacent`);
  assert.ok(dry.obstacles.length > 2, `${region} should have real collision obstacles`);
  assert.ok(scene.children.length > 90, `${region} should include authored roadside scenery`);
  assert.equal(dry.elevationAt(dry.spawn.x, dry.spawn.z), dry.spawn.y);
  assert.equal(dry.trafficCount, region === 'mountain' ? 5 : region === 'highway' ? 7 : 6);
  const rainy = createNonCityRegion(new THREE.Scene(), region, 'rain');
  assert.ok(rainy.asphaltMaterial.roughness < dry.asphaltMaterial.roughness, 'rain should visibly wet the asphalt');
  if (region === 'mountain') {
    assert.ok(Math.abs(getRoadCenter(region, -100) - getRoadCenter(region, 100)) > 2);
    assert.ok(dry.elevationAt(dry.spawn.x + 24, dry.spawn.z) > dry.spawn.y, 'mountain shoulders should rise from the road');
    const terrain = scene.children.find((child) => child instanceof THREE.Mesh
      && child.geometry.getAttribute('color')?.count === child.geometry.getAttribute('position')?.count);
    assert.ok(terrain, 'alpine terrain needs a shaded color-varied height field');
    assert.equal(terrain.geometry.parameters.widthSegments, 96);
    let maxSlope = 0;
    let maxHeight = 0;
    for (let z = -140; z <= 140; z += 3) {
      for (let x = -130; x <= 130; x += 3) {
        const y = dry.elevationAt(x, z);
        maxHeight = Math.max(maxHeight, y);
        maxSlope = Math.max(maxSlope, Math.abs(dry.elevationAt(x + 1, z) - y));
      }
    }
    assert.ok(maxHeight < 20, 'distant ridges must not form giant walls');
    assert.ok(maxSlope < 0.8, 'height-field contours must stay smooth');
    const giantCone = scene.children.find((child) => child instanceof THREE.Mesh
      && child.geometry.type === 'ConeGeometry'
      && child.geometry.parameters.height > 20);
    assert.equal(giantCone, undefined, 'mountain skyline must not be a wall of giant cones');
    assert.ok(dry.rockMaterial && scene.children.some((child) => child instanceof THREE.Mesh && child.geometry.type === 'IcosahedronGeometry'), 'rocks need a shared detailed PBR material');
  }
}
console.log('PASS: curved alpine height-field/rock contours, Safranbolu village, and divided highway have upward-facing roads, fitted spawns, scenery, collision, and rain response.');
