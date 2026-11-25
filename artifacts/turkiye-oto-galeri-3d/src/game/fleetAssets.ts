import * as THREE from 'three';
import { groundVehicleOnWheels } from './worldCollisions';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DEFAULT_VISUAL_PROFILE } from './types';
import type { VehicleClass, VehicleCosmetics, VehicleVisualProfile } from './types';
import { loadCachedAsset } from './realismAssets';
import { addFleetTrimKit, getDefaultFleetProfile, getFleetAssetLabelText, getFleetProfile } from './fleetProfiles';
import type { FleetAssetId } from './fleetProfiles';
import { resolveCabinProfile } from './vehicleCabin';
import type { CabinProfile } from './vehicleCabin';
import { isNearUniformRgba } from './paintPixels.js';

export type { FleetAssetId } from './fleetProfiles';

const targetLengths: Record<FleetAssetId, number> = {
  // Real-world metres of the vinish.dev source bodies (mirrors excluded).
  estate: 5.05,
  coupe: 4.33,
  jdm: 4.75,
  'grand-tourer': 4.78,
  'compact-suv': 4.6,
  sedan: 5.0,
  hatch: 4.22,
  suv: 4.9,
  pickup: 5.6,
  van: 5.5,
  classic: 5.05,
  sport: 4.631,
  hypercar: 4.631,
  'passenger-van': 5.6,
  'pickup-covered': 5.65,
};

const basePrefix = import.meta.env.BASE_URL || '/';
const basePath = basePrefix.endsWith('/') ? basePrefix : `${basePrefix}/`;

export function getFleetAssetId(category: VehicleClass) {
  return getFleetProfile(DEFAULT_VISUAL_PROFILE[category]).assetId;
}

export function getFleetAssetLabel(id: FleetAssetId) {
  return getFleetAssetLabelText(id);
}

export function getFleetAssetIdForProfile(profile: VehicleVisualProfile) {
  return getFleetProfile(profile).assetId;
}

export function getFleetProfileLabel(profile: VehicleVisualProfile) {
  return `${getFleetAssetLabel(getFleetAssetIdForProfile(profile))} · ${getFleetProfile(profile).trimLabel}`;
}

export function getFleetAssetModelUrl(id: FleetAssetId) {
  return `${basePath}api/vehicle-assets/${id}/model?v=${FLEET_MODEL_REVISION}`;
}

export function getFleetAssetFarModelUrl(id: FleetAssetId) {
  return `${basePath}api/vehicle-assets/${id}/far?v=${FLEET_MODEL_REVISION}`;
}

export function getFleetAssetPreviewUrl(id: FleetAssetId) {
  return `${basePath}api/vehicle-assets/${id}/preview?v=${FLEET_MODEL_REVISION}`;
}

export const FLEET_MODEL_REVISION = 'vinish-realistic-fleet-v1';

type AssetRole = 'paint' | 'brake' | 'headlight' | 'ordinary';
type GeometryPart = { geometry: THREE.BufferGeometry; material: THREE.Material; role: AssetRole };
type WheelTemplate = {
  position: THREE.Vector3;
  isFront: boolean;
  spin: GeometryPart[];
  fixed: GeometryPart[];
};
type FleetTemplate = {
  id: FleetAssetId;
  body: GeometryPart[];
  wheels: WheelTemplate[];
  size: THREE.Vector3;
  interiorPresent: boolean;
  cabinProfile: CabinProfile;
};

export type FleetInstance = THREE.Group & {
  userData: {
    wheels: THREE.Object3D[];
    frontHubs: THREE.Object3D[];
    sway: THREE.Object3D;
    paintMaterials: Set<THREE.Material>;
    brakeMaterial: THREE.Material | null;
    tail: THREE.Material | undefined;
    lamp: THREE.Material | null;
    fleetAssetId: FleetAssetId;
    fleetOwnedMaterials: Set<THREE.Material>;
    fleetOwnedGeometries: Set<THREE.BufferGeometry>;
    visualProfile: VehicleVisualProfile;
    trimFeatureCount: number;
    isFleetInstance: true;
    cabinProfile: CabinProfile;
  };
};

export const FLEET_ASSET_IDS: FleetAssetId[] = [
  'sedan', 'hatch', 'suv', 'pickup', 'van', 'classic', 'sport',
  'hypercar', 'passenger-van', 'pickup-covered',
  'estate', 'coupe', 'jdm', 'grand-tourer', 'compact-suv',
];

type MeshRecord = {
  mesh: THREE.Mesh;
  name: string;
  materialNames: string[];
  bounds: THREE.Box3;
  center: THREE.Vector3;
};

const templatePromises = new Map<FleetAssetId, Promise<FleetTemplate>>();
const previewPromises = new Map<FleetAssetId, Promise<string>>();
/** Distance LODs; resolves to null when a body has no far model (e.g. the Ferrari). */
const farTemplatePromises = new Map<FleetAssetId, Promise<FleetTemplate | null>>();
const flatBaseColorMapCache = new WeakMap<THREE.Texture, boolean>();
const templateQueue: Array<() => void> = [];
let activeLoads = 0;
const maxConcurrentLoads = 2;

function hasFlatBaseColor(texture: THREE.Texture) {
  const cached = flatBaseColorMapCache.get(texture);
  if (cached !== undefined) return cached;

  const image = texture.image as {
    width?: number;
    height?: number;
    data?: ArrayLike<number>;
  } | null;
  const width = image?.width ?? 0;
  const height = image?.height ?? 0;
  if (!image || width < 1 || height < 1 || width > 1024 || height > 1024) {
    flatBaseColorMapCache.set(texture, false);
    return false;
  }

  let pixels: ArrayLike<number> | null = image.data ?? null;
  if (!pixels) {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) {
        flatBaseColorMapCache.set(texture, false);
        return false;
      }
      context.drawImage(texture.image as CanvasImageSource, 0, 0, width, height);
      pixels = context.getImageData(0, 0, width, height).data;
    } catch {
      flatBaseColorMapCache.set(texture, false);
      return false;
    }
  }

  const flat = pixels !== null && isNearUniformRgba(pixels, width, height, 2);
  flatBaseColorMapCache.set(texture, flat);
  return flat;
}

