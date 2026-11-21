import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createCityArchitectureLod } from './cityArchitectureLod';
import { createCityTreeLod } from './cityTreeLod';
import { sidewalkSites, CITY_SIDEWALK_Y } from './cityLayout';
import { isProtectedCityPlot } from './istanbulDistrict';
import { visibleMeshBounds } from './worldCollisions';
import {
  getOwnedGameAssetUrl,
  loadCachedAsset,
  OWNED_GAME_ASSET_REVISION,
} from './realismAssets';

export type CityAssetId = 'city-garage' | 'city-villa' | 'city-retail' | 'city-tower' | 'city-olive';
export type CityAssetQuality = 'low' | 'medium' | 'high';

type CityPlacement = {
  id: Exclude<CityAssetId, 'city-olive'>;
  x: number;
  z: number;
  rotation: number;
  scale: number;
};

type CityBatch = {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
};

type CityTemplate = {
  batches: CityBatch[];
  bounds: THREE.Box3;
  instances: THREE.InstancedMesh[];
};

type TreePoint = { x: number; z: number; rotation: number; scale: number };

// URL query revisions invalidate both browser HTTP and CacheStorage copies.
export const GAME_ASSET_REVISION = OWNED_GAME_ASSET_REVISION;

export function getGameAssetUrl(id: CityAssetId) {
  return getOwnedGameAssetUrl(id);
}

const placements: CityPlacement[] = [
  // Keep suburban typologies beyond the opening boulevard; the first view is a
  // compact mixed-use district rather than a repeated row of detached houses.
  { id: 'city-garage', x: -210, z: 30, rotation: Math.PI / 2, scale: 0.9 },
  { id: 'city-garage', x: 330, z: 90, rotation: -Math.PI / 2, scale: 0.9 },
  { id: 'city-garage', x: 330, z: -210, rotation: Math.PI, scale: 0.9 },
  { id: 'city-garage', x: -330, z: 210, rotation: 0, scale: 0.9 },
  { id: 'city-villa', x: -270, z: 210, rotation: Math.PI / 2, scale: 0.9 },
  { id: 'city-villa', x: 270, z: 270, rotation: -Math.PI / 2, scale: 0.9 },
  { id: 'city-villa', x: -270, z: -210, rotation: 0, scale: 0.9 },
  { id: 'city-villa', x: 270, z: -270, rotation: Math.PI, scale: 0.9 },
  { id: 'city-retail', x: 150, z: 30, rotation: 0, scale: 0.72 },
  { id: 'city-retail', x: -210, z: 90, rotation: 0, scale: 0.62 },
  { id: 'city-tower', x: 150, z: -150, rotation: 0, scale: 0.82 },
  { id: 'city-tower', x: -90, z: -210, rotation: Math.PI / 2, scale: 0.78 },
  { id: 'city-tower', x: 100, z: -90, rotation: Math.PI / 2, scale: 0.74 },
  { id: 'city-tower', x: -390, z: -90, rotation: 0, scale: 0.85 },
  { id: 'city-tower', x: 390, z: -330, rotation: Math.PI / 2, scale: 0.82 },
];
export const CITY_AUTHORED_BUILDING_SITES = placements.map(({ id, x, z }) => ({
  id,
  x,
  z,
  clearance: id === 'city-tower' ? 34 : id === 'city-villa' ? 25 : 22,
}));

