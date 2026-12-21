import * as THREE from 'three';
import type { WorldParking, WorldParkingPose } from './worldTrading';
import { CITY_SIDEWALK_GAPS } from './cityLayout';

/**
 * The player's main dealership: a walk-in / drive-in showroom with eight
 * display bays, a sales computer and a striped car park beside it. All
 * coordinates are Three.js world metres in the city block west of x = 0 and
 * north of z = 0 (the road axes sit on multiples of 60).
 */
export const SHOWROOM = {
  minX: -36,
  maxX: -12,
  minZ: -36,
  maxZ: -16,
  height: 6.2,
  doorMinX: -27.5,
  doorMaxX: -20.5,
} as const;

/** Front row near the glass, back row near the desk; every car faces the street. */
const INDOOR_SHOWROOM_SLOTS: readonly WorldParkingPose[] = [
  { x: -33, z: -21, yaw: Math.PI },
  { x: -29, z: -21, yaw: Math.PI },
  { x: -19, z: -21, yaw: Math.PI },
  { x: -15, z: -21, yaw: Math.PI },
  { x: -33, z: -31, yaw: Math.PI },
  { x: -29, z: -31, yaw: Math.PI },
  { x: -19, z: -31, yaw: Math.PI },
  { x: -15, z: -31, yaw: Math.PI },
];

/** Overflow car park on the west side of the showroom. */
export const PARKING_BAYS: readonly WorldParkingPose[] = Array.from({ length: 12 }, (_, index) => ({
  x: -46,
  z: -13.5 - index * 3,
  yaw: Math.PI / 2,
}));

/**
 * Open-air showroom (açık vitrin): the block across the street, beside the
 * fuel station. One central aisle runs north from the street; cars are
 * displayed head-in on both sides. Keep the order stable: saved poses match by position.
 */
export const ANNEX_LOT = { minX: -50.4, maxX: -31.2, minZ: 9.6, maxZ: 50.4, aisleX: -41 } as const;
const ANNEX_BAY_ZS = Array.from({ length: 12 }, (_, index) => 14 + index * 3);
const ANNEX_LOT_BAYS: WorldParkingPose[] = ANNEX_BAY_ZS.flatMap((z) => [
  { x: -47.6, z, yaw: Math.PI / 2 },
  { x: -34.4, z, yaw: -Math.PI / 2 },
]);

/**
 * Front vitrin on the forecourt between the glass facade and the pavement,
 * two cars either side of the entrance lane, facing the street.
 */
const FRONT_SHOWROOM_SLOTS: readonly WorldParkingPose[] = [-33.5, -30, -18, -14.5].map((x) => ({ x, z: -12.7, yaw: Math.PI }));

export const INDOOR_SHOWROOM_COUNT = INDOOR_SHOWROOM_SLOTS.length;
export const FRONT_SHOWROOM_COUNT = FRONT_SHOWROOM_SLOTS.length;
/** Indoor showroom, then the forecourt, then the open-air showroom across the street. */
export const SHOWROOM_SLOTS: readonly WorldParkingPose[] = [...INDOOR_SHOWROOM_SLOTS, ...FRONT_SHOWROOM_SLOTS, ...ANNEX_LOT_BAYS];

export function showroomAreaOf(index: number): 'indoor' | 'front' | 'open' {
  if (index < INDOOR_SHOWROOM_COUNT) return 'indoor';
  if (index < INDOOR_SHOWROOM_COUNT + FRONT_SHOWROOM_COUNT) return 'front';
  return 'open';
}
export const ANNEX_LOT_CENTER = { x: (ANNEX_LOT.minX + ANNEX_LOT.maxX) / 2, z: (ANNEX_LOT.minZ + ANNEX_LOT.maxZ) / 2 } as const;

export const DEALER_COMPUTER = new THREE.Vector3(-24, 0, -33.6);
export const DEALER_COMPUTER_REACH = 2.4;
/** Map pin / protected-plot centre covering showroom, forecourt and car park. */
export const DEALERSHIP_CENTER = { x: -30, z: -30 } as const;

