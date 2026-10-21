import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DEFAULT_VISUAL_PROFILE } from './types';
import type { VehicleClass, VehicleVisualProfile } from './types';
import { loadCachedAsset } from './realismAssets';
import { addFleetTrimKit, getDefaultFleetProfile, getFleetProfile } from './fleetProfiles';
import type { FleetAssetId } from './fleetProfiles';

export type { FleetAssetId } from './fleetProfiles';

const targetLengths: Record<FleetAssetId, number> = {
  sedan: 4.55,
  hatch: 4.05,
  suv: 4.65,
  pickup: 5.15,
  van: 4.75,
  classic: 4.8,
  sport: 4.5,
  hypercar: 4.7,
  'passenger-van': 5.05,
  'pickup-covered': 5.15,
};

const basePrefix = import.meta.env.BASE_URL || '/';
const basePath = basePrefix.endsWith('/') ? basePrefix : `${basePrefix}/`;

export function getFleetAssetId(category: VehicleClass) {
  return getFleetProfile(DEFAULT_VISUAL_PROFILE[category]).assetId;
}

export function getFleetAssetLabel(id: FleetAssetId) {
  const labels: Record<FleetAssetId, string> = {
    sedan: 'Innerscene dört kapılı sedan',
    hatch: 'Innerscene beş kapılı kompakt',
    suv: 'Innerscene crossover SUV',
    pickup: 'Innerscene açık kasalı pickup',
    van: 'Innerscene yüksek tavanlı panelvan',
    classic: 'Innerscene klasik sedan',
    sport: 'Khronos Car Concept',
    hypercar: 'Unity Fan 037 · CC0 konsept',
    'passenger-van': 'Innerscene yan camlı yolcu vanı',
    'pickup-covered': 'Innerscene tonneau kapaklı pickup',
  };
  return labels[id];
}

export function getFleetAssetIdForProfile(profile: VehicleVisualProfile) {
  return getFleetProfile(profile).assetId;
}

export function getFleetProfileLabel(profile: VehicleVisualProfile) {
  return `${getFleetAssetLabel(getFleetAssetIdForProfile(profile))} · ${getFleetProfile(profile).trimLabel}`;
}

export function getFleetAssetModelUrl(id: FleetAssetId) {
  return `${basePath}api/vehicle-assets/${id}/model`;
}

export function getFleetAssetPreviewUrl(id: FleetAssetId) {
  return `${basePath}api/vehicle-assets/${id}/preview`;
}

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
  };
};

export const FLEET_ASSET_IDS: FleetAssetId[] = [
  'sedan', 'hatch', 'suv', 'pickup', 'van', 'classic', 'sport',
  'hypercar', 'passenger-van', 'pickup-covered',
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
const templateQueue: Array<() => void> = [];
let activeLoads = 0;
const maxConcurrentLoads = 2;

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
  const wheelFront = records.filter(({ name }) => /(?:wheel|tyre|tire)[\s_.-]*front|front[\s_.-]*(?:wheel|tyre|tire)/i.test(name));
  const wheelRear = records.filter(({ name }) => /(?:wheel|tyre|tire)[\s_.-]*rear|rear[\s_.-]*(?:wheel|tyre|tire)/i.test(name));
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
  if (/paint|body[_\s.-]*color/.test(materialName) || (id === 'classic' && /^(blue|body blue|car blue)$/.test(materialName))) return 'paint';
  if (/red.?lens|brake.?light|taillight|tail.?lamp/.test(name)) return 'brake';
  if (/clear.?lens|head.?lamp|head.?light|headlightcovers|projector|fog.?lamp/.test(name)) return 'headlight';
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
  const named = ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR']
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
    for (const material of materials) {
      if (preparedMaterials.has(material)) continue;
      preparedMaterials.add(material);
      if (!(material instanceof THREE.MeshStandardMaterial)) continue;
      if (material instanceof THREE.MeshPhysicalMaterial && material.transmission > 0) {
        material.transmission = 0;
        material.thickness = 0;
      }
      if (/glass|window|glazing/i.test(material.name)) {
        material.transparent = true;
        material.opacity = .72;
        material.depthWrite = false;
        material.roughness = Math.max(.1, material.roughness);
        material.metalness = .08;
        material.envMapIntensity = 1.2;
      }
    }
  });
  const records = collectRecords(source);
  const sourceBounds = new THREE.Box3().makeEmpty();
  records.forEach((record) => sourceBounds.union(record.bounds));
  const sourceWheelCenters = collectWheelCenters(source, records);
  const forward = id === 'hypercar'
    ? new THREE.Vector3(0, 0, -1)
    : semanticDirection(records, sourceBounds);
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
    const isLiner = /wheelhouse|inner liner|wheel well/.test(lowerName);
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
  body.forEach((part) => {
    part.geometry.computeBoundingBox();
    if (part.geometry.boundingBox) minimumY = Math.min(minimumY, part.geometry.boundingBox.min.y);
  });
  wheels.forEach((wheel) => {
    [...wheel.spin, ...wheel.fixed].forEach((part) => {
      part.geometry.computeBoundingBox();
      if (part.geometry.boundingBox) minimumY = Math.min(minimumY, part.geometry.boundingBox.min.y + wheel.position.y);
    });
  });
  if (Number.isFinite(minimumY)) {
    const groundCorrection = -minimumY;
    body.forEach((part) => {
      part.geometry.translate(0, groundCorrection, 0);
      part.geometry.computeBoundingBox();
      part.geometry.computeBoundingSphere();
    });
    wheels.forEach((wheel) => { wheel.position.y += groundCorrection; });
  }
  normalizer.remove(source);
  source.traverse((object) => {
    if (object instanceof THREE.Mesh) object.geometry.dispose();
  });
  return {
    id,
    body,
    wheels,
    size: new THREE.Vector3(extent.x * factor, extent.y * factor, extent.z * factor),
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
    material.map = null;
    material.color.set(color);
    const physicalPaint = material as THREE.MeshPhysicalMaterial;
    physicalPaint.clearcoat = 0.78;
    physicalPaint.clearcoatRoughness = 0.16;
    material.roughness = Math.max(0.2, Math.min(0.4, material.roughness));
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
  } = {},
) {
  const templatePromise = templatePromises.get(id);
  if (!templatePromise) throw new Error(`Araç modeli yüklenmedi: ${id}`);
  const instanceTemplate = templatePromise;
  return instanceTemplate.then((template) => {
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
    vehicle.add(body);
    const wheels: THREE.Object3D[] = [];
    const frontHubs: THREE.Object3D[] = [];
    const tireScale = profileData.wheelScale * (1 + Math.max(0, Math.min(3, options.tiresUpgrade ?? 0)) * .012);
    for (const wheel of template.wheels) {
      const steering = new THREE.Group();
      steering.position.copy(wheel.position);
      vehicle.add(steering);
      for (const part of wheel.fixed) {
        addPart(steering, part, cloneMaterial(part.material, part.role, color, owned, paintMaterials, handles));
      }
      const spin = new THREE.Group();
      spin.scale.setScalar(tireScale);
      steering.add(spin);
      for (const part of wheel.spin) {
        addPart(spin, part, cloneMaterial(part.material, part.role, color, owned, paintMaterials, handles));
      }
      wheels.push(spin);
      if (wheel.isFront) frontHubs.push(steering);
    }
    vehicle.userData = {
      wheels,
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
      brakeUpgrade: options.brakeUpgrade ?? 0,
    };
    return vehicle;
  });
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

