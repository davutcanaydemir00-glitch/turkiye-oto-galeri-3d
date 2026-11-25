import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { FleetAssetId } from './fleetProfiles';

type Bounds = { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
type Anchor = [number, number, number];

export type CabinProfile = {
  assetId: FleetAssetId;
  envelope: Bounds;
  canopyEnvelope: Bounds;
  eyeAnchor: Anchor;
  steeringPivot: Anchor;
  dashboardCenter: Anchor;
  dashboardDepth: number;
  frontSeatZ: number;
  rearSeatZ: number;
  seats: 2 | 4;
};

type CabinSpec = {
  halfWidth: number;
  z: [number, number];
  ceiling: number;
  canopyY: number;
  eye: Anchor;
  steering: Anchor;
  dashboard: Anchor;
  frontSeatZ: number;
  rearSeatZ: number;
  seats: 2 | 4;
};

const SPECS: Record<FleetAssetId, CabinSpec> = {
  estate: { halfWidth: 0.7, z: [-1.1, 1.25], ceiling: 1.38, canopyY: 1.38, eye: [-0.33, 1.13, -0.66], steering: [-0.34, 0.78, -0.62], dashboard: [0, 0.71, -0.76], frontSeatZ: -0.03, rearSeatZ: 0.76, seats: 4 },
  coupe: { halfWidth: 0.68, z: [-0.92, 0.96], ceiling: 1.18, canopyY: 1.18, eye: [-0.32, 1, -0.45], steering: [-0.34, 0.7, -0.43], dashboard: [0, 0.64, -0.59], frontSeatZ: 0.09, rearSeatZ: 0.68, seats: 2 },
  jdm: { halfWidth: 0.66, z: [-0.87, 0.98], ceiling: 1.12, canopyY: 1.12, eye: [-0.32, 0.96, -0.43], steering: [-0.34, 0.68, -0.42], dashboard: [0, 0.62, -0.57], frontSeatZ: 0.1, rearSeatZ: 0.65, seats: 2 },
  'grand-tourer': { halfWidth: 0.71, z: [-0.75, 1.15], ceiling: 1.17, canopyY: 1.17, eye: [-0.34, 1, -0.29], steering: [-0.35, 0.7, -0.29], dashboard: [0, 0.64, -0.46], frontSeatZ: 0.22, rearSeatZ: 0.8, seats: 2 },
  'compact-suv': { halfWidth: 0.7, z: [-1.08, 1.06], ceiling: 1.53, canopyY: 1.53, eye: [-0.33, 1.24, -0.62], steering: [-0.35, 0.83, -0.6], dashboard: [0, 0.76, -0.75], frontSeatZ: -0.01, rearSeatZ: 0.73, seats: 4 },
  sedan: { halfWidth: 0.69, z: [-1.08, 1.05], ceiling: 1.36, canopyY: 1.36, eye: [-0.32, 1.12, -0.69], steering: [-0.34, 0.78, -0.64], dashboard: [0, 0.72, -0.78], frontSeatZ: -0.06, rearSeatZ: 0.72, seats: 4 },
  hatch: { halfWidth: 0.65, z: [-0.94, 0.94], ceiling: 1.28, canopyY: 1.28, eye: [-0.3, 1.04, -0.58], steering: [-0.32, 0.73, -0.55], dashboard: [0, 0.67, -0.67], frontSeatZ: 0.01, rearSeatZ: 0.62, seats: 4 },
  suv: { halfWidth: 0.72, z: [-1.12, 1.13], ceiling: 1.58, canopyY: 1.58, eye: [-0.34, 1.25, -0.72], steering: [-0.36, 0.82, -0.68], dashboard: [0, 0.76, -0.83], frontSeatZ: -0.04, rearSeatZ: 0.78, seats: 4 },
  pickup: { halfWidth: 0.69, z: [-0.78, 0.72], ceiling: 1.24, canopyY: 1.24, eye: [-0.32, 1.01, -0.5], steering: [-0.34, 0.71, -0.47], dashboard: [0, 0.65, -0.58], frontSeatZ: 0.04, rearSeatZ: 0.48, seats: 2 },
  van: { halfWidth: 0.72, z: [-1.03, 0.7], ceiling: 1.72, canopyY: 1.72, eye: [-0.34, 1.32, -0.48], steering: [-0.36, 0.88, -0.43], dashboard: [0, 0.8, -0.57], frontSeatZ: 0.02, rearSeatZ: 0.48, seats: 2 },
  classic: { halfWidth: 0.68, z: [-1.1, 1.08], ceiling: 1.4, canopyY: 1.4, eye: [-0.32, 1.14, -0.7], steering: [-0.34, 0.78, -0.65], dashboard: [0, 0.72, -0.78], frontSeatZ: -0.05, rearSeatZ: 0.73, seats: 4 },
  sport: { halfWidth: 0.68, z: [-0.78, 1.04], ceiling: 1.08, canopyY: 1.08, eye: [-0.37, 1.02, 0.1], steering: [-0.37, 0.7, -0.4], dashboard: [0, 0.62, -0.58], frontSeatZ: 0.1, rearSeatZ: 0.72, seats: 2 },
  hypercar: { halfWidth: 0.68, z: [-0.78, 1.04], ceiling: 1.08, canopyY: 1.08, eye: [-0.37, 1.02, 0.1], steering: [-0.37, 0.7, -0.4], dashboard: [0, 0.62, -0.58], frontSeatZ: 0.1, rearSeatZ: 0.72, seats: 2 },
  'passenger-van': { halfWidth: 0.73, z: [-1.2, 1.22], ceiling: 1.7, canopyY: 1.7, eye: [-0.34, 1.31, -0.78], steering: [-0.36, 0.87, -0.72], dashboard: [0, 0.79, -0.88], frontSeatZ: -0.25, rearSeatZ: 0.73, seats: 4 },
  'pickup-covered': { halfWidth: 0.7, z: [-0.86, 0.78], ceiling: 1.31, canopyY: 1.31, eye: [-0.33, 1.04, -0.51], steering: [-0.34, 0.74, -0.5], dashboard: [0, 0.67, -0.61], frontSeatZ: 0.03, rearSeatZ: 0.5, seats: 2 },
};

function boxBounds(minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number): Bounds {
  return { minX, maxX, minY, maxY, minZ, maxZ };
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function resolveCabinProfile(
  assetId: FleetAssetId,
  width: number,
  height: number,
  _length: number,
  glazingBounds?: THREE.Box3,
  steeringAnchor?: THREE.Vector3,
): CabinProfile {
  const baseSpec = SPECS[assetId];
  // A modelled steering wheel is the reliable driver reference; the eye sits
  // above and behind it (forward is -Z) and the seat follows.
  const spec: CabinSpec = steeringAnchor ? {
    ...baseSpec,
    eye: [steeringAnchor.x, steeringAnchor.y + 0.36, steeringAnchor.z + 0.52],
    steering: [steeringAnchor.x, steeringAnchor.y, steeringAnchor.z],
    frontSeatZ: steeringAnchor.z + 0.52,
    ceiling: Math.max(baseSpec.ceiling, steeringAnchor.y + 0.5),
    canopyY: Math.max(baseSpec.canopyY, steeringAnchor.y + 0.5),
    z: [Math.min(baseSpec.z[0], steeringAnchor.z - 0.5), Math.max(baseSpec.z[1], steeringAnchor.z + 1.4)],
  } : baseSpec;
  let minZ = spec.z[0];
  let maxZ = spec.z[1];
  let maxY = spec.ceiling;
  let halfWidth = Math.min(spec.halfWidth, width * 0.34);
  let canopy = boxBounds(-halfWidth, halfWidth, spec.ceiling * 0.78, spec.canopyY, minZ, maxZ);

  if (glazingBounds && !glazingBounds.isEmpty()) {
    const glassSize = glazingBounds.getSize(new THREE.Vector3());
    if (glassSize.z > (spec.z[1] - spec.z[0]) * 0.42 && glazingBounds.max.y > spec.ceiling * 0.65) {
      minZ = Math.max(spec.z[0], glazingBounds.min.z + 0.025);
      maxZ = Math.min(spec.z[1], glazingBounds.max.z - 0.025);
      maxY = Math.min(spec.ceiling, glazingBounds.max.y - 0.015);
      halfWidth = Math.min(halfWidth, Math.max(0.48, glassSize.x * 0.58));
      canopy = boxBounds(
        Math.max(-halfWidth, glazingBounds.min.x),
        Math.min(halfWidth, glazingBounds.max.x),
        Math.max(spec.ceiling * 0.64, glazingBounds.min.y),
        Math.max(Math.max(spec.ceiling * 0.64, glazingBounds.min.y), Math.min(spec.canopyY, glazingBounds.max.y)),
        minZ,
        maxZ,
      );
      if (maxZ - minZ < 0.42) {
        minZ = spec.z[0];
        maxZ = spec.z[1];
        maxY = spec.ceiling;
        halfWidth = Math.min(spec.halfWidth, width * 0.34);
      }
    }
  }

  maxY = Math.max(0.96, Math.min(maxY, height + 0.08));
  const envelope = boxBounds(-halfWidth, halfWidth, 0, maxY, minZ, maxZ);
  const fitZ = (z: number, margin = 0.12) => clamp(z, minZ + margin, maxZ - margin);
  const eyeAnchor: Anchor = [
    clamp(spec.eye[0], -halfWidth + 0.12, halfWidth - 0.12),
    clamp(spec.eye[1], 0.78, maxY - 0.035),
    // Forward is -Z: the driver's eyes must be behind the wheel, at the seat,
    // not at the front glazing (which hides the wheel behind the camera).
    fitZ(spec.frontSeatZ, 0.18),
  ];
  const steeringPivot: Anchor = [
    clamp(spec.steering[0], -halfWidth + 0.14, halfWidth - 0.14),
    clamp(spec.steering[1], 0.5, maxY - 0.28),
    fitZ(spec.steering[2], 0.14),
  ];
  const dashboardDepth = Math.min(0.42, (maxZ - minZ) * 0.25, Math.max(0.04, steeringPivot[2] - minZ - 0.095));
  const dashboardCenter: Anchor = [
    0,
    clamp(spec.dashboard[1], 0.46, maxY - 0.34),
    steeringPivot[2] - 0.08 - dashboardDepth * 0.5,
  ];
  return {
    assetId,
    envelope,
    canopyEnvelope: canopy,
    eyeAnchor,
    steeringPivot,
    dashboardCenter,
    dashboardDepth,
    frontSeatZ: fitZ(spec.frontSeatZ, 0.3),
    rearSeatZ: fitZ(spec.rearSeatZ, 0.32),
    seats: spec.seats,
  };
}

const matte = (color: THREE.ColorRepresentation, roughness = 0.82, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

function roundedPart(
  parent: THREE.Object3D,
  size: [number, number, number],
  position: Anchor,
  material: THREE.Material,
  bevelRatio = 0.16,
) {
  const radius = Math.min(...size) * bevelRatio;
  const geometry = new RoundedBoxGeometry(...size, 3, Math.max(0.004, radius));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function createGauge(
  parent: THREE.Object3D,
  center: Anchor,
  radius: number,
  bezelMaterial: THREE.Material,
  faceMaterial: THREE.Material,
) {
  const gauge = new THREE.Group();
  gauge.position.set(...center);
  parent.add(gauge);
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.012, 8, 30), bezelMaterial);
  gauge.add(bezel);
  const face = new THREE.Mesh(new THREE.CircleGeometry(radius - 0.012, 28), faceMaterial);
  face.position.z = -0.008;
  gauge.add(face);
  for (let i = 0; i <= 10; i++) {
    const angle = -Math.PI * 0.76 + (Math.PI * 1.52 * i) / 10;
    const tick = new THREE.Mesh(
      new THREE.BoxGeometry(i % 5 === 0 ? 0.012 : 0.007, i % 5 === 0 ? 0.028 : 0.018, 0.008),
      bezelMaterial,
    );
    tick.position.set(Math.sin(angle) * radius * 0.75, Math.cos(angle) * radius * 0.75, 0.004);
    tick.rotation.z = -angle;
    gauge.add(tick);
  }
  const needlePivot = new THREE.Group();
  needlePivot.position.z = 0.018;
  gauge.add(needlePivot);
  const needle = roundedPart(needlePivot, [0.009, radius * 0.7, 0.008], [0, radius * 0.33, 0], matte('#df7057', 0.42, 0.15), 0.28);
  const hub = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), bezelMaterial);
  hub.position.z = 0.014;
  needlePivot.add(hub);
  return {
    needlePivot,
    update: (ratio: number) => {
      needlePivot.rotation.z = -Math.PI * 0.76 + clamp(ratio, 0, 1) * Math.PI * 1.52;
    },
  };
}