export const CITY_TREE_POINTS = sidewalkSites('tree').filter((point) =>
  point.x < 488 &&
  !isProtectedCityPlot(point.x, point.z, 6, 6) &&
  !CITY_AUTHORED_BUILDING_SITES.some((site) =>
    Math.abs(point.x - site.x) < site.clearance + 4 && Math.abs(point.z - site.z) < site.clearance + 4,
  ),
);
const MODEL_LOAD_RADIUS: Record<CityAssetQuality, number> = { low: 55, medium: 78, high: 165 };
const MODEL_UNLOAD_RADIUS: Record<CityAssetQuality, number> = { low: 72, medium: 98, high: 195 };
const DISTANT_ARCHITECTURE_LOAD_RADIUS: Record<CityAssetQuality, Record<'city-retail' | 'city-tower', number>> = {
  low: { 'city-retail': 145, 'city-tower': 250 },
  medium: { 'city-retail': 165, 'city-tower': 285 },
  high: { 'city-retail': 190, 'city-tower': 330 },
};
const DISTANT_ARCHITECTURE_UNLOAD_RADIUS: Record<CityAssetQuality, Record<'city-retail' | 'city-tower', number>> = {
  low: { 'city-retail': 172, 'city-tower': 280 },
  medium: { 'city-retail': 195, 'city-tower': 320 },
  high: { 'city-retail': 220, 'city-tower': 365 },
};
const TREE_BUDGET: Record<CityAssetQuality, number> = { low: 3, medium: 6, high: 12 };
const TREE_RADIUS: Record<CityAssetQuality, number> = { low: 48, medium: 90, high: 165 };
const FURNITURE_NAME = /(?:^|[\s_.-])(?:furniture|bed|sofa|couch|chair|table|wardrobe|cabinet|kitchen|toilet|sink|desk|bookshelf)(?:$|[\s_.-])/i;
const LIGHTING_HELPER = /^(?:collider|collision|occlusion|light[_ -]?blocker|helper|proxy)(?:[._ -]?\d+)?$/i;

function parseGlb(data: ArrayBuffer) {
  return new Promise<THREE.Group>((resolve, reject) => {
    new GLTFLoader().parse(data, '', (gltf) => resolve(gltf.scene), reject);
  });
}

function sliceGeometry(source: THREE.BufferGeometry, start: number, count: number) {
  const sliced = new THREE.BufferGeometry();
  const end = start + count;
  Object.entries(source.attributes).forEach(([name, attribute]) => {
    const array = attribute.array.slice(start * attribute.itemSize, end * attribute.itemSize);
    sliced.setAttribute(name, new THREE.BufferAttribute(array, attribute.itemSize, attribute.normalized));
  });
  return sliced;
}

function mergeByMaterial(root: THREE.Group) {
  const partsByMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const sourceGeometry = new Set<THREE.BufferGeometry>();
  root.traverseVisible((object) => {
    if (!(object instanceof THREE.Mesh) || !object.visible) return;
    object.updateWorldMatrix(true, false);
    const nonIndexed = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry.clone();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    const groups: Array<{ start: number; count: number; materialIndex: number }> = nonIndexed.groups.length
      ? nonIndexed.groups
      : [{ start: 0, count: nonIndexed.getAttribute('position').count, materialIndex: 0 }];
    groups.forEach((group) => {
      const material = materials[group.materialIndex ?? 0] ?? materials[0];
      if (!material) return;
      const geometry = sliceGeometry(nonIndexed, group.start, group.count);
      geometry.applyMatrix4(object.matrixWorld);
      const bucket = partsByMaterial.get(material) ?? [];
      bucket.push(geometry);
      partsByMaterial.set(material, bucket);
    });
    nonIndexed.dispose();
    sourceGeometry.add(object.geometry);
  });

  const batches: CityBatch[] = [];
  partsByMaterial.forEach((parts, material) => {
    const geometry = parts.length === 1 ? parts[0] : mergeGeometries(parts, false);
    if (!geometry) throw new Error(`Şehir modeli ${material.name} yüzeyleri birleştirilemedi.`);
    if (parts.length > 1) parts.forEach((part) => part.dispose());
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    batches.push({ geometry, material });
  });
  sourceGeometry.forEach((geometry) => geometry.dispose());
  return batches;
}