function enqueueTemplateLoad<T>(task: () => Promise<T>) {
  return new Promise<T>((resolve, reject) => {
    const run = () => {
      activeLoads++;
      void task().then(resolve, reject).finally(() => {
        activeLoads--;
        templateQueue.shift()?.();
      });
    };
    if (activeLoads < maxConcurrentLoads) run();
    else templateQueue.push(run);
  });
}

function parseGlb(data: ArrayBuffer) {
  return new Promise<THREE.Group>((resolve, reject) => {
    new GLTFLoader().parse(data, '', (gltf) => resolve(gltf.scene), reject);
  });
}

function semanticDirection(records: MeshRecord[], bounds: THREE.Box3) {
  const size = bounds.getSize(new THREE.Vector3());
  const axis: 'x' | 'z' = size.x >= size.z ? 'x' : 'z';
  const front = { total: 0, weight: 0 };
  const rear = { total: 0, weight: 0 };
  const frontPattern = /(head.?lamp|head.?light|front.?grille|front.?bumper|front.?plate|fog.?lamp|front.?splitter|front[\s_.-]*(?:wheel|tyre|tire))/i;
  const rearPattern = /(tail.?lamp|tail.?light|rear.?bumper|rear.?plate|exhaust|trunk|boot|rear.?glass|rear[\s_.-]*(?:wheel|tyre|tire))/i;
  for (const record of records) {
    const coordinate = record.center[axis];
    const searchableName = `${record.name} ${record.materialNames.join(' ')}`;
    if (frontPattern.test(searchableName)) {
      const weight = /head.?lamp|head.?light|headlightcovers|grille|fog.?lamp/i.test(searchableName) ? 3 : 1;
      front.total += coordinate * weight;
      front.weight += weight;
    }
    if (rearPattern.test(searchableName)) {
      const weight = /tail.?lamp|exhaust|trunk|boot/i.test(searchableName) ? 3 : 1;
      rear.total += coordinate * weight;
      rear.weight += weight;
    }
  }
  if (front.weight && rear.weight) {
    const delta = front.total / front.weight - rear.total / rear.weight;
    if (Math.abs(delta) > size[axis] * .16) {
      return new THREE.Vector3(axis === 'x' ? Math.sign(delta) : 0, 0, axis === 'z' ? Math.sign(delta) : 0);
    }
  }
  const wheelFront = records.filter(({ name }) => /(?:wheel|tyre|tire)[\s_.-]*(?:front|f[lr]\b)|front[\s_.-]*(?:wheel|tyre|tire)/i.test(name));
  const wheelRear = records.filter(({ name }) => /(?:wheel|tyre|tire)[\s_.-]*(?:rear|r[lr]\b)|rear[\s_.-]*(?:wheel|tyre|tire)/i.test(name));
  if (wheelFront.length && wheelRear.length) {
    const average = (items: MeshRecord[]) => items.reduce((sum, item) => sum.add(item.center), new THREE.Vector3()).divideScalar(items.length);
    const delta = average(wheelFront).sub(average(wheelRear));
    return Math.abs(delta.x) > Math.abs(delta.z)
      ? new THREE.Vector3(Math.sign(delta.x), 0, 0)
      : new THREE.Vector3(0, 0, Math.sign(delta.z));
  }
  // The licensed source set is authored with its nose along -X when names do not provide a cue.
  return new THREE.Vector3(-1, 0, 0);
}

function materialRole(material: THREE.Material, objectName: string, id: FleetAssetId): AssetRole {
  const name = `${material.name} ${objectName}`.toLowerCase();
  const materialName = material.name.toLowerCase().trim();
  const surfaceName = `${materialName} ${objectName}`.toLowerCase();
  const isPaintSurface = /paint|body[_\s.-]*(?:color|paint|work)|car[_\s.-]*body/.test(surfaceName);
  const isNonPaintSurface = /glass|window|glazing|rubber|tire|tyre|wheel|rim|seat|interior|dashboard/.test(surfaceName);
  // Two-tone muscle bodies keep their black roof/stripes; the main panel takes the chosen paint.
  if ((id === 'classic' || id === 'estate') && materialName === 'paint_black') return 'ordinary';
  if ((/paint|body[_\s.-]*color/.test(materialName) || isPaintSurface && !isNonPaintSurface)
    || (id === 'classic' && /^(blue|body blue|car blue)$/.test(materialName))) return 'paint';
  if (/red.?lens|lens.?red|led.?red|brake.?light|taillight|tail.?lamp/.test(name) || /^lamp_red$/.test(materialName)) return 'brake';
  if (/clear.?lens|head.?lamp|head.?light|headlightcovers|projector|fog.?lamp/.test(name) || /^(?:led|lens)$/.test(materialName)) return 'headlight';
  return 'ordinary';
}

function standardGeometry(source: THREE.BufferGeometry, start = 0, count?: number) {
  const expanded = source.index ? source.toNonIndexed() : source.clone();
  const positions = expanded.getAttribute('position');
  const end = Math.min(positions.count, count === undefined ? positions.count : start + count);
  const makeAttribute = (attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined) => {
    if (!attribute) return null;
    const data = attribute.array.slice(start * attribute.itemSize, end * attribute.itemSize);
    return new THREE.BufferAttribute(data, attribute.itemSize, attribute.normalized);
  };
  const geometry = new THREE.BufferGeometry();
  const position = makeAttribute(positions);
  if (!position) {
    expanded.dispose();
    geometry.dispose();
    throw new Error('Modelde araç yüzey geometrisi bulunamadı.');
  }
  geometry.setAttribute('position', position);
  const normal = makeAttribute(expanded.getAttribute('normal'));
  if (normal) geometry.setAttribute('normal', normal);
  const uv = makeAttribute(expanded.getAttribute('uv'));
  geometry.setAttribute('uv', uv ?? new THREE.BufferAttribute(new Float32Array(position.count * 2), 2));
  if (!normal) geometry.computeVertexNormals();
  expanded.dispose();
  return geometry;
}

