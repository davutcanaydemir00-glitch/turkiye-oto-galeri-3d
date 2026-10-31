const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const driveSafety = require('../src/game/driveSafety.ts');

function loadTypeScript(filename, dependencies = {}) {
  const source = fs.readFileSync(path.resolve(__dirname, '../src/game', filename), 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', output)((name) => {
    if (name === './driveSafety') return driveSafety;
    if (dependencies[name]) return dependencies[name];
    throw new Error(`Unexpected module: ${name}`);
  }, loaded, loaded.exports);
  return loaded.exports;
}

const {
  advanceCityTraffic,
  advanceTrafficClock,
  cityTrafficPhaseForPosition,
  trafficWheelRollRadians,
  wrapTrafficZ,
} = loadTypeScript('trafficMotion.ts');

const initial = driveSafety.initialTrafficPosition(0, -30, 1);
const phase = cityTrafficPhaseForPosition(initial.x, 1);
assert.equal(driveSafety.trafficPositionAt(0, phase, 1, -30).x, initial.x);
assert.equal(driveSafety.trafficPositionAt(16, phase, 1, -30).z, initial.z);
const firstFrame = advanceCityTraffic(0, null, 0.016, phase, 1, -30, true, false);
assert.ok(Math.abs(firstFrame.elapsedMs - 16) < 1e-9, 'first frame advances a local clock, not a global epoch');
assert.ok(firstFrame.movedMeters > 0 && firstFrame.movedMeters < 0.1);

const signalPhase = cityTrafficPhaseForPosition(-10, 1);
let clock = 0;
let stop = null;
for (let i = 0; i < 10; i++) {
  const step = advanceCityTraffic(clock, stop, 0.1, signalPhase, 1, 0, false, false);
  clock = step.elapsedMs;
  stop = step.stoppedAt;
}
const stoppedPosition = driveSafety.trafficPositionAt(clock, signalPhase, 1, 0);
assert.equal(stop, 0, 'car must latch at the intersection stop line');
assert.ok(Math.abs(stoppedPosition.x - (-5)) < 1e-6);
const held = advanceCityTraffic(clock, stop, 0.1, signalPhase, 1, 0, false, false);
assert.equal(held.elapsedMs, clock);
assert.equal(held.movedMeters, 0);
assert.equal(held.stopped, true, 'red-light hold activates the brake lamps');
assert.equal(trafficWheelRollRadians(held.movedMeters, 0.34, 1), 0, 'stopped wheels do not spin');
const fractionalPhase = cityTrafficPhaseForPosition(-5.2, 1);
const fractionalStop = advanceCityTraffic(0, null, 0.1, fractionalPhase, 1, 0, false, false);
assert.ok(Math.abs(fractionalStop.elapsedMs - 40) < 1e-6, 'clock is fractionally clamped exactly at the five-metre stop line');
assert.ok(Math.abs(fractionalStop.movedMeters - 0.2) < 1e-6);

const yielded = advanceCityTraffic(clock, stop, 0.1, signalPhase, 1, 0, true, true);
assert.equal(yielded.elapsedMs, clock, 'player ahead pauses the same route clock without a lateral teleport');
assert.equal(yielded.stoppedAt, 0);
const resumed = advanceCityTraffic(clock, stop, 0.1, signalPhase, 1, 0, true, false);
assert.equal(resumed.elapsedMs, clock + 100);
assert.ok(Math.abs(driveSafety.trafficPositionAt(resumed.elapsedMs, signalPhase, 1, 0).x - (-4.5)) < 1e-6);
assert.ok(Math.abs(trafficWheelRollRadians(resumed.movedMeters, 0.34, 1) + 0.5 / 0.34) < 1e-9);
assert.equal(resumed.stoppedAt, null);

const reversePhase = cityTrafficPhaseForPosition(10, -1);
let reverse = advanceCityTraffic(0, null, 0.1, reversePhase, -1, 0, false, false);
while (reverse.elapsedMs < 1000) {
  reverse = advanceCityTraffic(reverse.elapsedMs, reverse.stoppedAt, 0.1, reversePhase, -1, 0, false, false);
}
assert.equal(reverse.stoppedAt, 0, 'opposite lane uses the same five-metre stop line');
assert.ok(Math.abs(driveSafety.trafficPositionAt(reverse.elapsedMs, reversePhase, -1, 0).x - 5) < 1e-6);

const wrapped = advanceTrafficClock(0, 1, 8, false);
assert.equal(wrapped.movedMeters, 0.8);
assert.equal(advanceTrafficClock(120, 1, 8, true).elapsedMs, 120);
assert.equal(wrapTrafficZ(110, 1000, 1, 8), -106);
const cityWrapPhase = cityTrafficPhaseForPosition(110, 1);
let cityWrap = { elapsedMs: 0, movedMeters: 0, stopped: false, stoppedAt: null };
for (let i = 0; i < 10; i++) {
  const step = advanceCityTraffic(cityWrap.elapsedMs, cityWrap.stoppedAt, 0.1, cityWrapPhase, 1, 0, true, false);
  cityWrap = { ...step, movedMeters: cityWrap.movedMeters + step.movedMeters };
}
assert.equal(cityWrap.movedMeters, 5, 'offscreen wrap still rolls wheels for actual travelled distance');
assert.ok(driveSafety.trafficPositionAt(cityWrap.elapsedMs, cityWrapPhase, 1, 0).x < -100);
const gameWorld = fs.readFileSync(path.resolve(__dirname, '../src/game/GameWorld.tsx'), 'utf8');
assert.doesNotMatch(gameWorld, /yieldedX|trafficEpoch/, 'NPC yielding must pause per-actor clocks, never teleport/resync a global path');
assert.match(gameWorld, /trafficWheelRollRadians\(motion\.movedMeters/, 'NPC wheels must roll from travelled distance');
assert.match(gameWorld, /motion\.stopped \? Math\.max\(2\.2, baseline\) : baseline/, 'stopped NPCs must illuminate brake lamps');
const fleetAssets = fs.readFileSync(path.resolve(__dirname, '../src/game/fleetAssets.ts'), 'utf8');
assert.match(fleetAssets, /if \(!handles\.brake\)/, 'models without authored taillamps need a fitted brake-light fallback');
console.log('PASS: locally clocked traffic, red-light stop/resume in both directions, player-yield holds, real-distance wheel roll, and offscreen wrap.');
