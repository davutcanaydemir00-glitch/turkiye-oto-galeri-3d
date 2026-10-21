import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { VehicleClass } from './types';

type ShapeSpec = {
  length: number;
  width: number;
  ride: number;
  roof: number;
  cabinStart: number;
  cabinEnd: number;
  cabinWidth: number;
  cabinRoof: number;
  wheelBase: number;
  wheelRadius: number;
  pickup?: boolean;
  van?: boolean;
  classic?: boolean;
  sport?: boolean;
};

const SHAPES: Record<VehicleClass, ShapeSpec> = {
  'Şehir otomobili': { length: 3.75, width: 1.68, ride: 0.39, roof: 1.42, cabinStart: -1.13, cabinEnd: 1.24, cabinWidth: 0.69, cabinRoof: 1.75, wheelBase: 2.35, wheelRadius: 0.34 },
  Sedan: { length: 4.55, width: 1.82, ride: 0.39, roof: 1.42, cabinStart: -1.25, cabinEnd: 1.42, cabinWidth: 0.72, cabinRoof: 1.79, wheelBase: 2.72, wheelRadius: 0.36 },
  Hatchback: { length: 4.05, width: 1.78, ride: 0.39, roof: 1.44, cabinStart: -1.15, cabinEnd: 1.55, cabinWidth: 0.7, cabinRoof: 1.78, wheelBase: 2.52, wheelRadius: 0.35 },
  SUV: { length: 4.65, width: 1.91, ride: 0.46, roof: 1.67, cabinStart: -1.34, cabinEnd: 1.47, cabinWidth: 0.76, cabinRoof: 2.04, wheelBase: 2.78, wheelRadius: 0.405 },
  Pickup: { length: 5.15, width: 1.94, ride: 0.48, roof: 1.65, cabinStart: -1.32, cabinEnd: 0.55, cabinWidth: 0.73, cabinRoof: 2.02, wheelBase: 3.18, wheelRadius: 0.42, pickup: true },
  'Spor otomobil': { length: 4.45, width: 1.98, ride: 0.34, roof: 1.08, cabinStart: -1.26, cabinEnd: 1.18, cabinWidth: 0.69, cabinRoof: 1.49, wheelBase: 2.68, wheelRadius: 0.39, sport: true },
  'Lüks otomobil': { length: 5.0, width: 1.91, ride: 0.4, roof: 1.49, cabinStart: -1.5, cabinEnd: 1.62, cabinWidth: 0.74, cabinRoof: 1.86, wheelBase: 3.02, wheelRadius: 0.37 },
  Klasik: { length: 4.8, width: 1.88, ride: 0.41, roof: 1.46, cabinStart: -1.43, cabinEnd: 1.4, cabinWidth: 0.72, cabinRoof: 1.83, wheelBase: 2.82, wheelRadius: 0.38, classic: true },
  'Hafif ticari': { length: 4.75, width: 1.9, ride: 0.46, roof: 1.85, cabinStart: -1.42, cabinEnd: 1.65, cabinWidth: 0.75, cabinRoof: 2.17, wheelBase: 2.92, wheelRadius: 0.37, van: true },
  Performans: { length: 4.55, width: 2.0, ride: 0.32, roof: 1.03, cabinStart: -1.33, cabinEnd: 1.13, cabinWidth: 0.7, cabinRoof: 1.43, wheelBase: 2.75, wheelRadius: 0.4, sport: true },
};

const shared = new Map<string, THREE.BufferGeometry>();
const sharedGeometrySet = new Set<THREE.BufferGeometry>();
let contactShadowMap: THREE.DataTexture | undefined;

function softContactShadow() {
  if (contactShadowMap) return contactShadowMap;
  const width = 64;
  const height = 128;
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = (x / (width - 1) - .5) * 2;
      const v = (y / (height - 1) - .5) * 2;
      const strength = Math.max(0, 1 - u * u - v * v);
      pixels[(y * width + x) * 4 + 3] = Math.round(255 * strength * strength);
    }
  }
  contactShadowMap = new THREE.DataTexture(pixels, width, height);
  contactShadowMap.magFilter = THREE.LinearFilter;
  contactShadowMap.needsUpdate = true;
  return contactShadowMap;
}
const cached = (key: string, make: () => THREE.BufferGeometry) => {
  let geometry = shared.get(key);
  if (!geometry) {
    geometry = make();
    shared.set(key, geometry);
    sharedGeometrySet.add(geometry);
  }
  return geometry;
};