function meshGroups(mesh: THREE.Mesh) {
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const groups = mesh.geometry.groups.length
    ? mesh.geometry.groups
    : [{ start: 0, count: mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count, materialIndex: 0 }];
  return groups.flatMap((group) => {
    const material = materials[group.materialIndex ?? 0] ?? materials[0];
    if (!material) return [];
    return [{
      material,
      geometry: standardGeometry(mesh.geometry, group.start, group.count),
    }];
  });
}

function combineParts(
  items: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material; role: AssetRole }>,
  wheelCenter?: THREE.Vector3,
) {
  const buckets = new Map<THREE.Material, Map<AssetRole, THREE.BufferGeometry[]>>();
  for (const item of items) {
    const geometry = item.geometry;
    const matrix = item.geometry.userData.sourceWorldMatrix.clone() as THREE.Matrix4;
    if (wheelCenter) matrix.premultiply(new THREE.Matrix4().makeTranslation(-wheelCenter.x, -wheelCenter.y, -wheelCenter.z));
    geometry.applyMatrix4(matrix);
    geometry.computeBoundingSphere();
    const roles = buckets.get(item.material) ?? new Map<AssetRole, THREE.BufferGeometry[]>();
    const geometries = roles.get(item.role) ?? [];
    geometries.push(geometry);
    roles.set(item.role, geometries);
    buckets.set(item.material, roles);
  }
  return Array.from(buckets.entries()).flatMap(([material, roles]) =>
    Array.from(roles.entries()).flatMap(([role, geometries]) => {
      const merged = mergeGeometries(geometries, false);
      geometries.forEach((geometry) => geometry.dispose());
      return merged ? [{ geometry: merged, material, role }] : [];
    }),
  );
}

function collectRecords(root: THREE.Group) {
  root.updateMatrixWorld(true);
  const records: MeshRecord[] = [];
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || !object.visible) return;
    object.updateWorldMatrix(true, false);
    const bounds = new THREE.Box3().setFromObject(object);
    const names: string[] = [];
    let cursor: THREE.Object3D | null = object;
    while (cursor && cursor !== root.parent) {
      if (cursor.name) names.push(cursor.name);
      if (cursor === root) break;
      cursor = cursor.parent;
    }
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    records.push({
      mesh: object,
      name: names.join(' '),
      materialNames: materials.map((material) => material.name),
      bounds,
      center: bounds.getCenter(new THREE.Vector3()),
    });
  });
  return records;
}

function collectWheelCenters(root: THREE.Group, records: MeshRecord[]) {
  const named = ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR', 'wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr',
    'Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR', 'Wheel_Front_L', 'Wheel_Front_R', 'Wheel_Rear_L', 'Wheel_Rear_R']
    .map((name) => root.getObjectByName(name))
    .filter((object): object is THREE.Object3D => !!object);
  const namedCenters = named
    .map((object) => {
      const bounds = new THREE.Box3().setFromObject(object);
      return bounds.isEmpty() ? null : bounds.getCenter(new THREE.Vector3());
    })
    .filter((point): point is THREE.Vector3 => !!point);
  const uniqueNamed: THREE.Vector3[] = [];
  for (const point of namedCenters) {
    if (!uniqueNamed.some((existing) => existing.distanceTo(point) < .12)) uniqueNamed.push(point);
  }
  const materialTires = records
    .filter(({ materialNames }) => materialNames.some((name) => /rubber.*tire|tire.*rubber/i.test(name)))
    .map(({ center }) => center.clone());
  let wheelCenters = uniqueNamed.length === 4
    ? uniqueNamed
    : materialTires.length >= 4
      ? materialTires
      : records
          .filter(({ name }) => /sculpted[\s_.-]?(tyre|tire)|(?:front|rear)[\s_.-]*(?:tyre|tire)|(?:^|[\s_.-])(?:tyre|tire)(?:$|[\s_.-])|tire(?:tread|side)/i.test(name))
          .map(({ center }) => center.clone());
  if (wheelCenters.length > 4) {
    const clusters: Array<{ center: THREE.Vector3; count: number }> = [];
    for (const point of wheelCenters) {
      const cluster = clusters.find((item) => Math.hypot(item.center.x - point.x, item.center.z - point.z) < .42);
      if (cluster) {
        cluster.center.add(point);
        cluster.count++;
        cluster.center.multiplyScalar(1 / cluster.count);
      } else {
        clusters.push({ center: point.clone(), count: 1 });
      }
    }
    wheelCenters = clusters.map((item) => item.center);
  }
  const unique: THREE.Vector3[] = [];
  for (const point of wheelCenters) {
    if (!unique.some((existing) => Math.hypot(existing.x - point.x, existing.z - point.z) < .12)) unique.push(point);
  }
  if (unique.length < 4) return [];
  const size = new THREE.Box3().setFromPoints(unique).getSize(new THREE.Vector3());
  const longAxis: 'x' | 'z' = size.x > size.z ? 'x' : 'z';
  unique.sort((a, b) => a[longAxis] - b[longAxis]);
  return unique.slice(0, 4);
}