const POSE_MATCH_RADIUS = 1.6;

export function poseMatches(pose: WorldParkingPose | undefined, target: WorldParkingPose) {
  return !!pose && Math.hypot(pose.x - target.x, pose.z - target.z) < POSE_MATCH_RADIUS;
}

export type DealershipPlace =
  | { kind: 'showroom'; index: number }
  | { kind: 'parking'; index: number }
  | { kind: 'elsewhere' };

export function dealershipPlaceOf(pose: WorldParkingPose | undefined): DealershipPlace {
  const showroom = SHOWROOM_SLOTS.findIndex((slot) => poseMatches(pose, slot));
  if (showroom >= 0) return { kind: 'showroom', index: showroom };
  const parking = PARKING_BAYS.findIndex((bay) => poseMatches(pose, bay));
  if (parking >= 0) return { kind: 'parking', index: parking };
  return { kind: 'elsewhere' };
}

/**
 * First free display bay (or, when `area` is 'parking' or the showroom is full,
 * the first free car-park bay). `ignoreId` lets a car move without blocking itself.
 */
export function freeDealershipPose(
  parking: WorldParking,
  area: 'showroom' | 'parking' | 'any' = 'any',
  ignoreId?: string,
): WorldParkingPose | undefined {
  const taken = Object.entries(parking)
    .filter(([id]) => id !== ignoreId)
    .map(([, pose]) => pose);
  const free = (poses: readonly WorldParkingPose[]) =>
    poses.find((candidate) => !taken.some((pose) => poseMatches(pose, candidate)));
  if (area === 'showroom') return free(SHOWROOM_SLOTS);
  if (area === 'parking') return free(PARKING_BAYS);
  return free(SHOWROOM_SLOTS) ?? free(PARKING_BAYS);
}

/**
 * Stable default positions for owned cars that have never been parked:
 * fill the showroom first, then the car park, without double-booking a bay.
 */
export function assignDefaultDealershipPoses(ids: readonly string[], parking: WorldParking) {
  const working: WorldParking = { ...parking };
  const assigned: WorldParking = {};
  ids.forEach((id, index) => {
    if (working[id]) return;
    const pose = freeDealershipPose(working) ?? { x: -40, z: -14 - index * 3, yaw: Math.PI / 2 };
    working[id] = pose;
    assigned[id] = pose;
  });
  return assigned;
}