function normalizeRoot(root: THREE.Group, targetHeight?: number): CityTemplate {
  root.updateMatrixWorld(true);
  const bounds = visibleMeshBounds(root);
  if (bounds.isEmpty()) throw new Error('Şehir GLB dosyasında görünür model bulunamadı.');
  const size = bounds.getSize(new THREE.Vector3());
  const factor = targetHeight ? Math.min(targetHeight / Math.max(size.y, 0.001), 5.2 / Math.max(size.x, size.z, .001)) : 1;
  root.scale.multiplyScalar(factor);
  root.position.set(
    root.position.x - (bounds.min.x + bounds.max.x) * 0.5 * factor,
    root.position.y - bounds.min.y * factor,
    root.position.z - (bounds.min.z + bounds.max.z) * 0.5 * factor,
  );
  root.updateMatrixWorld(true);
  const normalizedBounds = visibleMeshBounds(root);
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.castShadow = true;
    object.receiveShadow = true;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    materials.forEach((material) => {
      if (!(material instanceof THREE.MeshStandardMaterial)) return;
      if (material instanceof THREE.MeshPhysicalMaterial && material.transmission > 0) {
        // Keep real glass visible without mobile-wide transmission passes.
        material.transmission = 0;
        material.thickness = 0;
      }
      if (/glass|window|glazing/i.test(material.name)) {
        material.transparent = true;
        material.opacity = Math.min(material.opacity, 0.78);
        material.depthWrite = false;
        material.roughness = Math.max(0.14, material.roughness);
        material.envMapIntensity = Math.max(1, material.envMapIntensity);
      }
    });
  });
  const batches = mergeByMaterial(root);
  return { batches, bounds: normalizedBounds, instances: [] };
}

async function loadCityTemplate(id: CityAssetId, signal: AbortSignal, targetHeight?: number) {
  const asset = await loadCachedAsset(getGameAssetUrl(id), signal);
  try {
    const response = await fetch(asset.url, { signal });
    if (!response.ok) throw new Error(`Şehir varlığı alınamadı: ${id} (${response.status})`);
    const root = await parseGlb(await response.arrayBuffer());
    root.name = id;
    root.traverse((object) => {
      const names: string[] = [];
      let cursor: THREE.Object3D | null = object;
      while (cursor) {
        if (cursor.name) names.push(cursor.name);
        if (cursor === root) break;
        cursor = cursor.parent;
      }
      if (names.some((name) => LIGHTING_HELPER.test(name.trim())) || FURNITURE_NAME.test(names.join(' '))) {
        object.visible = false;
      }
    });
    return normalizeRoot(root, targetHeight);
  } finally {
    asset.release();
  }
}

function disposeTemplate(template: CityTemplate) {
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  template.batches.forEach(({ geometry, material }) => {
    geometry.dispose();
    materials.add(material);
  });
  materials.forEach((material) => {
    Object.values(material).forEach((value) => {
      if (value instanceof THREE.Texture) textures.add(value);
    });
    material.dispose();
  });
  textures.forEach((texture) => texture.dispose());
}

function instantiateBatches(
  scene: THREE.Scene,
  template: CityTemplate,
  capacity: number,
  quality: CityAssetQuality,
  prefix: string,
) {
  const instances = template.batches.map(({ geometry, material }, index) => {
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.name = `${prefix}:${index}`;
    mesh.castShadow = quality === 'high';
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  });
  template.instances = instances;
  return instances;
}

function makeTransform(x: number, z: number, rotation: number, scale: number, y = -.05) {
  const position = new THREE.Vector3(x, y, z);
  const orientation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotation);
  return new THREE.Matrix4().compose(position, orientation, new THREE.Vector3(scale, scale, scale));
}