function prepareTemplate(id: FleetAssetId, source: THREE.Group): FleetTemplate {
  // Architectural GLBs use full optical transmission on every window/lens.
  // A moving fleet needs reflective tinted glazing, not an extra full-scene
  // refraction pass for its many windows. Keep the authored geometry/textures.
  const preparedMaterials = new Set<THREE.Material>();
  source.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    // Architectural light-blocking shells are not physical car surfaces.
    // Keeping them makes an otherwise correctly fitted cockpit look through a wall.
    if (materials.every((material) => /^(?:light[_ -]?)?blockers?(?:[._ ]\d+)?$/i.test(material.name.trim()))) {
      object.visible = false;
      return;
    }
    for (const material of materials) {
      if (preparedMaterials.has(material)) continue;
      preparedMaterials.add(material);
      if (!(material instanceof THREE.MeshStandardMaterial)) continue;
      if (material instanceof THREE.MeshPhysicalMaterial && material.transmission > 0) {
        material.transmission = 0;
        material.thickness = 0;
      }
      if (/glass|window|glazing/i.test(material.name) && !/tail|projector|head.?lamp|head.?light/i.test(material.name)) {
        material.transparent = true;
        material.opacity = .72;
        material.depthWrite = false;
        // Transmission is disabled for a mobile fleet. Its original near-white
        // base must therefore be tinted too, otherwise every window turns into
        // an opaque-looking white panel instead of automotive glazing.
        material.color.set('#263b45');
        material.roughness = THREE.MathUtils.clamp(material.roughness, .1, .22);
        material.metalness = .16;
        material.envMapIntensity = 1.2;
      }
      if (/rubber|tire|tyre/i.test(material.name)) {
        material.roughness = Math.max(0.78, material.roughness);
        material.metalness = 0;
        if (material instanceof THREE.MeshPhysicalMaterial) material.clearcoat = 0;
      }
      if (/chrome|metal|alloy|rim|wheel[_ -]?metal/i.test(material.name)) {
        material.metalness = Math.max(0.72, material.metalness);
        material.roughness = Math.min(0.38, Math.max(0.2, material.roughness));
      }
    }
  });
  const records = collectRecords(source);
  const sourceBounds = new THREE.Box3().makeEmpty();
  records.forEach((record) => sourceBounds.union(record.bounds));
  const sourceWheelCenters = collectWheelCenters(source, records);
  const forward = semanticDirection(records, sourceBounds);
  const targetForward = new THREE.Vector3(0, 0, -1);
  const normalizer = new THREE.Group();
  normalizer.add(source);
  normalizer.quaternion.setFromUnitVectors(forward, targetForward);
  normalizer.updateMatrixWorld(true);
  const bounds = new THREE.Box3().makeEmpty();
  records.forEach((record) => {
    record.mesh.updateWorldMatrix(true, false);
    bounds.union(new THREE.Box3().setFromObject(record.mesh));
  });
  const extent = bounds.getSize(new THREE.Vector3());
  const factor = targetLengths[id] / Math.max(extent.z, .001);
  const center = bounds.getCenter(new THREE.Vector3());
  normalizer.scale.setScalar(factor);
  normalizer.position.set(-center.x * factor, -bounds.min.y * factor, -center.z * factor);
  normalizer.updateMatrixWorld(true);
  const glazingBounds = new THREE.Box3().makeEmpty();
  records.forEach((record) => {
    record.mesh.updateWorldMatrix(true, false);
    const normalizedBounds = new THREE.Box3().setFromObject(record.mesh);
    const searchable = `${record.name} ${record.materialNames.join(' ')}`.toLowerCase();
    if (/glass|window|glazing/.test(searchable)) glazingBounds.union(normalizedBounds);
  });
  const tires = sourceWheelCenters
    .map((point) => point.applyMatrix4(normalizer.matrixWorld));
  const sortedTires = tires.sort((a, b) => a.z - b.z);
  if (sortedTires.length !== 4) {
    throw new Error(`${id} 3B modelinde dört tekerlek bağlantısı bulunamadı (${sortedTires.length}/4).`);
  }
  const splitZ = sortedTires.length ? (sortedTires[1].z + sortedTires[2].z) * .5 : 0;
  const wheels: WheelTemplate[] = sortedTires.map((position) => ({
    position: position.clone(),
    isFront: position.z < splitZ,
    spin: [],
    fixed: [],
  }));
  const bodyItems: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material; role: AssetRole }> = [];
  const wheelItems = wheels.map(() => ({
    spin: [] as Array<{ geometry: THREE.BufferGeometry; material: THREE.Material; role: AssetRole }>,
    fixed: [] as Array<{ geometry: THREE.BufferGeometry; material: THREE.Material; role: AssetRole }>,
  }));
  for (const record of records) {
    const lowerName = `${record.name} ${record.materialNames.join(' ')}`.toLowerCase();
    const isLiner = /wheelhouse|inner liner|wheel well|spare[\s_.-]*wheel|steering[\s_.-]*wheel/.test(lowerName);
    const isWheelPart = !isLiner && /(tyre|tire|wheel|rim|spoke|lug|valve|rotor|caliper|hub|center.?cap|tread|brake|disc)/.test(lowerName);
    let wheelIndex = -1;
    if (isWheelPart && wheels.length === 4) {
      const normalizedCenter = record.center.clone().applyMatrix4(normalizer.matrixWorld);
      let best = Infinity;
      wheels.forEach((wheel, index) => {
        const dx = normalizedCenter.x - wheel.position.x;
        const dz = normalizedCenter.z - wheel.position.z;
        const dy = normalizedCenter.y - wheel.position.y;
        const distance = Math.hypot(dx, dz) + Math.abs(dy) * .7;
        if (distance < best) {
          best = distance;
          wheelIndex = index;
        }
      });
      if (best > .68) wheelIndex = -1;
    }
    const geometryTransform = record.mesh.matrixWorld.clone();
    const isFixedBrake = /caliper|brake[\s_.-]*(?:pad|caliper)/.test(lowerName);
    for (const part of meshGroups(record.mesh)) {
      part.geometry.userData.sourceWorldMatrix = geometryTransform.clone();
      const entry = { geometry: part.geometry, material: part.material, role: materialRole(part.material, lowerName, id) };
      if (wheelIndex >= 0) {
        wheelItems[wheelIndex][isFixedBrake ? 'fixed' : 'spin'].push(entry);
      } else {
        bodyItems.push(entry);
      }
    }
  }
  const body = combineParts(bodyItems);
  wheels.forEach((wheel, index) => {
    const spin = combineParts(wheelItems[index].spin, wheel.position);
    const fixed = combineParts(wheelItems[index].fixed, wheel.position);
    wheel.spin.push(...spin);
    wheel.fixed.push(...fixed);
  });
  let minimumY = Infinity;
  wheels.forEach((wheel) => {
    [...wheel.spin, ...wheel.fixed].forEach((part) => {
      part.geometry.computeBoundingBox();
      if (part.geometry.boundingBox) minimumY = Math.min(minimumY, part.geometry.boundingBox.min.y + wheel.position.y);
    });
  });
  if (!Number.isFinite(minimumY)) {
    body.forEach((part) => {
      part.geometry.computeBoundingBox();
      if (part.geometry.boundingBox) minimumY = Math.min(minimumY, part.geometry.boundingBox.min.y);
    });
  }
  let groundCorrection = 0;
  if (Number.isFinite(minimumY)) {
    groundCorrection = -minimumY;
    body.forEach((part) => {
      part.geometry.translate(0, groundCorrection, 0);
      part.geometry.computeBoundingBox();
      part.geometry.computeBoundingSphere();
    });
    wheels.forEach((wheel) => { wheel.position.y += groundCorrection; });
  }
  if (!glazingBounds.isEmpty()) glazingBounds.translate(new THREE.Vector3(0, groundCorrection, 0));
  const size = new THREE.Vector3(extent.x * factor, extent.y * factor, extent.z * factor);
  // Authored cabins carry a Steering_Wheel node: seat the driver camera behind it.
  const steeringNode = source.getObjectByName('Steering_Wheel');
  let steeringAnchor: THREE.Vector3 | undefined;
  if (steeringNode) {
    const steeringBounds = new THREE.Box3().setFromObject(steeringNode);
    if (!steeringBounds.isEmpty()) {
      steeringAnchor = steeringBounds.getCenter(new THREE.Vector3());
      steeringAnchor.y += groundCorrection;
    }
  }
  const cabinProfile = resolveCabinProfile(id, size.x, size.y, size.z, glazingBounds, steeringAnchor);
  normalizer.remove(source);
  source.traverse((object) => {
    if (object instanceof THREE.Mesh) object.geometry.dispose();
  });
  return {
    id,
    body,
    wheels,
    size,
    interiorPresent: records.some(({ name, materialNames }) =>
      /seat|dashboard|steering|cockpit|interior|instrument.?panel/i.test(`${name} ${materialNames.join(' ')}`)),
    cabinProfile,
  };
}

