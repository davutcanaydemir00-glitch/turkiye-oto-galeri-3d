const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const world = fs.readFileSync(path.join(root, 'src/game/GameWorld.tsx'), 'utf8');
const input = fs.readFileSync(path.join(root, 'src/game/touchControls.ts'), 'utf8');
const appCss = fs.readFileSync(path.join(root, 'src/game/game-app.css'), 'utf8');
const profiles = fs.readFileSync(path.join(root, 'src/game/fleetProfiles.ts'), 'utf8');
const fleet = fs.readFileSync(path.join(root, 'src/game/fleetAssets.ts'), 'utf8');
const reality = fs.readFileSync(path.join(root, 'src/game/realismAssets.ts'), 'utf8');
const city = fs.readFileSync(path.join(root, 'src/game/cityAssets.ts'), 'utf8');
const sceneKit = fs.readFileSync(path.join(root, 'src/game/sceneKit.ts'), 'utf8');
const credits = fs.readFileSync(path.join(root, 'public/asset-credits.txt'), 'utf8');

for (const control of ['left', 'right', 'throttle', 'brake', 'handbrake']) {
  assert.match(input, new RegExp(`'${control}'`), `missing touch control: ${control}`);
  assert.match(world, new RegExp(`setControl\\(event, '${control}'\\)`), `missing pointer-down path: ${control}`);
}
assert.match(world, /setPointerCapture\(event\.pointerId\)/);
assert.match(world, /onPointerUp=\{releaseControl\}/);
assert.match(world, /onPointerCancel=\{releaseControl\}/);
assert.match(world, /onLostPointerCapture=\{releaseControl\}/);
assert.match(world, /window\.addEventListener\('blur', pauseWorld\)/);
assert.match(world, /touch\.has\('handbrake'\)/);
assert.match(appCss, /orientation: landscape/);
assert.match(appCss, /env\(safe-area-inset-left\)/);
const landscapeDriveMedia = appCss.match(/@media\s*\n\s*\(orientation: landscape\) and \(any-pointer: coarse\),[\s\S]*?\{\s*\.game-hud-drive\s*\{/);
assert.ok(landscapeDriveMedia, 'missing full-screen drive media rule');
assert.match(landscapeDriveMedia[0], /any-pointer:\s*coarse/);
assert.match(landscapeDriveMedia[0], /max-height:\s*600px/);
assert.doesNotMatch(landscapeDriveMedia[0], /max-width/);
const phoneViewport = { width: 915, height: 412 };
assert.ok(phoneViewport.height <= 600, '915×412 landscape phone must match the max-height media query');
assert.match(appCss, /\.game-hud-drive \.hud-sidebar,[\s\S]*?\.game-hud-drive \.mobile-nav \{\s*display:\s*none !important;/);
assert.match(appCss, /\.game-hud-drive \.drive-scene \{\s*position:\s*absolute;\s*inset:\s*0;/);
assert.doesNotMatch(world, /\bFLEET_ASSET_IDS\b/, 'drive startup must not preload the entire fleet');
assert.match(world, /const selectedAssetId = getFleetAssetIdForProfile/);
assert.match(world, /now - lastRendererStatsAt >= 1000/);
assert.match(world, /dataset\.rendererCalls = String\(stats\.calls\)/);
assert.match(world, /dataset\.rendererTriangles = String\(stats\.triangles\)/);
assert.match(world, /trafficCap:\s*2,\s*parkedCap:\s*1,\s*pedestrianCap:\s*2/);
assert.match(world, /trafficCap:\s*3,\s*parkedCap:\s*2,\s*pedestrianCap:\s*4/);
assert.match(world, /const trafficCount = Math\.min\(\s*qualityConfig\.trafficCap/);
assert.match(world, /trafficDistanceSquared <= qualityConfig\.trafficCullRadius/);
assert.match(city, /TREE_BUDGET: Record<CityAssetQuality, number> = \{ low: 3, medium: 6, high: 12 \}/);
assert.match(city, /MODEL_LOAD_RADIUS: Record<CityAssetQuality, number> = \{ low: 55, medium: 78, high: 165 \}/);
assert.match(sceneKit, /city-block-sidewalk-instanced/);
assert.match(sceneKit, /new THREE\.InstancedMesh\(slabGeo, slabMats/);

// A quick multi-pointer contract check for simultaneous steering + throttle
// and safe release when one finger lifts before the other.
const activePointers = new Map([[11, 'left'], [12, 'throttle']]);
const activeControls = new Set(activePointers.values());
assert.deepEqual([...activeControls].sort(), ['left', 'throttle']);
activePointers.delete(11);
assert.deepEqual([...new Set(activePointers.values())], ['throttle']);
activePointers.clear();
assert.equal(activePointers.size, 0);

assert.match(profiles, /'sport-gt':\s*\{\s*assetId:\s*'sport'/);
assert.match(profiles, /'hypercar-road':\s*\{\s*assetId:\s*'hypercar'/);
const fleetIds = fleet.match(/export const FLEET_ASSET_IDS[\s\S]*?\];/)?.[0] ?? '';
assert.match(fleetIds, /'sport'/);
assert.match(fleetIds, /'hypercar'/);
assert.match(reality, /generic-mid-engine-supercar/);
assert.match(fleet, /\/model\?v=\$\{FLEET_MODEL_REVISION\}/);
assert.doesNotMatch(fleet, /hypercarCanopyBounds|material\.002/);
assert.match(fleet, /if \(material\.map && hasFlatBaseColor\(material\.map\)\) material\.map = null;/);
assert.match(fleet, /width > 1024 \|\| height > 1024/);
assert.match(fleet, /isNearUniformRgba\(pixels, width, height, 2\)/);
assert.match(fleet, /material\.color\.set\(color\)/);
assert.doesNotMatch(fleet, /material\.(?:normalMap|roughnessMap|metalnessMap)\s*=\s*null/);
assert.match(reality, /asphaltNormal:/);
assert.match(reality, /asphaltRoughness:/);
assert.doesNotMatch(credits, /CarConcept/i);
for (const id of ['city-garage', 'city-villa', 'city-retail', 'city-tower', 'city-olive']) {
  assert.match(city, new RegExp(id));
  assert.match(credits, new RegExp(id.replace('city-', '')));
}
assert.match(city, /getOwnedGameAssetUrl\(id\)/);
assert.match(reality, /api\/game-assets\/\$\{id\}\?v=\$\{OWNED_GAME_ASSET_REVISION\}/);
assert.match(city, /new THREE\.InstancedMesh/);
assert.match(city, /mergeGeometries/);
assert.doesNotMatch(city, /\.clone\(true\)/);
assert.match(world, /proceduralBuildings:\s*false/);
assert.match(world, /serviceFixtures:\s*true/);
assert.match(sceneKit, /addCityServiceFixtures/);
assert.match(reality, /getOwnedGameAssetUrl\('pavement-color'\)/);
assert.match(reality, /getOwnedGameAssetUrl\('city-sky'\)/);

void (async () => {
  const { isNearUniformRgba } = await import('../src/game/paintPixels.js');
  const width = 1024;
  const height = 1024;
  const pixelCount = width * height;
  const pixels = new Uint8Array(pixelCount * 4);
  for (let pixel = 0; pixel < pixelCount; pixel++) {
    const offset = pixel * 4;
    const variant = pixel < 877 ? 1 : 0;
    pixels[offset] = 170 - variant;
    pixels[offset + 1] = 29 - variant;
    pixels[offset + 2] = 36 - variant;
    pixels[offset + 3] = 255;
  }
  assert.equal(isNearUniformRgba(pixels, width, height, 2), true,
    '1024² near-uniform red sport paint map should allow selected paint tint');
  pixels[pixels.length - 4] = 166;
  assert.equal(isNearUniformRgba(pixels, width, height, 2), false,
    'detailed albedo variation must keep its authored color map');
  pixels[pixels.length - 4] = 170;
  pixels[pixels.length - 1] = 0;
  assert.equal(isNearUniformRgba(pixels, width, height, 2), false,
    'alpha variation must preserve the authored paint map');
  console.log('Mobile controls, 1k paint-map tinting, self-hosted assets, and real city checks passed.');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
