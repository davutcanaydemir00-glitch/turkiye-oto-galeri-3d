import type { WorldParkingPose } from './worldTrading';

/** 1% of a 50 L tank is 0.5 L; 84 ₺/L keeps the old "fill up" service price (42 ₺ per %). */
export const FUEL_PRICE_PER_PERCENT = 42;
export const TANK_LITRES = 50;
export const FUEL_FLOW_PERCENT_PER_SECOND = 4;
export const WASH_PRICE = 350;
export const WASH_DURATION_SECONDS = 7;

export const PUMP_STOPS = [-18, -12].flatMap((x) => [
  { x, z: 12.7 },
  { x, z: 17.3 },
]);
export const WASH_BAY = { x: 45, z: 15, halfWidth: 1.8, halfDepth: 2.6 } as const;

export function nearPump(pose: Pick<WorldParkingPose, 'x' | 'z'>) {
  return PUMP_STOPS.some((stop) => Math.abs(pose.x - stop.x) < 2.6 && Math.abs(pose.z - stop.z) < 1.9);
}

export function insideWashBay(pose: Pick<WorldParkingPose, 'x' | 'z'>) {
  return Math.abs(pose.x - WASH_BAY.x) < WASH_BAY.halfWidth && Math.abs(pose.z - WASH_BAY.z) < WASH_BAY.halfDepth;
}

export function litresFromPercent(percent: number) {
  return percent * TANK_LITRES / 100;
}