function loadTemplateNow(id: FleetAssetId) {
  return enqueueTemplateLoad(async () => {
    const asset = await loadCachedAsset(getFleetAssetModelUrl(id));
    try {
      const data = await (await fetch(asset.url)).arrayBuffer();
      const source = await parseGlb(data);
      return prepareTemplate(id, source);
    } finally {
      asset.release();
    }
  });
}

export function loadFleetTemplate(id: FleetAssetId) {
  const existing = templatePromises.get(id);
  if (existing) return existing;
  const promise = loadTemplateNow(id).catch((error) => {
    if (templatePromises.get(id) === promise) templatePromises.delete(id);
    throw error;
  });
  templatePromises.set(id, promise);
  return promise;
}

const averageTextureColorCache = new WeakMap<THREE.Texture, THREE.Color>();
function averageTextureColor(texture: THREE.Texture | null | undefined) {
  const white = new THREE.Color(1, 1, 1);
  if (!texture?.image) return white;
  const cached = averageTextureColorCache.get(texture);
  if (cached) return cached;
  let result = white;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 4;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (context) {
      context.drawImage(texture.image as CanvasImageSource, 0, 0, 4, 4);
      const pixels = context.getImageData(0, 0, 4, 4).data;
      let r = 0; let g = 0; let b = 0;
      for (let index = 0; index < pixels.length; index += 4) { r += pixels[index]; g += pixels[index + 1]; b += pixels[index + 2]; }
      const count = pixels.length / 4 * 255;
      result = new THREE.Color().setRGB(r / count, g / count, b / count, THREE.SRGBColorSpace);
    }
  } catch {
    result = white;
  }
  averageTextureColorCache.set(texture, result);
  return result;
}

/**
 * At distance a car only needs its silhouette and colours. Collapse the far
 * model's ~60 material meshes into three: paint (recoloured per car), glass,
 * and everything else with its colour baked into vertices. Wheels are static.
 */
function collapseFarTemplate(template: FleetTemplate): FleetTemplate {
  const paint: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const opaque: THREE.BufferGeometry[] = [];
  let paintMaterial: THREE.Material | null = null;
  let glassMaterial: THREE.Material | null = null;
  const sortPart = (part: GeometryPart, offset?: THREE.Vector3) => {
    const geometry = part.geometry.clone();
    if (offset) geometry.translate(offset.x, offset.y, offset.z);
    const material = part.material as THREE.MeshStandardMaterial;
    if (part.role === 'paint') {
      paintMaterial ??= part.material;
      paint.push(geometry);
    } else if (material.transparent || /glass|window|glazing/i.test(material.name)) {
      glassMaterial ??= part.material;
      glass.push(geometry);
    } else {
      const color = (material.color?.clone() ?? new THREE.Color(1, 1, 1)).multiply(averageTextureColor(material.map));
      if (material.emissive && (part.role === 'headlight' || part.role === 'brake')) color.add(material.emissive.clone().multiplyScalar(0.35));
      const count = geometry.getAttribute('position').count;
      const colors = new Float32Array(count * 3);
      for (let index = 0; index < count; index++) colors.set([color.r, color.g, color.b], index * 3);
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      opaque.push(geometry);
    }
  };
  template.body.forEach((part) => sortPart(part));
  template.wheels.forEach((wheel) => [...wheel.fixed, ...wheel.spin].forEach((part) => sortPart(part, wheel.position)));
  const body: GeometryPart[] = [];
  const merge = (geometries: THREE.BufferGeometry[], material: THREE.Material | null, role: AssetRole) => {
    if (!geometries.length || !material) return;
    const merged = mergeGeometries(geometries, false);
    geometries.forEach((geometry) => geometry.dispose());
    if (merged) {
      merged.computeBoundingSphere();
      body.push({ geometry: merged, material, role });
    }
  };
  merge(paint, paintMaterial, 'paint');
  merge(glass, glassMaterial, 'ordinary');
  merge(opaque, new THREE.MeshStandardMaterial({ name: 'far-baked', vertexColors: true, roughness: 0.5, metalness: 0.25 }), 'ordinary');
  template.body.forEach((part) => part.geometry.dispose());
  template.wheels.forEach((wheel) => [...wheel.fixed, ...wheel.spin].forEach((part) => part.geometry.dispose()));
  return { ...template, body, wheels: [] };
}

