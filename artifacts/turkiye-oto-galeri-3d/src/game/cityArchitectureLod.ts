import * as THREE from 'three';

type BuildingId = 'city-garage' | 'city-villa' | 'city-retail' | 'city-tower';
type Site = { id: BuildingId; x: number; z: number; rotation: number; scale: number };

// Meter-scale silhouettes remain present while detailed source assets stream.
const dimensions: Record<BuildingId, [number, number, number]> = {
  'city-garage': [22, 7, 18],
  'city-villa': [20, 10, 18],
  'city-retail': [45.196, 6.733, 32.776],
  'city-tower': [33.2, 86.95, 26.8],
};

export function createCityArchitectureLod(
  scene: THREE.Scene,
  sites: readonly Site[],
  quality: 'low' | 'medium' | 'high',
  obstacles?: THREE.Box3[],
) {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const bodyMaterial = new THREE.MeshStandardMaterial({ color: '#c8c7bd', roughness: 0.82 });
  const roofMaterial = new THREE.MeshStandardMaterial({ color: '#616d72', roughness: 0.75 });
  const windowMaterial = new THREE.MeshStandardMaterial({ color: '#44616c', roughness: 0.36, metalness: 0.28 });
  const revealMaterial = new THREE.MeshStandardMaterial({ color: '#ddd1bb', roughness: 0.86 });
  const ledgeMaterial = new THREE.MeshStandardMaterial({ color: '#887d6e', roughness: 0.9 });
  const bodies = new THREE.InstancedMesh(geometry, bodyMaterial, sites.length);
  const roofs = new THREE.InstancedMesh(geometry, roofMaterial, sites.length);
  const windows = new THREE.InstancedMesh(geometry, windowMaterial, sites.length * 30 * 16);
  const reveals = new THREE.InstancedMesh(geometry, revealMaterial, sites.length * 30 * 16);
  const ledges = new THREE.InstancedMesh(geometry, ledgeMaterial, sites.length * 30 * 16);
  const cornices = new THREE.InstancedMesh(geometry, ledgeMaterial, sites.length * 4);
  const meshes = [bodies, roofs, windows, reveals, ledges, cornices];
  meshes.forEach((mesh, index) => {
    mesh.name = `city-architecture-distance-lod:${index}`;
    mesh.frustumCulled = false;
    mesh.count = 0;
    scene.add(mesh);
  });
  const learnedBounds = new Map<BuildingId, THREE.Box3>();
  const transform = new THREE.Matrix4();
  const local = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const columns = quality === 'low' ? 2 : quality === 'medium' ? 3 : 4;
  const proxyColliders = new Map<Site, THREE.Box3>();
  const removeProxyCollider = (site: Site) => {
    const collider = proxyColliders.get(site);
    if (!collider) return;
    const index = obstacles?.indexOf(collider) ?? -1;
    if (index >= 0) obstacles!.splice(index, 1);
    proxyColliders.delete(site);
  };

  function sync(detailed: ReadonlySet<Site>) {
    let buildingCount = 0;
    let windowCount = 0;
    let corniceCount = 0;
    sites.forEach((site) => {
      if (detailed.has(site)) { removeProxyCollider(site); return; }
      const [width, height, depth] = dimensions[site.id];
      const bounds = learnedBounds.get(site.id) ?? new THREE.Box3(
        new THREE.Vector3(-width / 2, 0, -depth / 2),
        new THREE.Vector3(width / 2, height, depth / 2),
      );
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());
      transform.compose(
        new THREE.Vector3(site.x, -.05, site.z),
        q.setFromAxisAngle(yAxis, site.rotation),
        new THREE.Vector3().setScalar(site.scale),
      );
      if (obstacles) {
        let collider = proxyColliders.get(site);
        if (!collider) {
          collider = new THREE.Box3();
          proxyColliders.set(site, collider);
          obstacles.push(collider);
        }
        collider.copy(bounds).applyMatrix4(transform).expandByScalar(.12);
      }
      const matrix = (x: number, y: number, z: number, sx: number, sy: number, sz: number) =>
        transform.clone().multiply(local.compose(
          new THREE.Vector3(x, y, z),
          new THREE.Quaternion(),
          new THREE.Vector3(sx, sy, sz),
        ));
      bodies.setMatrixAt(buildingCount, matrix(center.x, center.y, center.z, size.x, size.y, size.z));
      roofs.setMatrixAt(buildingCount++, matrix(center.x, bounds.max.y + 0.12, center.z, size.x + 0.3, 0.24, size.z + 0.3));
      for (const face of [-1, 1]) {
        cornices.setMatrixAt(corniceCount++, matrix(center.x, bounds.max.y - 0.22, center.z + face * (size.z / 2 + 0.13), size.x + 0.38, 0.32, 0.3));
        cornices.setMatrixAt(corniceCount++, matrix(center.x + face * (size.x / 2 + 0.13), bounds.max.y - 0.22, center.z, 0.3, 0.32, size.z + 0.38));
      }
      const floors = Math.min(30, Math.max(1, Math.floor(size.y / 3.6)));
      for (let floor = 0; floor < floors; floor++) {
        const y = bounds.min.y + (floor + 0.55) * size.y / floors;
        for (let column = 0; column < columns; column++) {
          const fraction = (column + 1) / (columns + 1);
          for (const side of [-1, 1]) {
            const frontWindow = matrix(
              bounds.min.x + fraction * size.x, y, center.z + side * (size.z / 2 + 0.025),
              Math.min(1.5, size.x / (columns * 2)), 1.25, 0.06,
            );
            const frontReveal = matrix(
              bounds.min.x + fraction * size.x, y, center.z + side * (size.z / 2 + 0.012),
              Math.min(1.76, size.x / (columns * 2) + 0.2), 1.5, 0.08,
            );
            const frontLedge = matrix(
              bounds.min.x + fraction * size.x, y - 0.74, center.z + side * (size.z / 2 + 0.055),
              Math.min(1.9, size.x / (columns * 2) + 0.32), 0.12, 0.2,
            );
            const sideWindow = matrix(
              center.x + side * (size.x / 2 + 0.025), y, bounds.min.z + fraction * size.z,
              0.06, 1.25, Math.min(1.5, size.z / (columns * 2)),
            );
            const sideReveal = matrix(
              center.x + side * (size.x / 2 + 0.012), y, bounds.min.z + fraction * size.z,
              0.08, 1.5, Math.min(1.76, size.z / (columns * 2) + 0.2),
            );
            const sideLedge = matrix(
              center.x + side * (size.x / 2 + 0.055), y - 0.74, bounds.min.z + fraction * size.z,
              0.2, 0.12, Math.min(1.9, size.z / (columns * 2) + 0.32),
            );
            windows.setMatrixAt(windowCount, frontWindow);
            reveals.setMatrixAt(windowCount, frontReveal);
            ledges.setMatrixAt(windowCount++, frontLedge);
            windows.setMatrixAt(windowCount, sideWindow);
            reveals.setMatrixAt(windowCount, sideReveal);
            ledges.setMatrixAt(windowCount++, sideLedge);
          }
        }
      }
    });
    bodies.count = roofs.count = buildingCount;
    windows.count = reveals.count = ledges.count = windowCount;
    cornices.count = corniceCount;
    meshes.forEach((mesh) => { mesh.instanceMatrix.needsUpdate = true; });
  }

  sync(new Set());
  return {
    sync,
    setBounds(id: BuildingId, bounds: THREE.Box3) { learnedBounds.set(id, bounds.clone()); },
    dispose() {
      sites.forEach(removeProxyCollider);
      meshes.forEach((mesh) => { scene.remove(mesh); mesh.dispose(); });
      geometry.dispose();
      bodyMaterial.dispose();
      roofMaterial.dispose();
      windowMaterial.dispose();
      revealMaterial.dispose();
      ledgeMaterial.dispose();
    },
  };
}
