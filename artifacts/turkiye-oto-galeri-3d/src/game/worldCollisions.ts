import * as THREE from 'three';

/** OBB against static AABBs. Four separating axes protect the whole car, not its center. */
export function vehicleIntersectsObstacle(
  position: THREE.Vector3, yaw: number, local: THREE.Box3, obstacle: THREE.Box3,
) {
  if (obstacle.max.y <= position.y + .25 && obstacle.max.y - obstacle.min.y <= .3) return false;
  if (position.y + local.max.y <= obstacle.min.y || position.y + local.min.y >= obstacle.max.y) return false;
  const c = Math.cos(yaw), s = Math.sin(yaw), ac = Math.abs(c), as = Math.abs(s);
  const hx = (local.max.x - local.min.x) / 2, hz = (local.max.z - local.min.z) / 2;
  const lx = (local.min.x + local.max.x) / 2, lz = (local.min.z + local.max.z) / 2;
  const ox = (obstacle.max.x - obstacle.min.x) / 2, oz = (obstacle.max.z - obstacle.min.z) / 2;
  const dx = (obstacle.min.x + obstacle.max.x) / 2 - (position.x + c * lx + s * lz);
  const dz = (obstacle.min.z + obstacle.max.z) / 2 - (position.z - s * lx + c * lz);
  return Math.abs(dx) <= hx * ac + hz * as + ox &&
    Math.abs(dz) <= hx * as + hz * ac + oz &&
    Math.abs(dx * c - dz * s) <= hx + ox * ac + oz * as &&
    Math.abs(dx * s + dz * c) <= hz + ox * as + oz * ac;
}

export function vehicleHitsWorld(position: THREE.Vector3, yaw: number, local: THREE.Box3, obstacles: readonly THREE.Box3[]) {
  return obstacles.some((obstacle) => vehicleIntersectsObstacle(position, yaw, local, obstacle));
}

/** Substeps prevent a fast-moving car from skipping narrow trunks and posts. */
export function sweepVehicle(
  from: THREE.Vector3, target: THREE.Vector3, yaw: number,
  local: THREE.Box3, obstacles: readonly THREE.Box3[],
) {
  const steps = Math.max(1, Math.ceil(from.distanceTo(target) / .35));
  const accepted = from.clone();
  const candidate = from.clone();
  for (let index = 1; index <= steps; index++) {
    candidate.lerpVectors(from, target, index / steps);
    if (vehicleHitsWorld(candidate, yaw, local, obstacles)) return { position: accepted, collided: true };
    accepted.copy(candidate);
  }
  return { position: accepted, collided: false };
}

export function visibleMeshBounds(root: THREE.Object3D) {
  root.updateWorldMatrix(true, true);
  const bounds = new THREE.Box3();
  root.traverseVisible((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.computeBoundingBox();
    if (object.geometry.boundingBox) bounds.union(object.geometry.boundingBox.clone().applyMatrix4(object.matrixWorld));
  });
  return bounds;
}

/** Correct tyre/profile upgrades without moving wheel contact with body sway. */
export function groundVehicleOnWheels(vehicle: THREE.Object3D, wheels: readonly THREE.Object3D[]) {
  let bottom = Infinity;
  for (const wheel of wheels) bottom = Math.min(bottom, visibleMeshBounds(wheel).min.y);
  if (!Number.isFinite(bottom)) return 0;
  for (const child of vehicle.children) child.position.y -= bottom;
  vehicle.updateWorldMatrix(true, true);
  return -bottom;
}