export function loadFleetFarTemplate(id: FleetAssetId) {
  const existing = farTemplatePromises.get(id);
  if (existing) return existing;
  const promise = enqueueTemplateLoad(async () => {
    const asset = await loadCachedAsset(getFleetAssetFarModelUrl(id));
    try {
      const data = await (await fetch(asset.url)).arrayBuffer();
      return collapseFarTemplate(prepareTemplate(id, await parseGlb(data)));
    } finally {
      asset.release();
    }
  }).catch(() => null);
  farTemplatePromises.set(id, promise);
  return promise;
}

export function loadFleetSourcePreview(id: FleetAssetId) {
  const existing = previewPromises.get(id);
  if (existing) return existing;
  const promise = loadCachedAsset(getFleetAssetPreviewUrl(id)).then((asset) => {
    return asset.url;
  }).catch((error) => {
    if (previewPromises.get(id) === promise) previewPromises.delete(id);
    throw error;
  });
  previewPromises.set(id, promise);
  return promise;
}

function cloneMaterial(
  original: THREE.Material,
  role: AssetRole,
  color: string,
  owned: Set<THREE.Material>,
  paintMaterials: Set<THREE.Material>,
  handles: { brake: THREE.Material | null; tail: THREE.Material | undefined; lamp: THREE.Material | null },
) {
  if (role === 'ordinary') return original;
  let material: THREE.MeshStandardMaterial;
  if (role === 'paint') {
    const physicalPaint = new THREE.MeshPhysicalMaterial();
    if (original instanceof THREE.MeshPhysicalMaterial) {
      physicalPaint.copy(original);
    } else {
      THREE.MeshStandardMaterial.prototype.copy.call(physicalPaint, original);
    }
    material = physicalPaint;
  } else {
    material = original.clone() as THREE.MeshStandardMaterial;
  }
  owned.add(material);
  if (role === 'paint') {
    // Drop only uniform base-color swatches (e.g. the source's red paint chip),
    // so the chosen vehicle color drives the body. Keep every authored PBR
    // detail map, including normal, roughness, metalness and non-flat albedo.
    if (material.map && hasFlatBaseColor(material.map)) material.map = null;
    material.color.set(color);
    const physicalPaint = material as THREE.MeshPhysicalMaterial;
    physicalPaint.clearcoat = 0.88;
    physicalPaint.clearcoatRoughness = 0.1;
    material.roughness = Math.max(0.18, Math.min(0.3, material.roughness));
    material.needsUpdate = true;
    paintMaterials.add(material);
  } else if (role === 'brake') {
    if ('emissive' in material) {
      material.userData.originalEmissiveIntensity = material.emissiveIntensity;
      material.emissive.set('#df241d');
    }
    handles.brake = material;
    handles.tail = material;
  } else if (role === 'headlight') {
    if ('emissive' in material) material.emissive.set('#fff2d0');
    handles.lamp = material;
  }
  return material;
}

function addPart(parent: THREE.Object3D, part: GeometryPart, material: THREE.Material) {
  const mesh = new THREE.Mesh(part.geometry, material);
  mesh.castShadow = !/glass|window|glazing/i.test(material.name)
    && part.role !== 'headlight' && part.role !== 'brake';
  mesh.receiveShadow = true;
  mesh.userData.fleetSharedGeometry = true;
  mesh.userData.fleetSharedMaterial = material === part.material;
  parent.add(mesh);
  return mesh;
}