function createTreeInstances(
  scene: THREE.Scene,
  template: CityTemplate,
  quality: CityAssetQuality,
  onSelection: (selected: ReadonlySet<TreePoint>) => void,
  points: readonly TreePoint[] = CITY_TREE_POINTS,
) {
  const instances = instantiateBatches(scene, template, TREE_BUDGET[quality], quality, 'city-olive-instanced');
  let lastFocus = new THREE.Vector3(Infinity, Infinity, Infinity);
  const focus = (position: THREE.Vector3) => {
    if (lastFocus.distanceToSquared(position) < 24 * 24) return;
    lastFocus.copy(position);
    const selected = points
      .map((point) => ({ point, distance: Math.hypot(point.x - position.x, point.z - position.z) }))
      .filter(({ distance }) => distance <= TREE_RADIUS[quality])
      .sort((a, b) => a.distance - b.distance)
      .slice(0, TREE_BUDGET[quality]);
    instances.forEach((mesh) => {
      selected.forEach(({ point }, index) => {
        mesh.setMatrixAt(index, makeTransform(point.x, point.z, point.rotation, point.scale, CITY_SIDEWALK_Y));
      });
      mesh.count = selected.length;
      mesh.instanceMatrix.needsUpdate = true;
    });
    onSelection(new Set(selected.map(({ point }) => point)));
  };
  focus(new THREE.Vector3());
  return focus;
}

