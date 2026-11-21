import * as THREE from 'three';
import { CITY_SIDEWALK_Y, type SidewalkSite } from './cityLayout';

export function createCityTreeLod(scene: THREE.Scene, obstacles: THREE.Box3[], points: readonly SidewalkSite[]) {
  const trunkGeo = new THREE.CylinderGeometry(.15, .23, 3, 6);
  const crownGeo = new THREE.IcosahedronGeometry(1, 1);
  const bedGeo = new THREE.CylinderGeometry(.95, .95, .2, 10);
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: '#61503e', roughness: 1 });
  const crownMaterial = new THREE.MeshStandardMaterial({ color: '#526b46', roughness: .95 });
  const bedMaterial = new THREE.MeshStandardMaterial({ color: '#69634d', roughness: 1 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMaterial, points.length);
  const crowns = new THREE.InstancedMesh(crownGeo, crownMaterial, points.length);
  const beds = new THREE.InstancedMesh(bedGeo, bedMaterial, points.length);
  const ownedColliders: THREE.Box3[] = [];
  points.forEach((point, index) => {
    beds.setMatrixAt(index, new THREE.Matrix4().makeTranslation(point.x, CITY_SIDEWALK_Y - .1, point.z));
    const collider = new THREE.Box3(
      new THREE.Vector3(point.x - .24, CITY_SIDEWALK_Y, point.z - .24),
      new THREE.Vector3(point.x + .24, CITY_SIDEWALK_Y + 4, point.z + .24),
    );
    obstacles.push(collider);
    ownedColliders.push(collider);
  });
  const meshes = [trunks, crowns, beds];
  meshes.forEach((mesh, index) => {
    mesh.name = `city-tree-distance-lod:${index}`;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    scene.add(mesh);
  });
  function sync(detailed: ReadonlySet<SidewalkSite>) {
    let count = 0;
    points.forEach((point) => {
      if (detailed.has(point)) return;
      trunks.setMatrixAt(count, new THREE.Matrix4().makeTranslation(point.x, CITY_SIDEWALK_Y + 1.5, point.z));
      crowns.setMatrixAt(count++, new THREE.Matrix4().compose(
        new THREE.Vector3(point.x, CITY_SIDEWALK_Y + 4.3, point.z),
        new THREE.Quaternion(), new THREE.Vector3(2.2, 2.1, 2.2),
      ));
    });
    trunks.count = crowns.count = count;
    meshes.forEach((mesh) => { mesh.instanceMatrix.needsUpdate = true; });
  }
  sync(new Set());
  return {
    sync,
    dispose() {
      for (const collider of ownedColliders) {
        const index = obstacles.indexOf(collider);
        if (index >= 0) obstacles.splice(index, 1);
      }
      meshes.forEach((mesh) => { scene.remove(mesh); mesh.dispose(); });
      [trunkGeo, crownGeo, bedGeo].forEach((geometry) => geometry.dispose());
      [trunkMaterial, crownMaterial, bedMaterial].forEach((material) => material.dispose());
    },
  };
}