export function createFleetVehicle(
  id: FleetAssetId,
  color: string,
  options: {
    suspensionUpgrade?: number;
    tiresUpgrade?: number;
    brakeUpgrade?: number;
    visualProfile?: VehicleVisualProfile;
    cosmetics?: VehicleCosmetics;
    /** Add a low-poly copy shown at distance (traffic, parked and market cars). */
    withFarLod?: boolean;
  } = {},
) {
  const templatePromise = templatePromises.get(id);
  if (!templatePromise) throw new Error(`Araç modeli yüklenmedi: ${id}`);
  const instanceTemplate = templatePromise;
  const farPromise = options.withFarLod ? loadFleetFarTemplate(id) : Promise.resolve(null);
  return Promise.all([instanceTemplate, farPromise]).then(([template, farTemplate]) => {
    const requestedProfile = options.visualProfile ?? getDefaultFleetProfile(id);
    const profile = getFleetProfile(requestedProfile).assetId === id
      ? requestedProfile
      : getDefaultFleetProfile(id);
    const profileData = getFleetProfile(profile);
    const vehicle = new THREE.Group() as FleetInstance;
    const body = new THREE.Group();
    const owned = new Set<THREE.Material>();
    const ownedGeometries = new Set<THREE.BufferGeometry>();
    const paintMaterials = new Set<THREE.Material>();
    const handles = { brake: null as THREE.Material | null, tail: undefined as THREE.Material | undefined, lamp: null as THREE.Material | null };
    for (const part of template.body) {
      addPart(body, part, cloneMaterial(part.material, part.role, color, owned, paintMaterials, handles));
    }
    body.position.y = Math.max(0, options.suspensionUpgrade ?? 0) * .035;
    const trimFeatureCount = addFleetTrimKit(body, profile, template.size, owned);
    const cosmetics = options.cosmetics;
    const spoilerStyle = cosmetics?.spoiler ?? 'none';
    if (spoilerStyle !== 'none') {
      const spoilerMaterial = new THREE.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.12 });
      owned.add(spoilerMaterial);
      const spoilerWidth = template.size.x * (spoilerStyle === 'track' ? 0.72 : 0.58);
      const rearZ = template.size.z * 0.4;
      const spoilerGeo = new THREE.BoxGeometry(spoilerWidth, 0.09, 0.24);
      ownedGeometries.add(spoilerGeo);
      const spoiler = new THREE.Mesh(spoilerGeo, spoilerMaterial);
      spoiler.position.set(0, template.size.y * 0.77, rearZ);
      spoiler.castShadow = true;
      body.add(spoiler);
      for (const x of [-spoilerWidth * 0.34, spoilerWidth * 0.34]) {
        const supportGeo = new THREE.BoxGeometry(0.055, 0.24, 0.055);
        ownedGeometries.add(supportGeo);
        const support = new THREE.Mesh(supportGeo, spoilerMaterial);
        support.position.set(x, template.size.y * 0.68, rearZ - 0.025);
        body.add(support);
      }
    }
    const bodyKit = cosmetics?.bodyKit ?? 'none';
    if (bodyKit !== 'none') {
      const kitMaterial = new THREE.MeshStandardMaterial({
        color: bodyKit === 'track' ? '#303638' : color,
        roughness: 0.42,
        metalness: 0.08,
      });
      owned.add(kitMaterial);
      const lipGeo = new THREE.BoxGeometry(template.size.x * 0.77, 0.09, 0.3);
      ownedGeometries.add(lipGeo);
      const lip = new THREE.Mesh(lipGeo, kitMaterial);
      lip.position.set(0, 0.16, -template.size.z * 0.47);
      lip.castShadow = true;
      body.add(lip);
      for (const side of [-1, 1]) {
        const skirtGeo = new THREE.BoxGeometry(0.09, 0.13, template.size.z * 0.55);
        ownedGeometries.add(skirtGeo);
        const skirt = new THREE.Mesh(skirtGeo, kitMaterial);
        skirt.position.set(side * template.size.x * 0.43, 0.2, 0);
        skirt.castShadow = true;
        body.add(skirt);
      }
    }
    vehicle.add(body);
    const wheels: THREE.Object3D[] = [];
    const wheelFixedGroups: THREE.Object3D[] = [];
    const frontHubs: THREE.Object3D[] = [];
    const wheelStyle = cosmetics?.wheelStyle ?? 'alloy';
    const tireScale = profileData.wheelScale
      * (1 + Math.max(0, Math.min(3, options.tiresUpgrade ?? 0)) * .012)
      * (wheelStyle === 'offroad' ? 1.075 : wheelStyle === 'sport' ? 0.99 : 1);
    for (const wheel of template.wheels) {
      const steering = new THREE.Group();
      steering.position.copy(wheel.position);
      vehicle.add(steering);
      const fixedGroup = new THREE.Group();
      steering.add(fixedGroup);
      wheelFixedGroups.push(fixedGroup);
      for (const part of wheel.fixed) {
        addPart(fixedGroup, part, cloneMaterial(part.material, part.role, color, owned, paintMaterials, handles));
      }
      const spin = new THREE.Group();
      spin.scale.setScalar(tireScale);
      steering.add(spin);
      for (const part of wheel.spin) {
        addPart(spin, part, cloneMaterial(part.material, part.role, color, owned, paintMaterials, handles));
      }
      if (wheelStyle !== 'alloy') {
        const rimMaterial = new THREE.MeshStandardMaterial({
          color: wheelStyle === 'sport' ? '#b3b8b6' : '#9a9b91',
          metalness: 0.82,
          roughness: 0.28,
        });
        owned.add(rimMaterial);
        const rimRadius = wheelStyle === 'sport' ? 0.205 : 0.19;
        for (const side of [-1, 1]) {
          const rimGeo = new THREE.TorusGeometry(rimRadius, 0.018, 6, 20);
          ownedGeometries.add(rimGeo);
          const rim = new THREE.Mesh(rimGeo, rimMaterial);
          rim.rotation.y = Math.PI / 2;
          rim.position.x = side * 0.12;
          rim.castShadow = true;
          spin.add(rim);
        }
      }
      wheels.push(spin);
      if (wheel.isFront) frontHubs.push(steering);
    }
    if (!handles.brake) {
      const brakeFallback = new THREE.MeshStandardMaterial({
        color: '#d8b8b0',
        emissive: '#e52c24',
        emissiveIntensity: 0.28,
        roughness: 0.34,
      });
      brakeFallback.userData.originalEmissiveIntensity = brakeFallback.emissiveIntensity;
      owned.add(brakeFallback);
      const lampGeometry = new THREE.BoxGeometry(0.2, 0.12, 0.06);
      ownedGeometries.add(lampGeometry);
      for (const side of [-1, 1]) {
        const lamp = new THREE.Mesh(lampGeometry, brakeFallback);
        lamp.position.set(side * template.size.x * 0.29, Math.max(0.34, template.size.y * 0.38), template.size.z * 0.48);
        body.add(lamp);
      }
      handles.brake = brakeFallback;
      handles.tail = brakeFallback;
    }
    vehicle.userData = {
      wheels,
      wheelRadius: Math.max(0.24, Math.min(0.52, template.size.y * 0.24 * tireScale)),
      frontHubs,
      sway: body,
      paintMaterials,
      brakeMaterial: handles.brake,
      tail: handles.tail,
      lamp: handles.lamp,
      fleetAssetId: id,
      fleetOwnedMaterials: owned,
      fleetOwnedGeometries: ownedGeometries,
      visualProfile: profile,
      trimFeatureCount,
      isFleetInstance: true,
      interiorPresent: template.interiorPresent,
      cabinProfile: template.cabinProfile,
      brakeUpgrade: options.brakeUpgrade ?? 0,
    };
    groundVehicleOnWheels(vehicle, wheels);
    (vehicle.userData as Record<string, unknown>).detailTiers = collectDetailTiers(vehicle, body, [...wheelFixedGroups, ...wheels]);
    if (farTemplate) {
      const far = new THREE.Group();
      far.name = 'fleet-far-lod';
      far.visible = false;
      const farHandles = { brake: null as THREE.Material | null, tail: undefined as THREE.Material | undefined, lamp: null as THREE.Material | null };
      const farBody = new THREE.Group();
      farBody.position.copy(body.position);
      for (const part of farTemplate.body) {
        const mesh = addPart(farBody, part, cloneMaterial(part.material, part.role, color, owned, paintMaterials, farHandles));
        mesh.receiveShadow = false;
      }
      far.add(farBody);
      for (const wheel of farTemplate.wheels) {
        const hub = new THREE.Group();
        hub.position.copy(wheel.position);
        hub.scale.setScalar(tireScale);
        for (const part of [...wheel.fixed, ...wheel.spin]) {
          const mesh = addPart(hub, part, cloneMaterial(part.material, part.role, color, owned, paintMaterials, farHandles));
          mesh.receiveShadow = false;
        }
        far.add(hub);
      }
      vehicle.add(far);
      const near = vehicle.children.filter((child) => child !== far);
      (vehicle.userData as Record<string, unknown>).farLod = { far, near };
    }
    return vehicle;
    return vehicle;
  });
}