function canvasTexture(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (context) draw(context);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function box(
  parent: THREE.Object3D,
  size: [number, number, number],
  material: THREE.Material,
  position: [number, number, number],
  castShadow = true,
) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.position.set(...position);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export type DealershipScene = {
  group: THREE.Group;
  /** Called when the player is near the desk so the screen can glow. */
  setComputerActive: (active: boolean) => void;
};

export function createDealership(scene: THREE.Scene, obstacles: THREE.Box3[], night: boolean): DealershipScene {
  const group = new THREE.Group();
  group.name = 'drivex-dealership';
  const { minX, maxX, minZ, maxZ, height, doorMinX, doorMaxX } = SHOWROOM;
  const width = maxX - minX;
  const depth = maxZ - minZ;
  const centerX = (minX + maxX) / 2;
  const centerZ = (minZ + maxZ) / 2;

  // Polished showroom tiles.
  const tileTexture = canvasTexture(256, 256, (g) => {
    g.fillStyle = '#d9d7d1';
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(90,92,96,0.35)';
    g.lineWidth = 3;
    g.strokeRect(0, 0, 256, 256);
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.fillRect(8, 8, 120, 240);
  });
  tileTexture.wrapS = tileTexture.wrapT = THREE.RepeatWrapping;
  tileTexture.repeat.set(width / 2, depth / 2);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    new THREE.MeshStandardMaterial({ map: tileTexture, roughness: 0.22, metalness: 0.08 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(centerX, -0.035, centerZ);
  floor.receiveShadow = true;
  group.add(floor);

  // Display bays: darker podium rectangles under each car.
  const bayMaterial = new THREE.MeshStandardMaterial({ color: '#2b2f33', roughness: 0.35, metalness: 0.2 });
  const bayEdge = new THREE.MeshStandardMaterial({ color: '#c0392b', roughness: 0.5 });
  [...INDOOR_SHOWROOM_SLOTS, ...FRONT_SHOWROOM_SLOTS].forEach((slot) => {
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 5.4), bayMaterial);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(slot.x, -0.03, slot.z);
    pad.receiveShadow = true;
    group.add(pad);
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 0.12), bayEdge);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(slot.x, -0.028, slot.z + 2.7);
    group.add(strip);
  });

  // Walls are double-sided so the interior reads correctly from inside.
  const wallMaterial = new THREE.MeshStandardMaterial({ color: '#ebe8e1', roughness: 0.78, side: THREE.DoubleSide });
  const accentMaterial = new THREE.MeshStandardMaterial({ color: '#1f2326', roughness: 0.45, metalness: 0.4 });
  const wall = 0.3;
  box(group, [width + wall, height, wall], wallMaterial, [centerX, height / 2, minZ]);
  box(group, [wall, height, depth], wallMaterial, [minX, height / 2, centerZ]);
  box(group, [wall, height, depth], wallMaterial, [maxX, height / 2, centerZ]);
  // Dark accent band and brand wall behind the desk.
  box(group, [width - 0.4, 0.5, 0.05], accentMaterial, [centerX, 0.25, minZ + 0.18], false);
  const brandTexture = canvasTexture(1024, 256, (g) => {
    g.fillStyle = '#1b1f22';
    g.fillRect(0, 0, 1024, 256);
    g.fillStyle = '#c0392b';
    g.fillRect(0, 214, 1024, 14);
    g.fillStyle = '#f4efe4';
    g.font = '800 132px "Barlow Condensed", "Arial Narrow", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('TURBORA GALERİ', 512, 112);
  });
  const brand = new THREE.Mesh(new THREE.PlaneGeometry(8, 2), new THREE.MeshStandardMaterial({ map: brandTexture, roughness: 0.5 }));
  brand.position.set(DEALER_COMPUTER.x, 3.3, minZ + 0.17);
  group.add(brand);

  // Glazed street front with a drive-through entrance.
  const glass = new THREE.MeshStandardMaterial({
    color: '#38525c', roughness: 0.06, metalness: 0.6, transparent: true, opacity: 0.32, depthWrite: false,
  });
  const frame = new THREE.MeshStandardMaterial({ color: '#2b3033', roughness: 0.4, metalness: 0.6 });
  const glassHeight = 5;
  for (const [from, to] of [[minX, doorMinX], [doorMaxX, maxX]] as const) {
    const pane = new THREE.Mesh(new THREE.BoxGeometry(to - from, glassHeight, 0.06), glass);
    pane.position.set((from + to) / 2, glassHeight / 2, maxZ);
    group.add(pane);
    for (let x = from; x <= to + 0.01; x += (to - from) / 4) {
      box(group, [0.12, glassHeight, 0.18], frame, [x, glassHeight / 2, maxZ], false);
    }
  }
  box(group, [width + wall, height - glassHeight, 0.4], frame, [centerX, glassHeight + (height - glassHeight) / 2, maxZ]);
  // Roof: the sun still lights the floor (no shadow), which keeps the showroom bright on phones.
  const roof = box(group, [width + 0.6, 0.3, depth + 0.6], new THREE.MeshStandardMaterial({ color: '#d4d1c9', roughness: 0.8, side: THREE.DoubleSide }), [centerX, height + 0.15, centerZ], false);
  roof.receiveShadow = false;
  const lightPanel = new THREE.MeshStandardMaterial({ color: '#fffaf0', emissive: '#fff4dc', emissiveIntensity: night ? 1.6 : 0.9 });
  for (const x of [-30, -24, -18]) {
    for (const z of [-21, -26, -31]) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), lightPanel);
      panel.rotation.x = Math.PI / 2;
      panel.position.set(x, height - 0.02, z);
      group.add(panel);
    }
  }

  // Facade sign over the entrance.
  const signTexture = canvasTexture(1024, 160, (g) => {
    g.fillStyle = '#b9412c';
    g.fillRect(0, 0, 1024, 160);
    g.fillStyle = '#f5ecd8';
    g.font = '700 96px "Barlow Condensed", "Arial Narrow", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('TURBORA OTO GALERİ', 512, 84);
  });
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 1.1),
    new THREE.MeshStandardMaterial({ map: signTexture, roughness: 0.6, emissive: night ? '#ff8a5c' : '#000000', emissiveIntensity: night ? 0.3 : 0 }),
  );
  sign.position.set(centerX, glassHeight + 0.6, maxZ + 0.22);
  group.add(sign);

  // Sales desk with the trading computer.
  const wood = new THREE.MeshStandardMaterial({ color: '#6b4a33', roughness: 0.55 });
  box(group, [2.6, 0.95, 0.9], wood, [DEALER_COMPUTER.x, 0.475, DEALER_COMPUTER.z - 0.9]);
  box(group, [2.7, 0.05, 1.0], accentMaterial, [DEALER_COMPUTER.x, 0.97, DEALER_COMPUTER.z - 0.9], false);
  box(group, [0.08, 0.35, 0.08], accentMaterial, [DEALER_COMPUTER.x, 1.15, DEALER_COMPUTER.z - 1.05], false);
  box(group, [1.0, 0.6, 0.05], accentMaterial, [DEALER_COMPUTER.x, 1.6, DEALER_COMPUTER.z - 1.07], false);
  const screenTexture = canvasTexture(512, 300, (g) => {
    g.fillStyle = '#f4f6f8';
    g.fillRect(0, 0, 512, 300);
    g.fillStyle = '#b9412c';
    g.fillRect(0, 0, 512, 54);
    g.fillStyle = '#ffffff';
    g.font = '700 34px Arial, sans-serif';
    g.fillText('turbora ilan', 18, 38);
    for (let row = 0; row < 3; row++) {
      for (let column = 0; column < 3; column++) {
        g.fillStyle = ['#9fb3c8', '#c8b49f', '#a7c4a0'][(row + column) % 3];
        g.fillRect(18 + column * 164, 70 + row * 76, 148, 46);
        g.fillStyle = '#3b4148';
        g.fillRect(18 + column * 164, 120 + row * 76, 100, 10);
      }
    }
  });
  const screenMaterial = new THREE.MeshStandardMaterial({ map: screenTexture, emissive: '#ffffff', emissiveMap: screenTexture, emissiveIntensity: 0.55, roughness: 0.3 });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 0.54), screenMaterial);
  screen.position.set(DEALER_COMPUTER.x, 1.6, DEALER_COMPUTER.z - 1.04);
  group.add(screen);
  box(group, [0.6, 0.03, 0.2], accentMaterial, [DEALER_COMPUTER.x, 1.0, DEALER_COMPUTER.z - 0.65], false);

  // Forecourt paving and the striped car park.
  const forecourt = new THREE.Mesh(
    new THREE.PlaneGeometry(width + 2, maxZ - -9.4),
    new THREE.MeshStandardMaterial({ color: '#8c8b86', roughness: 0.9 }),
  );
  forecourt.rotation.x = -Math.PI / 2;
  forecourt.position.set(centerX, -0.04, (maxZ + -9.4) / 2);
  forecourt.receiveShadow = true;
  group.add(forecourt);
  // No kerb in front of the gallery: the paving runs to the street edge.
  for (const gap of CITY_SIDEWALK_GAPS) {
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(gap.maxX - gap.minX, gap.maxZ - gap.minZ + 0.25), forecourt.material);
    apron.rotation.x = -Math.PI / 2;
    apron.position.set((gap.minX + gap.maxX) / 2, gap.groundY, (gap.minZ + gap.maxZ) / 2 - 0.12);
    apron.receiveShadow = true;
    group.add(apron);
  }
  const lot = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 41),
    new THREE.MeshStandardMaterial({ color: '#4a4c4f', roughness: 0.92 }),
  );
  lot.rotation.x = -Math.PI / 2;
  lot.position.set(-43.6, -0.042, -30);
  lot.receiveShadow = true;
  group.add(lot);
  const paint = new THREE.MeshBasicMaterial({ color: '#e9e6dc' });
  PARKING_BAYS.forEach((bay, index) => {
    for (const offset of index === 0 ? [-1.5, 1.5] : [-1.5]) {
      const line = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 0.12), paint);
      line.rotation.x = -Math.PI / 2;
      line.position.set(bay.x, -0.03, bay.z + offset);
      group.add(line);
    }
  });
  const lotSignTexture = canvasTexture(256, 256, (g) => {
    g.fillStyle = '#1d5fa8';
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#ffffff';
    g.font = '900 200px Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('P', 128, 140);
  });
  box(group, [0.12, 3, 0.12], frame, [-49.8, 1.5, -10.6]);
  const lotSign = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshStandardMaterial({ map: lotSignTexture, side: THREE.DoubleSide }));
  lotSign.position.set(-49.8, 3.3, -10.6);
  group.add(lotSign);

  // Annex car park across the street, beside the fuel station.
  const annexWidth = ANNEX_LOT.maxX - ANNEX_LOT.minX;
  const annexDepth = ANNEX_LOT.maxZ - ANNEX_LOT.minZ;
  const annexX = ANNEX_LOT_CENTER.x;
  const annexZ = ANNEX_LOT_CENTER.z;
  const annex = new THREE.Mesh(
    new THREE.PlaneGeometry(annexWidth, annexDepth),
    new THREE.MeshStandardMaterial({ color: '#4a4c4f', roughness: 0.92 }),
  );
  annex.rotation.x = -Math.PI / 2;
  annex.position.set(annexX, -0.042, annexZ);
  annex.receiveShadow = true;
  group.add(annex);
  // Display pads like the indoor showroom, with a red edge facing the aisle.
  ANNEX_LOT_BAYS.forEach((bay) => {
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 2.7), bayMaterial);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(bay.x, -0.03, bay.z);
    pad.receiveShadow = true;
    group.add(pad);
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 2.7), bayEdge);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(bay.x + Math.sign(ANNEX_LOT.aisleX - bay.x) * 2.7, -0.028, bay.z);
    group.add(strip);
  });
  // Pennant strings along both long sides, as on a forecourt car lot.
  const pennantColors = ['#c0392b', '#f4efe4', '#1d5fa8'].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, side: THREE.DoubleSide }));
  const wire = new THREE.MeshBasicMaterial({ color: '#2b3033' });
  for (const x of [ANNEX_LOT.minX + 0.2, ANNEX_LOT.maxX - 0.2]) {
    for (const z of [ANNEX_LOT.minZ + 1.2, (ANNEX_LOT.minZ + ANNEX_LOT.maxZ) / 2, ANNEX_LOT.maxZ - 0.4]) {
      box(group, [0.1, 4.2, 0.1], frame, [x, 2.1, z], false);
    }
    const wireLength = ANNEX_LOT.maxZ - 0.4 - (ANNEX_LOT.minZ + 1.2);
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, wireLength), wire);
    line.position.set(x, 4.05, ANNEX_LOT.minZ + 1.2 + wireLength / 2);
    group.add(line);
    for (let z = ANNEX_LOT.minZ + 2, i = 0; z < ANNEX_LOT.maxZ - 0.8; z += 1.1, i++) {
      const flag = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.5, 3), pennantColors[i % 3]);
      flag.rotation.x = Math.PI;
      flag.scale.z = 0.12;
      flag.rotation.y = Math.PI / 2;
      flag.position.set(x, 3.78, z);
      group.add(flag);
    }
  }
  // Dashed aisle centre line and a red gallery stripe at the entrance.
  for (let z = ANNEX_LOT.minZ + 2; z < ANNEX_LOT.maxZ - 1; z += 3) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 1.4), paint);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(ANNEX_LOT.aisleX, -0.03, z);
    group.add(dash);
  }
  const entryStripe = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 0.5), bayEdge);
  entryStripe.rotation.x = -Math.PI / 2;
  entryStripe.position.set(ANNEX_LOT.aisleX, -0.028, ANNEX_LOT.minZ + 0.6);
  group.add(entryStripe);
  // Low kerb on the three closed sides; the street side stays open.
  const kerb = new THREE.MeshStandardMaterial({ color: '#b9b5ab', roughness: 0.85 });
  box(group, [annexWidth + 0.3, 0.3, 0.3], kerb, [annexX, 0.1, ANNEX_LOT.maxZ], false);
  box(group, [0.3, 0.3, annexDepth], kerb, [ANNEX_LOT.minX, 0.1, annexZ], false);
  box(group, [0.3, 0.3, annexDepth], kerb, [ANNEX_LOT.maxX, 0.1, annexZ], false);
  // Gallery-branded P sign at the entrance.
  const annexSignTexture = canvasTexture(512, 256, (g) => {
    g.fillStyle = '#1b1f22';
    g.fillRect(0, 0, 512, 256);
    g.fillStyle = '#1d5fa8';
    g.fillRect(16, 16, 160, 224);
    g.fillStyle = '#ffffff';
    g.font = '900 170px Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('P', 96, 136);
    g.fillStyle = '#f4efe4';
    g.font = '800 64px "Barlow Condensed", "Arial Narrow", sans-serif';
    g.textAlign = 'left';
    g.fillText('AÇIK', 200, 92);
    g.fillText('VİTRİN', 200, 164);
    g.fillStyle = '#c0392b';
    g.fillRect(200, 206, 280, 12);
  });
  const annexSignX = ANNEX_LOT.aisleX - 4.6;
  box(group, [0.14, 3.4, 0.14], frame, [annexSignX, 1.9, ANNEX_LOT.minZ + 0.6]);
  const annexSign = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.2, 0.1), new THREE.MeshStandardMaterial({ map: annexSignTexture, roughness: 0.6 }));
  annexSign.position.set(annexSignX, 3.9, ANNEX_LOT.minZ + 0.6);
  group.add(annexSign);

  // Street pylon.
  box(group, [0.5, 8, 0.5], frame, [-10.6, 4, -13.2]);
  const pylonSign = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.6, 0.3), new THREE.MeshStandardMaterial({ map: signTexture, roughness: 0.6 }));
  pylonSign.position.set(-10.6, 7.6, -13.2);
  group.add(pylonSign);

  scene.add(group);
  group.updateMatrixWorld(true);

  const collider = (x0: number, z0: number, x1: number, z1: number, top = height + 0.4) =>
    obstacles.push(new THREE.Box3(new THREE.Vector3(x0, 0, z0), new THREE.Vector3(x1, top, z1)));
  collider(minX - 0.2, minZ - 0.25, maxX + 0.2, minZ + 0.25);
  collider(minX - 0.25, minZ, minX + 0.25, maxZ + 0.2);
  collider(maxX - 0.25, minZ, maxX + 0.25, maxZ + 0.2);
  collider(minX, maxZ - 0.2, doorMinX, maxZ + 0.2);
  collider(doorMaxX, maxZ - 0.2, maxX, maxZ + 0.2);
  collider(DEALER_COMPUTER.x - 1.35, DEALER_COMPUTER.z - 1.4, DEALER_COMPUTER.x + 1.35, DEALER_COMPUTER.z - 0.4, 1.8);
  collider(-10.9, -13.5, -10.3, -12.9, 8.4);
  collider(-49.9, -10.7, -49.7, -10.5, 3.4);
  collider(annexSignX - 0.1, ANNEX_LOT.minZ + 0.5, annexSignX + 0.1, ANNEX_LOT.minZ + 0.7, 4.6);

  return {
    group,
    setComputerActive: (active) => {
      screenMaterial.emissiveIntensity = active ? 1.1 : 0.55;
    },
  };
}
