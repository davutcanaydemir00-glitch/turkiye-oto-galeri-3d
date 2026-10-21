import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bodyStations, bodySurfaceY, cabinRoofY, cabinSidePoint, cabinStations, createVehicleShell, gridSurface, interpolate, SHAPES, type WheelArchCut } from './vehicleShell';
import type { VehicleClass } from './types';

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
  const glass = new THREE.MeshPhysicalMaterial({ color: '#10242c', metalness: .32, roughness: .1, clearcoat: .95, transparent: true, opacity: .96, side: THREE.DoubleSide });
  const black = new THREE.MeshStandardMaterial({ color: '#111719', roughness: .58, metalness: .12 });
  const alloy = new THREE.MeshStandardMaterial({ color: '#bdc5c3', roughness: .22, metalness: .9 });
  const rubber = new THREE.MeshStandardMaterial({ color: '#141719', roughness: .82 });
  const discMat = new THREE.MeshStandardMaterial({ color: '#707879', roughness: .48, metalness: .82 });
  const lampMat = new THREE.MeshPhysicalMaterial({ color: '#e5f4ff', emissive: '#b8e8ff', emissiveIntensity: .65, roughness: .1, metalness: .15, clearcoat: 1 });
  const redMat = new THREE.MeshPhysicalMaterial({ color: '#9e201c', emissive: '#e3241c', emissiveIntensity: .65, roughness: .18, clearcoat: 1 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#d5d8d3', roughness: .24, metalness: .92 });
  const brakeMat = new THREE.MeshStandardMaterial({ color: brakeUpgrade > 1 ? '#c87843' : '#8c382f', roughness: .36, metalness: .35 });

  const mainStations = bodyStations(spec);
  const cabStations = cabinStations(spec);
  addMesh(body, cached(`body-${category}-v6-t${tireUpgrade}`, () => createVehicleShell(mainStations, 84, 48, archCuts)), paint);
  addMesh(body, cached(`cabin-${category}-v5`, () => createVehicleShell(cabStations, 64, 48, [], true)), paint);
  const { cabinStart: cs, cabinEnd: ce, cabinWidth: cw } = spec;
  const windowMat = glass;
  // Each glass patch evaluates the same cabin loft profile as the painted shell.
  const windowGeometry = cached(`windows-${category}-v3`, () => {
    const parts: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      for (const [paneStart, paneEnd] of [[0, .46], [.54, 1]]) {
        parts.push(gridSurface(12, 20, (u, v) => {
          const frontZ = THREE.MathUtils.lerp(cs + .015, cs - .42, v);
          const rearZ = THREE.MathUtils.lerp(ce - .015, ce + .42, v);
          const paneU = THREE.MathUtils.lerp(paneStart, paneEnd, u);
          return cabinSidePoint(cabStations, THREE.MathUtils.lerp(frontZ, rearZ, paneU), v, side);
        }));
      }
    }
    return mergeGeometries(parts)!;
  });
  addMesh(body, windowGeometry, windowMat, false);
  const windshield = cached(`windscreen-${category}-v3`, () => gridSurface(18, 24, (u, v) => {
    const z = THREE.MathUtils.lerp(cs - .44, cs, v);
    const width = interpolate(cabStations, z, 1);
    const top = interpolate(cabStations, z, 3);
    const x = width * THREE.MathUtils.lerp(-.77, .77, u);
    return new THREE.Vector3(x, cabinRoofY(width, top, x) + .008, z);
  }));
  const rearGlass = cached(`rear-glass-${category}-v3`, () => gridSurface(18, 24, (u, v) => {
    const z = THREE.MathUtils.lerp(ce, ce + .44, v);
    const width = interpolate(cabStations, z, 1);
    const top = interpolate(cabStations, z, 3);
    const x = width * THREE.MathUtils.lerp(-.77, .77, u);
    return new THREE.Vector3(x, cabinRoofY(width, top, x) + .008, z);
  }));
  addMesh(body, windshield, windowMat, false);
  addMesh(body, rearGlass, windowMat, false);

  const box = (w: number, h: number, d: number) => cached(`detail-box-${w}-${h}-${d}`, () => new THREE.BoxGeometry(w, h, d));
  const details: Array<{ geometry: THREE.BufferGeometry; position: THREE.Vector3; rotation?: THREE.Euler; scale?: THREE.Vector3 }> = [];
  const blackDetails: typeof details = [];
  const lampDetails: typeof details = [];
  const rearLightDetails: typeof details = [];
  const chromeDetails: typeof details = [];
  const lensGeo = cached('led-lens-v2', () => new THREE.SphereGeometry(1, 20, 12));
  const frontLampZ = -spec.length / 2 - .025;
  const frontLampX = spec.width * .24;
  const frontCapTop = interpolate(mainStations, -spec.length / 2, 5);
  const frontLampY = spec.ride + (frontCapTop - spec.ride) * .58;
  const rearLampZ = spec.length / 2 + .012;
  // Integrated front/rear fascia, slim projector housings and clear lens surfaces.
  blackDetails.push(boxEntry(box(spec.width * .67, .13, .07), 0, spec.ride + .17, -spec.length / 2 - .018));
  blackDetails.push(boxEntry(box(spec.width * .8, .1, .08), 0, spec.ride + .1, spec.length / 2 + .012));
  for (const side of [-1, 1]) {
    const rearLampX = side * spec.width * .22;
    const rearCapTop = interpolate(mainStations, spec.length / 2, 5);
    const rearLampY = spec.ride + (rearCapTop - spec.ride) * .58;
    lampDetails.push(boxEntry(lensGeo, side * frontLampX, frontLampY, frontLampZ, .18, .06, .055, side * -.12));
    rearLightDetails.push(boxEntry(lensGeo, rearLampX, rearLampY, rearLampZ, .16, .065, .055, side * .1));
    chromeDetails.push(boxEntry(box(.18, .045, .04), side * spec.width * .43, spec.ride + .16, -spec.length / 2 - .024));
    // A short painted mirror arm joins the pod to the A-pillar instead of floating beside it.
    details.push(boxEntry(box(.19, .035, .045), side * (cw * .91), spec.cabinBase + .26, cs - .055));
    details.push(boxEntry(lensGeo, side * (cw + .105), spec.cabinBase + .29, cs - .065, .115, .07, .14));
    // Flush handles and subtle door seams follow the broad side panels.
    const handleX = side * spec.width * .47;
    const handleZ = -.12;
    const seamX = side * spec.width * .485;
    details.push(boxEntry(box(.11, .027, .035), handleX + side * .006, bodySurfaceY(mainStations, handleZ, handleX) + .016, handleZ));
    details.push(boxEntry(box(.012, .013, 1.04), seamX + side * .008, bodySurfaceY(mainStations, .12, seamX) + .01, .12));
    details.push(boxEntry(box(.012, .012, .72), seamX + side * .008, bodySurfaceY(mainStations, .98, seamX) + .01, .98));
  }
  blackDetails.push(boxEntry(box(.22, .12, .08), 0, spec.ride + .19, -spec.length / 2 - .028));
  chromeDetails.push(boxEntry(box(.36, .028, .035), 0, spec.ride + .2, -spec.length / 2 - .032));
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
  interior.push(boxEntry(box(cw * 1.25, .11, .48), 0, spec.cabinBase + .08, cs + .35));
  for (const z of [cs + .92, cs + 1.42]) {
    for (const side of [-1, 1]) {
      interior.push(boxEntry(box(.34, .42, .29), side * .33, spec.cabinBase + .24, z));
      interior.push(boxEntry(box(.3, .11, .08), side * .33, spec.cabinBase + .48, z - .13));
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
    shadow.userData.contactShadow = true;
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

export function getVehicleVisualBounds(vehicle: THREE.Object3D) {
  vehicle.updateMatrixWorld(true);
  const bounds = new THREE.Box3();
  vehicle.traverse((node) => {
    if (node instanceof THREE.Mesh && !node.userData.contactShadow) {
      bounds.expandByObject(node, true);
    }
  });
  return bounds;
}
