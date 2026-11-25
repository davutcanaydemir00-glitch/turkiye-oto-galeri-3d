import * as THREE from 'three';
import type { GameSave, Vehicle } from './types';
import { galleryCapacity, normalizeVehicle } from './types';

export const FOOT_COLLIDER_RADIUS = 0.3;
const FOOT_COLLIDER_HALF_HEIGHT = 0.9;
const FOOT_STEP_HEIGHT = 0.35;
export const WALKER_MODEL_FORWARD_OFFSET = Math.PI;

export type PurchaseResult = {
  save: GameSave;
  success: boolean;
  message: string;
};

export function snapshotParkedVehiclePose(position: THREE.Vector3, yaw: number) {
  return { position: position.clone(), yaw };
}

/** Reuses the save's live stock, balance and gallery capacity; never grants a car. */
export function purchaseMarketVehicle(
  save: GameSave,
  id: string,
  negotiatedPrice?: number,
): PurchaseResult {
  const car = save.marketCars.find((item) => item.id === id);
  if (!car) return { save, success: false, message: 'Bu araç artık pazarda bulunmuyor.' };
  const price = Math.floor(negotiatedPrice ?? car.price);
  if (!Number.isFinite(price) || price <= 0 || price > car.price) {
    return { save, success: false, message: 'Satın alma fiyatı geçerli değil.' };
  }
  if (save.money < price) return { save, success: false, message: 'Bu aracı almak için yeterli bakiyen yok.' };
  if (save.ownedCars.length >= galleryCapacity(save.galleryLevel)) {
    return { save, success: false, message: 'Galeri kapasitesi dolu. İşletme ekranından alanını genişlet.' };
  }
  const purchased: Vehicle = normalizeVehicle({ ...car, price, repairCost: 0 });
  return {
    save: {
      ...save,
      money: save.money - price,
      ownedCars: [...save.ownedCars, purchased],
      marketCars: save.marketCars.filter((item) => item.id !== id),
    },
    success: true,
    message: `${car.name}, ${new Intl.NumberFormat('tr-TR').format(price)} ₺ karşılığında satın alındı.`,
  };
}

export function canExitVehicle(
  speedMps: number,
  candidate: THREE.Vector3,
  bounds: number,
  obstacles: readonly THREE.Box3[],
) {
  if (Math.abs(speedMps) > 0.35 || Math.abs(candidate.x) > bounds - 1 || Math.abs(candidate.z) > bounds - 1) {
    return false;
  }
  return !footColliderIntersects(candidate, obstacles);
}

function footColliderIntersects(candidate: THREE.Vector3, obstacles: readonly THREE.Box3[]) {
  const centerY = candidate.y + FOOT_COLLIDER_HALF_HEIGHT;
  const radius = FOOT_COLLIDER_RADIUS;
  return obstacles.some((obstacle) =>
    // Thin slabs/curbs whose top is at foot level are walkable ground, not walls.
    !(
      obstacle.max.y - obstacle.min.y <= FOOT_STEP_HEIGHT &&
      obstacle.max.y <= candidate.y + FOOT_STEP_HEIGHT &&
      obstacle.max.y >= candidate.y - 0.12
    ) &&
    candidate.x + radius >= obstacle.min.x &&
    candidate.x - radius <= obstacle.max.x &&
    centerY + FOOT_COLLIDER_HALF_HEIGHT >= obstacle.min.y &&
    centerY - FOOT_COLLIDER_HALF_HEIGHT <= obstacle.max.y &&
    candidate.z + radius >= obstacle.min.z &&
    candidate.z - radius <= obstacle.max.z,
  );
}

export function findSafeExitPosition(
  vehiclePosition: THREE.Vector3,
  yaw: number,
  speedMps: number,
  bounds: number,
  obstacles: readonly THREE.Box3[],
  traffic: readonly THREE.Vector3[] = [],
) {
  const side = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  // Cabin profiles put the Turkish driver seat at local X<0; use that door first.
  return [
    vehiclePosition.clone().addScaledVector(side, -2.3),
    vehiclePosition.clone().addScaledVector(side, 2.3),
  ].find((candidate) =>
    canExitVehicle(speedMps, candidate, bounds, obstacles) &&
    traffic.every((position) => position.distanceTo(candidate) > 3.2),
  ) ?? null;
}

export function canWalkTo(
  candidate: THREE.Vector3,
  bounds: number,
  obstacles: readonly THREE.Box3[],
  extraObstacles: readonly THREE.Box3[] = [],
) {
  if (Math.abs(candidate.x) > bounds - 1 || Math.abs(candidate.z) > bounds - 1) return false;
  return !footColliderIntersects(candidate, obstacles) && !footColliderIntersects(candidate, extraObstacles);
}

export function canEnterVehicle(distance: number, speedMps: number) {
  return distance <= 3.2 && Math.abs(speedMps) <= 0.35;
}

/** In Three.js +Y yaw turns the -Z forward vector toward world -X. */
export function walkerHeadingAfterTurn(heading: number, rightInput: number, dt: number, turnRate: number) {
  return heading - rightInput * dt * turnRate;
}