const addMesh = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, cast = true) => {
  const item = new THREE.Mesh(geometry, material);
  item.castShadow = cast;
  item.receiveShadow = true;
  parent.add(item);
  return item;
};

function interpolate(stations: number[][], z: number, key: number) {
  let index = 0;
  while (index < stations.length - 2 && z > stations[index + 1][0]) index++;
  const a = stations[index];
  const b = stations[index + 1];
  const t = THREE.MathUtils.clamp((z - a[0]) / (b[0] - a[0]), 0, 1);
  const p0 = stations[Math.max(index - 1, 0)][key];
  const p1 = a[key];
  const p2 = b[key];
  const p3 = stations[Math.min(index + 2, stations.length - 1)][key];
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
}

type WheelArchCut = { z: number; radius: number; centerY: number };

function isWheelArchOpening(z: number, x: number, y: number, width: number, cuts: WheelArchCut[]) {
  if (Math.abs(x) < width * .72) return false;
  return cuts.some(({ z: axleZ, radius, centerY }) => {
    const dz = Math.abs(z - axleZ);
    if (dz > radius + .055) return false;
    const archTop = centerY + Math.sqrt(Math.max(0, radius * radius - dz * dz)) + .035;
    return y < archTop && y > centerY - radius - .08;
  });
}