export function createCityAssetController(
  scene: THREE.Scene,
  obstacles: THREE.Box3[],
  quality: CityAssetQuality,
  onFailure: (id: CityAssetId, error: unknown) => void,
  onLoadingChange?: (loading: boolean) => void,
  loadTemplate = loadCityTemplate,
) {
  const templates = new Map<CityAssetId, CityTemplate>();
  const pending = new Map<CityAssetId, Promise<CityTemplate>>();
  const failed = new Set<CityAssetId>();
  const active = new Map<CityPlacement, THREE.Box3>();
  const architectureLod = createCityArchitectureLod(scene, placements, quality, obstacles);
  // Test the *canopy*, not only the trunk, against the final building footprints.
  // The street grid alone cannot see procedural balconies or loaded site proxies.
  const safeTreePoints = CITY_TREE_POINTS.filter(point => !obstacles.some(box =>
    box.max.y > 3 && Math.max(box.max.x - box.min.x, box.max.z - box.min.z) > 3 &&
    point.x + 3 > box.min.x && point.x - 3 < box.max.x &&
    point.z + 3 > box.min.z && point.z - 3 < box.max.z,
  ));
  const treeLod = createCityTreeLod(scene, obstacles, safeTreePoints);
  const assetAbort = new AbortController();
  const focusPosition = new THREE.Vector3();
  let disposed = false;
  let inflight = 0;
  let architectureDirty = false;
  let treeFocus: ((position: THREE.Vector3) => void) | null = null;

  const placementsFor = (id: CityAssetId) =>
    [...active.keys()].filter((placement) => placement.id === id);
  const loadRadiusFor = (id: CityAssetId) =>
    id === 'city-retail' || id === 'city-tower'
      ? DISTANT_ARCHITECTURE_LOAD_RADIUS[quality][id]
      : MODEL_LOAD_RADIUS[quality];
  const unloadRadiusFor = (id: CityAssetId) =>
    id === 'city-retail' || id === 'city-tower'
      ? DISTANT_ARCHITECTURE_UNLOAD_RADIUS[quality][id]
      : MODEL_UNLOAD_RADIUS[quality];

  const syncInstances = (id: CityAssetId) => {
    const template = templates.get(id);
    if (!template) return;
    const selected = id === 'city-olive' ? [] : placementsFor(id);
    if (id === 'city-olive') return;
    template.instances.forEach((mesh) => {
      selected.forEach((placement, index) => {
        mesh.setMatrixAt(index, makeTransform(
          placement.x,
          placement.z,
          placement.rotation,
          placement.scale,
        ));
      });
      mesh.count = selected.length;
      mesh.instanceMatrix.needsUpdate = true;
    });
  };

  const activateTemplate = (id: CityAssetId, template: CityTemplate) => {
    if (id === 'city-olive') {
      treeFocus = createTreeInstances(scene, template, quality, treeLod.sync, safeTreePoints);
      treeFocus(focusPosition);
      return;
    }
    architectureLod.setBounds(id, template.bounds);
    architectureDirty = true;
    const capacity = placements.filter((placement) => placement.id === id).length;
    instantiateBatches(scene, template, capacity, quality, `${id}-instanced`);
    syncInstances(id);
  };

  const updateFocus = (position: THREE.Vector3) => {
    if (disposed) return;
    focusPosition.copy(position);
    treeLod.updateFocus(position);
    treeFocus?.(position);
    const inRange = placements
      .map((placement) => ({
        placement,
        distance: Math.hypot(placement.x - position.x, placement.z - position.z),
      }))
      .sort((a, b) => a.distance - b.distance);
    const changed = new Set<CityAssetId>();

    inRange.forEach(({ placement, distance }) => {
      if (distance > loadRadiusFor(placement.id)) return;
      const template = templates.get(placement.id);
      if (!template) {
        request(placement.id);
        return;
      }
      if (active.has(placement)) return;
      const obstacle = template.bounds.clone().applyMatrix4(makeTransform(
        placement.x,
        placement.z,
        placement.rotation,
        placement.scale,
      )).expandByScalar(0.32);
      active.set(placement, obstacle);
      obstacles.push(obstacle);
      changed.add(placement.id);
    });

    active.forEach((obstacle, placement) => {
      const distance = Math.hypot(placement.x - position.x, placement.z - position.z);
      if (distance <= unloadRadiusFor(placement.id)) return;
      const index = obstacles.indexOf(obstacle);
      if (index >= 0) obstacles.splice(index, 1);
      active.delete(placement);
      changed.add(placement.id);
    });
    changed.forEach(syncInstances);
    if (changed.size || architectureDirty) {
      architectureLod.sync(new Set(active.keys()));
      architectureDirty = false;
    }
    templates.forEach((template, id) => {
      if (id === 'city-olive') return;
      const nearest = placements
        .filter((placement) => placement.id === id)
        .reduce((distance, placement) => Math.min(
          distance,
          Math.hypot(placement.x - position.x, placement.z - position.z),
        ), Infinity);
      if (nearest <= unloadRadiusFor(id)) return;
      template.instances.forEach((mesh) => scene.remove(mesh));
      disposeTemplate(template);
      templates.delete(id);
    });
    request('city-olive', 7);
    if (templates.has('city-olive')) treeFocus?.(position);
  };

  const request = (id: CityAssetId, targetHeight?: number) => {
    if (templates.has(id) || pending.has(id) || failed.has(id) || disposed || inflight >= 2) return;
    inflight++;
    onLoadingChange?.(true);
    const task = loadTemplate(id, assetAbort.signal, targetHeight).then((template) => {
      if (disposed) {
        disposeTemplate(template);
        throw new DOMException('Şehir varlığı iptal edildi.', 'AbortError');
      }
      templates.set(id, template);
      activateTemplate(id, template);
      if (id !== 'city-olive') updateFocus(focusPosition);
      return template;
    }).catch((error: unknown) => {
      if (!assetAbort.signal.aborted) {
        failed.add(id);
        onFailure(id, error);
      }
      throw error;
    }).finally(() => {
      inflight--;
      pending.delete(id);
      if (inflight === 0 && !disposed) onLoadingChange?.(false);
      // Drain deferred work even when the player is standing still.
      if (!disposed) updateFocus(focusPosition);
    });
    pending.set(id, task);
    void task.catch(() => undefined);
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    assetAbort.abort();
    active.forEach((obstacle) => {
      const index = obstacles.indexOf(obstacle);
      if (index >= 0) obstacles.splice(index, 1);
    });
    active.clear();
    architectureLod.dispose();
    treeLod.dispose();
    templates.forEach((template) => {
      template.instances.forEach((mesh) => scene.remove(mesh));
      disposeTemplate(template);
    });
    templates.clear();
  };

  return { updateFocus, dispose };
}
