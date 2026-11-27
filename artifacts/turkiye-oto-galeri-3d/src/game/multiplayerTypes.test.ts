import assert from 'node:assert/strict';
import test from 'node:test';
import { interpolateMotion } from './multiplayerTypes';

const motion = (yaw: number) => ({
  x: 10, z: 20, yaw, speed: 8, steer: .4, wheel: 1,
  onFoot: false, walking: false, running: false,
});
test('interpolation follows the shortest path through the yaw wrap', () => {
  const pose = interpolateMotion(motion(Math.PI - .1), motion(-Math.PI + .1), .5);
  assert.ok(Math.abs(Math.abs(pose.yaw) - Math.PI) < .0001);
  assert.equal(pose.x, 10);
});