export function createSupplementalCabin(profile: CabinProfile) {
  const cabin = new THREE.Group();
  cabin.name = `${profile.assetId} fitted cockpit supplement`;
  cabin.userData.playerOnlyCabin = true;
  cabin.userData.cabinEnvelope = profile.envelope;
  cabin.userData.steeringPivot = profile.steeringPivot;

  const { envelope } = profile;
  const halfWidth = Math.min(Math.abs(envelope.minX), envelope.maxX);
  const height = envelope.maxY;
  const zSpan = envelope.maxZ - envelope.minZ;
  const dark = matte('#202729', 0.78);
  const soft = matte('#3a3935', 0.9);
  const stitch = matte('#8e8674', 0.52, 0.28);
  const gaugeFace = matte('#101719', 0.58);
  const seat = matte('#46423a', 0.95);
  const dashboardZ = profile.dashboardCenter[2];
  const dashboardY = profile.dashboardCenter[1];
  const dashDepth = profile.dashboardDepth;
  const dashWidth = Math.min(halfWidth * 1.7, envelope.maxX - envelope.minX - 0.12);

  // Replace the non-physical architectural blocker with actual cabin surfaces:
  // carpet and a low firewall, leaving the real glazing clear.
  const floor = roundedPart(cabin, [halfWidth * 1.94, 0.035, zSpan * 0.96], [0, 0.1, (envelope.minZ + envelope.maxZ) * 0.5], dark, 0.1);
  floor.name = 'cockpit-floor';
  const firewallTop = dashboardY + 0.06;
  const firewall = roundedPart(cabin, [halfWidth * 1.94, firewallTop - 0.1175, 0.035], [0, (firewallTop + 0.1175) * 0.5, envelope.minZ + 0.025], dark, 0.1);
  firewall.name = 'cockpit-firewall';

  // Upholstered, rounded dashboard and low-set instrument binnacle.
  const dashboard = roundedPart(cabin, [dashWidth, 0.14, dashDepth], [0, dashboardY, dashboardZ], dark, 0.26);
  dashboard.name = 'cockpit-dashboard';
  const binnacleDepth = Math.min(0.15, dashDepth * 0.6);
  const binnacleZ = dashboardZ + dashDepth * 0.27;
  const binnacleWidth = Math.min(0.5, dashWidth * 0.56, (halfWidth - Math.abs(profile.steeringPivot[0])) * 1.9);
  const gaugeRadius = Math.min(0.105, binnacleWidth * 0.22);
  const dialY = Math.min(height - 0.14 - gaugeRadius, dashboardY + 0.13);
  const binnacle = roundedPart(
    cabin,
    [binnacleWidth, gaugeRadius * 2.3, binnacleDepth],
    [profile.steeringPivot[0], dialY, binnacleZ],
    soft,
    0.3,
  );
  binnacle.name = 'cockpit-instrument-binnacle';

  const dialZ = binnacleZ + binnacleDepth * 0.5 + 0.012;
  const dialOffset = binnacleWidth * 0.245;
  const rpmGauge = createGauge(cabin, [profile.steeringPivot[0] - dialOffset, dialY, dialZ], gaugeRadius, stitch, gaugeFace);
  const speedGauge = createGauge(cabin, [profile.steeringPivot[0] + dialOffset, dialY, dialZ], gaugeRadius, stitch, gaugeFace);

  // Compact center console follows the occupied cabin envelope, never the whole vehicle length.
  const consoleZ = clamp((dashboardZ + profile.frontSeatZ) * 0.5, envelope.minZ + 0.2, envelope.maxZ - 0.2);
  roundedPart(cabin, [0.23, 0.12, Math.min(0.36, zSpan * 0.24)], [0, 0.34, consoleZ], soft, 0.28);
  roundedPart(cabin, [0.14, 0.07, 0.13], [0, 0.43, consoleZ - 0.035], stitch, 0.3);

  // Rounded seat cushions, padded backs and headrests in the real two/four-seat layout.
  const seatWidth = Math.min(0.42, halfWidth * 0.66);
  const seatDepth = Math.min(0.47, zSpan * 0.3);
  const seatOffset = Math.min(0.28, halfWidth * 0.39);
  const seatBaseY = 0.19;
  const backHeight = Math.min(0.48, Math.max(0.34, height - 0.53));
  for (const x of [-seatOffset, seatOffset]) {
    roundedPart(cabin, [seatWidth, 0.15, seatDepth], [x, seatBaseY, profile.frontSeatZ], seat, 0.2);
    const backZ = clamp(profile.frontSeatZ + seatDepth * 0.27, envelope.minZ + 0.12, envelope.maxZ - 0.12);
    const back = roundedPart(cabin, [seatWidth * 0.98, backHeight, 0.13], [x, seatBaseY + 0.16 + backHeight * 0.5, backZ], seat, 0.18);
    back.rotation.x = -0.09;
    if (height > 1.12) {
      roundedPart(cabin, [seatWidth * 0.43, 0.13, 0.12], [x, Math.min(height - 0.11, seatBaseY + backHeight + 0.36), backZ - 0.02], seat, 0.28);
    }
  }
  if (profile.seats === 4) {
    const rearSeatZ = profile.rearSeatZ;
    roundedPart(cabin, [halfWidth * 1.42, 0.14, Math.min(0.42, seatDepth)], [0, seatBaseY, rearSeatZ], seat, 0.22);
    const rearBack = roundedPart(cabin, [halfWidth * 1.4, 0.38, 0.13], [0, seatBaseY + 0.29, rearSeatZ + 0.1], seat, 0.22);
    rearBack.rotation.x = -0.08;
  }

  // Narrow soft door cards stay inside the profiled glazing/body width.
  const doorLength = Math.min(zSpan * 0.48, 0.92);
  const doorCenterZ = clamp((envelope.minZ + envelope.maxZ) * 0.5, envelope.minZ + doorLength * 0.5, envelope.maxZ - doorLength * 0.5);
  for (const side of [-1, 1]) {
    const x = side * (halfWidth - 0.075);
    roundedPart(cabin, [0.1, 0.29, doorLength], [x, 0.48, doorCenterZ], dark, 0.28);
    roundedPart(cabin, [0.025, 0.035, 0.17], [x - side * 0.018, 0.55, profile.frontSeatZ - 0.12], stitch, 0.32);
  }

  // A centered local steering pivot means steering rotates around the hub, not the whole rim's world position.
  const [wheelX, wheelY, wheelZ] = profile.steeringPivot;
  const steeringWheel = new THREE.Group();
  steeringWheel.name = 'cockpit steering wheel';
  steeringWheel.position.set(wheelX, wheelY, wheelZ);
  const wheelRadius = Math.min(0.175, halfWidth * 0.25, Math.max(0.12, height * 0.17));
  steeringWheel.add(new THREE.Mesh(new THREE.TorusGeometry(wheelRadius, 0.022, 9, 32), dark));
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.07, 14), stitch);
  hub.rotation.x = Math.PI / 2;
  steeringWheel.add(hub);
  for (const angle of [0, Math.PI * 2 / 3, Math.PI * 4 / 3]) {
    const spoke = new THREE.Mesh(new RoundedBoxGeometry(0.016, wheelRadius * 0.72, 0.024, 2, 0.006), stitch);
    spoke.position.y = wheelRadius * 0.31;
    spoke.rotation.z = angle;
    steeringWheel.add(spoke);
  }
  cabin.add(steeringWheel);
  cabin.userData.steeringWheel = steeringWheel;

  // Rear-view mirror is tucked just below the actual canopy roof line.
  const mirrorY = Math.max(wheelY + 0.12, height - 0.085);
  const mirrorZ = clamp(envelope.minZ + 0.12, envelope.minZ + 0.04, envelope.maxZ - 0.2);
  roundedPart(cabin, [0.15, 0.045, 0.055], [0, mirrorY, mirrorZ], dark, 0.3);

  cabin.userData.updateTelemetry = (rpm: number, speedKmh: number) => {
    rpmGauge.update(rpm / 8_000);
    speedGauge.update(speedKmh / 260);
  };
  cabin.userData.gaugeNeedles = [rpmGauge.needlePivot, speedGauge.needlePivot];
  cabin.updateMatrixWorld(true);
  cabin.userData.supplementBounds = new THREE.Box3().setFromObject(cabin);
  return cabin;
}