function roundedShell(key: string, stations: number[][], segments = 64, rings = 28, wheelCuts: WheelArchCut[] = []) {
  return cached(key, () => {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const minZ = stations[0][0];
    const maxZ = stations[stations.length - 1][0];
    for (let iz = 0; iz <= segments; iz++) {
      const z = minZ + (maxZ - minZ) * iz / segments;
      const width = Math.max(0.025, interpolate(stations, z, 1));
      const bottom = interpolate(stations, z, 2);
      const top = interpolate(stations, z, 3);
      const center = (top + bottom) * 0.5;
      const radius = Math.max(0.04, (top - bottom) * 0.5);
      for (let ir = 0; ir <= rings; ir++) {
        const angle = ir / rings * Math.PI * 2;
        positions.push(Math.sin(angle) * width, center + Math.cos(angle) * radius, z);
        uvs.push(iz / segments, ir / rings);
        if (iz < segments && ir < rings) {
          const a = iz * (rings + 1) + ir;
          const b = a + rings + 1;
          const sampleZ = z + (maxZ - minZ) / segments * .5;
          const sampleAngle = (ir + .5) / rings * Math.PI * 2;
          const sampleX = Math.sin(sampleAngle) * width;
          const sampleY = center + Math.cos(sampleAngle) * radius;
          if (isWheelArchOpening(sampleZ, sampleX, sampleY, width, wheelCuts)) continue;
          indices.push(a, b, a + 1, b, b + 1, a + 1);
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  });
}

function bodyStations(spec: ShapeSpec, isCabin = false): number[][] {
  const half = spec.length / 2;
  if (isCabin) {
    const { cabinStart: a, cabinEnd: b, cabinWidth: w, cabinRoof: r, roof } = spec;
    return [
      [a - .06, .12, roof - .05, roof + .04],
      [a + .18, w * .78, roof - .12, r - .06],
      [a + .44, w, roof - .1, r],
      [(a + b) / 2, w * 1.01, roof - .1, r],
      [b - .34, w * .96, roof - .1, r - .02],
      [b - .08, w * .7, roof - .05, r - .09],
      [b + .04, .12, roof - .04, roof + .02],
    ];
  }
  const { ride, roof } = spec;
  const w = spec.width * .5;
  const sport = spec.sport;
  return [
    [-half, .12, ride + .1, ride + .19],
    [-half + .16, w * .78, ride + .025, ride + (sport ? .33 : .36)],
    [-half + .42, w * .94, ride, roof - .16],
    [-half + .86, w, ride, roof - .12],
    [-.45, w * 1.015, ride, roof - .14],
    [.15, w, ride, roof - .12],
    [half - .62, w * .98, ride, roof - .15],
    [half - .28, w * .88, ride + .015, ride + .32],
    [half - .08, w * .58, ride + .08, ride + .22],
    [half, .08, ride + .13, ride + .18],
  ];
}

function quadGeometry(points: THREE.Vector3[]) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap((p) => [p.x, p.y, p.z]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.computeVertexNormals();
  return geometry;
}

function makeWheelGeometry() {
  return cached('detailed-wheel-v1', () => {
    const tirePoints = [[.23, -.14], [.31, -.14], [.37, -.105], [.39, -.06], [.39, 0], [.39, .06], [.37, .105], [.31, .14], [.23, .14]].map(([x, y]) => new THREE.Vector2(x, y));
    const tire = new THREE.LatheGeometry(tirePoints, 32);
    tire.rotateZ(Math.PI / 2);
    return tire;
  });
}

function makeRimGeometry() {
  return cached('detailed-rim-v1', () => {
    const pieces: THREE.BufferGeometry[] = [];
    const ring = new THREE.TorusGeometry(.224, .018, 8, 32);
    ring.rotateY(Math.PI / 2);
    pieces.push(ring);
    for (let i = 0; i < 10; i++) {
      const spoke = new THREE.BoxGeometry(.035, .19, .055);
      spoke.translate(0, .105, 0);
      spoke.rotateX(i * Math.PI / 5);
      pieces.push(spoke);
    }
    const barrel = new THREE.CylinderGeometry(.205, .205, .16, 32);
    barrel.rotateZ(Math.PI / 2);
    pieces.push(barrel);
    return mergeGeometries(pieces)!;
  });
}

function staticLayer(parent: THREE.Group, entries: Array<{ geometry: THREE.BufferGeometry; position: THREE.Vector3; rotation?: THREE.Euler; scale?: THREE.Vector3 }>, material: THREE.Material) {
  const transformed = entries.map(({ geometry, position, rotation, scale }) => {
    const copy = geometry.clone();
    const matrix = new THREE.Matrix4().compose(position, new THREE.Quaternion().setFromEuler(rotation ?? new THREE.Euler()), scale ?? new THREE.Vector3(1, 1, 1));
    copy.applyMatrix4(matrix);
    return copy;
  });
  if (!transformed.length) return;
  const merged = mergeGeometries(transformed, false);
  transformed.forEach((item) => item.dispose());
  if (merged) addMesh(parent, merged, material);
}

function boxEntry(geometry: THREE.BufferGeometry, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, ry = 0) {
  return { geometry, position: new THREE.Vector3(x, y, z), rotation: new THREE.Euler(0, ry, 0), scale: new THREE.Vector3(sx, sy, sz) };
}

export function createDetailedVehicle(
  color: string,
  scale = 1,
  tireUpgrade = 0,
  category: VehicleClass = 'Sedan',
  brakeUpgrade = 0,
  engineUpgrade = 0,
  suspensionUpgrade = 0,
  detail = true,
) {
  const spec = SHAPES[category] ?? SHAPES.Sedan;
  const tireBoost = 1 + Math.min(tireUpgrade, 3) * .05;
  const effectiveWheelRadius = spec.wheelRadius * tireBoost;
  const wheelCenterY = effectiveWheelRadius;
  const archCuts: WheelArchCut[] = [-spec.wheelBase / 2, spec.wheelBase / 2].map((z) => ({
    z,
    radius: effectiveWheelRadius + .04,
    centerY: wheelCenterY,
  }));
  const car = new THREE.Group();
  const sway = new THREE.Group();
  car.add(sway);
  const body = new THREE.Group();
  sway.add(body);
  const wheels: THREE.Object3D[] = [];
  const frontHubs: THREE.Object3D[] = [];
  const paint = new THREE.MeshPhysicalMaterial({ color, metalness: .48, roughness: .24, clearcoat: 1, clearcoatRoughness: .065, envMapIntensity: 1.1 });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#17313b', metalness: .32, roughness: .12, clearcoat: .9, transparent: true, opacity: .88, side: THREE.DoubleSide });
  const black = new THREE.MeshStandardMaterial({ color: '#111719', roughness: .58, metalness: .12 });
  const alloy = new THREE.MeshStandardMaterial({ color: '#bdc5c3', roughness: .22, metalness: .9 });
  const rubber = new THREE.MeshStandardMaterial({ color: '#141719', roughness: .82 });
  const discMat = new THREE.MeshStandardMaterial({ color: '#707879', roughness: .48, metalness: .82 });
  const lampMat = new THREE.MeshPhysicalMaterial({ color: '#e5f4ff', emissive: '#b8e8ff', emissiveIntensity: .65, roughness: .1, metalness: .15, clearcoat: 1 });
  const redMat = new THREE.MeshPhysicalMaterial({ color: '#9e201c', emissive: '#e3241c', emissiveIntensity: .65, roughness: .18, clearcoat: 1 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#d5d8d3', roughness: .24, metalness: .92 });
  const brakeMat = new THREE.MeshStandardMaterial({ color: brakeUpgrade > 1 ? '#c87843' : '#8c382f', roughness: .36, metalness: .35 });

  addMesh(body, roundedShell(`body-${category}-v5-t${tireUpgrade}`, bodyStations(spec), 72, 36, archCuts), paint);
  addMesh(body, roundedShell(`cabin-${category}-v4`, bodyStations(spec, true), 48, 24), paint);
  const { cabinStart: cs, cabinEnd: ce, cabinWidth: cw, roof } = spec;
  const windowMat = glass;
  // Curved side glazing, divided into front and rear panes by a slim B-pillar.
  const windowGeometry = cached(`windows-${category}-v3`, () => {
    const parts: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      for (const [a, b] of [[cs + .43, (cs + ce) / 2 - .035], [(cs + ce) / 2 + .035, ce - .38]]) {
        const z0 = a as number; const z1 = b as number;
        const x = side * (cw * .91);
        const baseY = roof - .03;
        const topY = spec.cabinRoof - .08;
        const geom = quadGeometry([
          new THREE.Vector3(x * .88, baseY, z0),
          new THREE.Vector3(x * .88, baseY, z1),
          new THREE.Vector3(x * .76, topY, z1 - .12),
          new THREE.Vector3(x * .76, topY, z0 + .12),
        ]);
        parts.push(geom);
      }
    }
    return mergeGeometries(parts)!;
  });
  addMesh(body, windowGeometry, windowMat, false);
  const windshield = cached(`windscreen-${category}-v2`, () => quadGeometry([
    new THREE.Vector3(-cw * .85, roof + .06, cs + .26),
    new THREE.Vector3(cw * .85, roof + .06, cs + .26),
    new THREE.Vector3(cw * .78, spec.cabinRoof - .07, cs + .73),
    new THREE.Vector3(-cw * .78, spec.cabinRoof - .07, cs + .73),
  ]));
  const rearGlass = cached(`rear-glass-${category}-v2`, () => quadGeometry([
    new THREE.Vector3(-cw * .78, spec.cabinRoof - .08, ce - .72),
    new THREE.Vector3(cw * .78, spec.cabinRoof - .08, ce - .72),
    new THREE.Vector3(cw * .85, roof + .05, ce - .22),
    new THREE.Vector3(-cw * .85, roof + .05, ce - .22),
  ]));
  addMesh(body, windshield, windowMat, false);
  addMesh(body, rearGlass, windowMat, false);

  const box = (w: number, h: number, d: number) => cached(`detail-box-${w}-${h}-${d}`, () => new THREE.BoxGeometry(w, h, d));
  const details: Array<{ geometry: THREE.BufferGeometry; position: THREE.Vector3; rotation?: THREE.Euler; scale?: THREE.Vector3 }> = [];
  const blackDetails: typeof details = [];
  const lampDetails: typeof details = [];
  const rearLightDetails: typeof details = [];
  const chromeDetails: typeof details = [];
  const lensGeo = cached('led-lens-v2', () => new THREE.SphereGeometry(1, 20, 12));
  // Integrated front/rear fascia, slim projector housings and clear lens surfaces.
  blackDetails.push(boxEntry(box(spec.width * .67, .13, .07), 0, spec.ride + .16, -spec.length / 2 + .16));
  blackDetails.push(boxEntry(box(spec.width * .8, .1, .08), 0, spec.ride + .09, spec.length / 2 - .15));
  for (const side of [-1, 1]) {
    lampDetails.push(boxEntry(lensGeo, side * spec.width * .31, spec.ride + .29, -spec.length / 2 + .32, .28, .07, .085, side * -.12));
    rearLightDetails.push(boxEntry(lensGeo, side * spec.width * .34, spec.ride + .3, spec.length / 2 - .22, .24, .075, .09, side * .1));
    chromeDetails.push(boxEntry(box(.18, .045, .04), side * spec.width * .43, spec.ride + .13, -spec.length / 2 + .2));
    // Mirror pods, flush door handles, window beltline and understated panel seams.
    details.push(boxEntry(lensGeo, side * (cw + .12), spec.cabinRoof - .27, cs + .12, .12, .075, .16));
    details.push(boxEntry(box(.11, .026, .035), side * (spec.width * .49), roof - .12, -.18));
    details.push(boxEntry(box(.012, .013, 1.04), side * (spec.width * .495), roof - .21, .16));
    details.push(boxEntry(box(.012, .012, .72), side * (spec.width * .497), roof - .22, .94));
  }
  blackDetails.push(boxEntry(box(.22, .12, .08), 0, spec.ride + .18, -spec.length / 2 + .14));
  chromeDetails.push(boxEntry(box(.36, .028, .035), 0, spec.ride + .19, -spec.length / 2 + .11));
  staticLayer(body, blackDetails, black);
  staticLayer(body, details, black);
  staticLayer(body, lampDetails, lampMat);
  staticLayer(body, rearLightDetails, redMat);
  staticLayer(body, chromeDetails, chrome);

  // Continuous dark arch liners and raised painted shoulders visually frame each wheel.
  const wheelGeos = makeWheelGeometry();
  const discGeo = cached('detailed-disc-v1', () => {
    const disc = new THREE.CylinderGeometry(.255, .255, .035, 32);
    disc.rotateZ(Math.PI / 2);
    return disc;
  });
  const archEntries: typeof details = [];
  const linerEntries: typeof details = [];
  const archRadius = effectiveWheelRadius + .065;
  const archGeo = cached(`arch-lip-${category}-${tireUpgrade}`, () => {
    const g = new THREE.TorusGeometry(archRadius, .022, 10, 40, Math.PI);
    g.rotateY(Math.PI / 2);
    return g;
  });
  const linerGeo = cached(`arch-liner-${category}-${tireUpgrade}`, () => {
    const g = new THREE.TorusGeometry(effectiveWheelRadius + .012, .032, 8, 32, Math.PI);
    g.rotateY(Math.PI / 2);
    return g;
  });
  for (const axleZ of [-spec.wheelBase / 2, spec.wheelBase / 2]) {
    for (const side of [-1, 1]) {
      const hub = new THREE.Group();
      hub.position.set(side * spec.width * .48, wheelCenterY, axleZ);
      const spin = new THREE.Group();
      spin.scale.setScalar(spec.wheelRadius / .39 * tireBoost);
      hub.add(spin);
      addMesh(spin, wheelGeos, rubber);
      addMesh(spin, discGeo, discMat);
      addMesh(spin, makeRimGeometry(), alloy);
      const caliper = addMesh(hub, box(.09, .19, .1), brakeMat, false);
      const caliperScale = spec.wheelRadius / .39 * tireBoost;
      caliper.scale.setScalar(caliperScale);
      caliper.position.set(side * .13 * caliperScale, .12 * caliperScale, .08 * caliperScale);
      sway.add(hub);
      wheels.push(spin);
      if (axleZ < 0) frontHubs.push(hub);
      archEntries.push({ geometry: archGeo, position: new THREE.Vector3(side * spec.width * .5, wheelCenterY, axleZ) });
      linerEntries.push({ geometry: linerGeo, position: new THREE.Vector3(side * spec.width * .47, wheelCenterY, axleZ) });
    }
  }
  staticLayer(body, archEntries, paint);
  staticLayer(body, linerEntries, black);

  if (spec.pickup) {
    const bedFloor = addMesh(body, box(spec.width * .66, .035, 1.48), black, false);
    bedFloor.position.set(0, spec.ride + .49, 1.35);
    const rails: typeof details = [];
    for (const side of [-1, 1]) rails.push(boxEntry(box(.055, .25, 1.55), side * spec.width * .36, spec.ride + .55, 1.35));
    staticLayer(body, rails, paint);
    const tailgate = addMesh(body, box(spec.width * .72, .32, .06), paint);
    tailgate.position.set(0, spec.ride + .42, spec.length * .48);
  }
  if (spec.van) {
    const rails: typeof details = [];
    for (const side of [-1, 1]) rails.push(boxEntry(box(.04, .035, 1.45), side * cw * .78, spec.cabinRoof + .015, .05));
    staticLayer(body, rails, chrome);
  }
  if (category === 'SUV') {
    const rails: typeof details = [];
    for (const side of [-1, 1]) rails.push(boxEntry(box(.045, .035, 1.42), side * cw * .78, spec.cabinRoof + .015, .03));
    staticLayer(body, rails, black);
    const cladding: typeof details = [];
    for (const side of [-1, 1]) cladding.push(boxEntry(box(.035, .17, 2.85), side * spec.width * .5, spec.ride + .08, 0));
    staticLayer(body, cladding, black);
  }
  if (spec.sport) {
    const splitter = addMesh(body, box(spec.width * .83, .045, .38), black, false);
    splitter.position.set(0, spec.ride + .075, -spec.length * .46);
    const diffuser = addMesh(body, box(spec.width * .72, .11, .24), black, false);
    diffuser.position.set(0, spec.ride + .025, spec.length * .45);
    const wing = addMesh(body, box(spec.width * .72, .045, .19), paint);
    wing.position.set(0, spec.roof + .17, spec.length * .4);
    for (const side of [-1, 1]) {
      const support = addMesh(body, box(.035, .19, .045), black, false);
      support.position.set(side * spec.width * .27, spec.roof + .08, spec.length * .4);
      const exhaust = addMesh(body, cached('exhaust-tip', () => {
        const g = new THREE.CylinderGeometry(.055, .07, .12, 16);
        g.rotateX(Math.PI / 2);
        return g;
      }), chrome, false);
      exhaust.position.set(side * .29, spec.ride + .11, spec.length * .49);
    }
  }
  if (spec.classic) {
    const bumpers: typeof details = [];
    for (const z of [-spec.length * .47, spec.length * .47]) {
      bumpers.push(boxEntry(box(spec.width * .88, .07, .08), 0, spec.ride + .07, z));
      for (const side of [-1, 1]) bumpers.push(boxEntry(box(.055, .12, .05), side * spec.width * .3, spec.ride + .07, z));
    }
    staticLayer(body, bumpers, chrome);
  }
  if (engineUpgrade > 0 && !spec.sport) {
    const tip = addMesh(body, cached('upgrade-exhaust', () => {
      const g = new THREE.CylinderGeometry(.045, .055, .13, 12);
      g.rotateX(Math.PI / 2);
      return g;
    }), chrome, false);
    tip.position.set(-.42, spec.ride + .06, spec.length * .49);
    if (engineUpgrade > 1) {
      const second = addMesh(body, tip.geometry, chrome, false);
      second.position.set(.42, spec.ride + .06, spec.length * .49);
    }
  }

  // Cabin hint: dashboard, seats and steering rim are visible through the tinted glazing.
  const cabinDark = new THREE.MeshStandardMaterial({ color: '#171c1d', roughness: .72 });
  const interior: typeof details = [];
  interior.push(boxEntry(box(cw * 1.25, .11, .48), 0, roof + .07, cs + .35));
  for (const z of [cs + .92, cs + 1.42]) {
    for (const side of [-1, 1]) {
      interior.push(boxEntry(box(.34, .42, .29), side * .33, roof - .03, z));
      interior.push(boxEntry(box(.3, .11, .08), side * .33, roof + .21, z - .13));
    }
  }
  staticLayer(body, interior, cabinDark);
  if (detail) {
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.7, spec.length + .8),
      new THREE.MeshBasicMaterial({ map: softContactShadow(), transparent: true, opacity: .32, depthWrite: false }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = .045;
    shadow.renderOrder = 1;
    car.add(shadow);
  }
  const classScale = category === 'SUV' ? [1.03, 1.04, 1.02] : category === 'Pickup' ? [1.02, 1.04, 1.1] : spec.sport ? [1.04, 1, 1.03] : [1, 1, 1];
  car.scale.set(scale * classScale[0], scale * classScale[1], scale * classScale[2]);
  body.position.y = suspensionUpgrade * .035;
  car.userData = {
    wheels,
    frontHubs,
    sway,
    tail: redMat,
    lamp: lampMat,
    brakeMaterial: redMat,
    paintMaterials: new Set([paint]),
  };
  return car;
}

export function disposeVehicleMaterials(vehicle: THREE.Object3D) {
  const seen = new Set<THREE.Material>();
  vehicle.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      materials.forEach((material) => seen.add(material));
      if (!sharedGeometrySet.has(node.geometry)) node.geometry.dispose();
    }
  });
  seen.forEach((material) => material.dispose());
}

export function isSharedVehicleGeometry(geometry: THREE.BufferGeometry) {
  return sharedGeometrySet.has(geometry);
}
