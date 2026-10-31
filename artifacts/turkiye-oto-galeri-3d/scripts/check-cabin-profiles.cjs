const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const THREE = require('three');

async function loadCabinModule() {
  const source = fs.readFileSync(path.resolve(__dirname, '../src/game/vehicleCabin.ts'), 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const roundedBox = await import('three/examples/jsm/geometries/RoundedBoxGeometry.js');
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', output)((name) => {
    if (name === 'three') return THREE;
    if (name === 'three/examples/jsm/geometries/RoundedBoxGeometry.js') return roundedBox;
    throw new Error(`Unexpected module: ${name}`);
  }, loaded, loaded.exports);
  return loaded.exports;
}

const specs = [
  ['sedan', 2.7, 1.42, 4.55], ['hatch', 2.7, 1.49, 4.85], ['suv', 2.78, 1.94, 5.56],
  ['pickup', 2.75, 1.84, 6.54], ['van', 2.7, 2.06, 5.55], ['classic', 2.7, 1.53, 5.6],
  ['sport', 2.81, 1.34, 5.41], ['hypercar', 2.81, 1.31, 5.51],
  ['passenger-van', 2.7, 1.8, 5.05], ['pickup-covered', 2.75, 1.84, 5.15],
];

(async () => {
  const { createSupplementalCabin, resolveCabinProfile } = await loadCabinModule();
  for (const [assetId, width, height, length] of specs) {
    const glazing = assetId === 'hypercar'
      ? new THREE.Box3(new THREE.Vector3(-0.68, 0.85, -0.45), new THREE.Vector3(0.68, 1.05, 1.05))
      : undefined;
    const profile = resolveCabinProfile(assetId, width, height, length, glazing);
    const cabin = createSupplementalCabin(profile);
    const bounds = cabin.userData.supplementBounds;
    const envelope = profile.envelope;
    const eps = 0.015;
    assert.ok(bounds.min.x >= envelope.minX - eps && bounds.max.x <= envelope.maxX + eps, `${assetId} cabin must stay within normalized body/glazing width`);
    assert.ok(bounds.min.y >= envelope.minY - eps && bounds.max.y <= envelope.maxY + eps, `${assetId} cabin must stay below its roof/canopy`);
    assert.ok(bounds.min.z >= envelope.minZ - eps && bounds.max.z <= envelope.maxZ + eps, `${assetId} cabin must stay within its actual glazing envelope`);
    const pivot = profile.steeringPivot;
    assert.ok(profile.eyeAnchor[2] > pivot[2] + 0.3, `${assetId} driver's eyes must be behind the wheel so it is visible in a forward view`);
    assert.ok(profile.dashboardCenter[2] + profile.dashboardDepth * 0.5 < pivot[2] - 0.05, `${assetId} dashboard must be in front of the steering wheel, never between the wheel and the driver`);
    const eye = new THREE.Vector3(...profile.eyeAnchor);
    const floorRay = new THREE.Raycaster(eye, new THREE.Vector3(0, -1, 0));
    assert.ok(floorRay.intersectObject(cabin, true).some(hit => hit.object.name === 'cockpit-floor'), `${assetId} cabin floor must hide the road below the driver`);
    const firewallTarget = new THREE.Vector3(0.25, 0.4, envelope.minZ - 0.6);
    const firewallRay = new THREE.Raycaster(eye, firewallTarget.sub(eye).normalize());
    assert.ok(firewallRay.intersectObject(cabin, true).some(hit => hit.object.name === 'cockpit-firewall'), `${assetId} firewall must hide exterior wheel geometry below the dashboard`);
    const steeringWheel = cabin.userData.steeringWheel;
    assert.deepEqual([steeringWheel.position.x, steeringWheel.position.y, steeringWheel.position.z], pivot, `${assetId} steering wheel must rotate about its own in-cab pivot`);
    assert.ok(pivot[2] >= envelope.minZ && pivot[2] <= envelope.maxZ, `${assetId} steering pivot must be in the cabin`);
    const gauges = cabin.userData.gaugeNeedles;
    const rpmBefore = gauges[0].rotation.z;
    const speedBefore = gauges[1].rotation.z;
    cabin.userData.updateTelemetry(7_000, 180);
    assert.notEqual(gauges[0].rotation.z, rpmBefore, `${assetId} tachometer needle must respond to engine RPM`);
    assert.notEqual(gauges[1].rotation.z, speedBefore, `${assetId} speedometer needle must respond to speed`);
    if (assetId === 'hypercar') {
      assert.equal(profile.seats, 2, 'hypercar has two seats and no rear bench');
      assert.ok(profile.envelope.minZ >= -0.46 && profile.envelope.maxZ <= 1.06);
      assert.ok(profile.envelope.maxY <= 1.051);
      assert.ok(profile.eyeAnchor[2] > pivot[2] && profile.eyeAnchor[2] < profile.envelope.maxZ, 'hypercar camera belongs behind the steering wheel inside the canopy');
    }
    cabin.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => material.dispose());
      }
    });
  }
  console.log('PASS: supplemental cockpit geometry fits all ten normalized asset profiles, canopy-backed hypercar envelope, true steering pivots, and two-seat layout.');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