/**
 * Detail tiers: the source models split into ~90 meshes per car, so a parked row
 * of cars costs hundreds of draw calls. Small body parts (badges, trims, lamp
 * internals, brake hardware) are hidden by distance; paint, glass, large panels
 * and tyres always stay. Level 0 = full, 1 = hide tiny parts, 2 = hide small parts.
 */
function collectDetailTiers(vehicle: THREE.Group, body: THREE.Object3D, wheelGroups: THREE.Object3D[]) {
  const tiny: THREE.Mesh[] = [];
  const small: THREE.Mesh[] = [];
  const classify = (mesh: THREE.Mesh, allowSmall: boolean) => {
    const material = mesh.material as THREE.MeshStandardMaterial;
    if (/glass|window|glazing/i.test(material.name) || material.transparent) return;
    if (vehicle.userData.paintMaterials?.has(material)) return;
    if (/tyre|tire|rubber/i.test(material.name)) return;
    mesh.geometry.computeBoundingSphere();
    const radius = mesh.geometry.boundingSphere?.radius ?? 9;
    const triangles = mesh.geometry.getAttribute('position').count / 3;
    // Parts are merged per material, so judge by both size and polygon budget:
    // a material used only by bolts, badges or lamp internals is low-poly and compact.
    if (triangles < 320 && radius < 1.1) tiny.push(mesh);
    else if (allowSmall && triangles < 1600 && radius < 0.9) small.push(mesh);
  };
  body.children.forEach((child) => {
    if (child instanceof THREE.Mesh && child.userData.fleetSharedGeometry) classify(child, true);
  });
  wheelGroups.forEach((group) => group.traverse((child) => {
    if (child instanceof THREE.Mesh && child.userData.fleetSharedGeometry) classify(child, false);
  }));
  return { tiny, small };
}

const DETAIL_TIER_DISTANCE = [14, 26, 38];

export function setFleetDetailForDistance(vehicle: THREE.Object3D, distance: number) {
  const tiers = vehicle.userData.detailTiers as { tiny: THREE.Mesh[]; small: THREE.Mesh[] } | undefined;
  if (!tiers) return;
  const current = (vehicle.userData.detailLevel as number | undefined) ?? 0;
  // 2 m hysteresis so a car on the threshold does not flip every update.
  const margin = 2;
  let level = current;
  const farLod = vehicle.userData.farLod as { far: THREE.Object3D; near: THREE.Object3D[] } | undefined;
  const maxLevel = farLod ? 3 : 2;
  while (level < maxLevel && distance > DETAIL_TIER_DISTANCE[level] + margin) level += 1;
  while (level > 0 && distance < DETAIL_TIER_DISTANCE[level - 1] - margin) level -= 1;
  if (level === current) return;
  vehicle.userData.detailLevel = level;
  tiers.tiny.forEach((mesh) => { mesh.visible = level < 1; });
  tiers.small.forEach((mesh) => { mesh.visible = level < 2; });
  if (farLod) {
    farLod.far.visible = level >= 3;
    farLod.near.forEach((object) => { object.visible = level < 3; });
  }
}

export function disposeFleetVehicle(vehicle: THREE.Object3D) {
  const owned = vehicle.userData.fleetOwnedMaterials as Set<THREE.Material> | undefined;
  const geometries = vehicle.userData.fleetOwnedGeometries as Set<THREE.BufferGeometry> | undefined;
  owned?.forEach((material) => material.dispose());
  geometries?.forEach((geometry) => geometry.dispose());
  vehicle.userData.fleetOwnedMaterials = new Set<THREE.Material>();
  vehicle.userData.fleetOwnedGeometries = new Set<THREE.BufferGeometry>();
  vehicle.clear();
}

export function clearFleetLoadError(id: FleetAssetId) {
  templatePromises.delete(id);
  previewPromises.delete(id);
}

export function getLoadedFleetAssetIds() {
  return Array.from(templatePromises.keys());
}

