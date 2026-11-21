import * as THREE from 'three';
import { CITY_SIDEWALK_Y, type SidewalkSite } from './cityLayout';

export function createCityTreeLod(scene: THREE.Scene, obstacles: THREE.Box3[], points: readonly SidewalkSite[]) {
  const trunkGeo = new THREE.CylinderGeometry(.15, .23, 3, 6);
  const crownGeo = new THREE.SphereGeometry(1, 7, 5);
  const branchGeo = new THREE.CylinderGeometry(.06, .12, 1, 5);
  const bedGeo = new THREE.CylinderGeometry(.95, .95, .2, 10);
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: '#61503e', roughness: 1 });
  const crownMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .95 });
  const bedMaterial = new THREE.MeshStandardMaterial({ color: '#69634d', roughness: 1 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMaterial, points.length);
  const crowns = new THREE.InstancedMesh(crownGeo, crownMaterial, points.length * 5);
  const branches = new THREE.InstancedMesh(branchGeo, trunkMaterial, points.length * 3);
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
  const meshes = [trunks, crowns, beds, branches];
  meshes.forEach((mesh, index) => {
    mesh.name = `city-tree-distance-lod:${index}`;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    scene.add(mesh);
  });
  let currentDetailed: ReadonlySet<SidewalkSite> = new Set();
  const focus = new THREE.Vector3(Infinity, 0, Infinity);
  const up = new THREE.Vector3(0, 1, 0);
  const transform = new THREE.Matrix4();
  const shades = ['#536c3e', '#647a4b', '#4c683d', '#5e7847', '#496438'].map(color => new THREE.Color(color));
  function sync(detailed: ReadonlySet<SidewalkSite>) {
    currentDetailed = detailed;
    let count = 0, crownCount = 0, branchCount = 0;
    points.forEach((point, index) => {
      if (detailed.has(point)) return;
      trunks.setMatrixAt(count++, transform.makeTranslation(point.x, CITY_SIDEWALK_Y + 1.5, point.z));
      const near = Math.hypot(point.x - focus.x, point.z - focus.z) < 110;
      const lobes = near ? 5 : 1;
      for (let lobe = 0; lobe < lobes; lobe++) {
        const angle = lobe * Math.PI / 2 + index * .71;
        const offset = lobe ? 1.1 : 0;
        const pointOnCrown = new THREE.Vector3(
          point.x + Math.cos(angle) * offset,
          CITY_SIDEWALK_Y + (lobe ? 4.25 + Math.sin(index + lobe) * .35 : 4.9),
          point.z + Math.sin(angle) * offset,
        );
        crowns.setMatrixAt(crownCount, transform.compose(
          pointOnCrown, new THREE.Quaternion(),
          near ? new THREE.Vector3(1.35, 1.55, 1.3) : new THREE.Vector3(2.2, 2.1, 2.2),
        ));
        crowns.setColorAt(crownCount++, shades[(index + lobe) % shades.length]);
        if (near && lobe > 0 && lobe < 4) {
          const base = new THREE.Vector3(point.x, CITY_SIDEWALK_Y + 2.25, point.z);
          const direction = pointOnCrown.clone().sub(base);
          branches.setMatrixAt(branchCount++, transform.compose(
            base.addScaledVector(direction, .5),
            new THREE.Quaternion().setFromUnitVectors(up, direction.clone().normalize()),
            new THREE.Vector3(1, direction.length(), 1),
          ));
        }
      }
    });
    trunks.count = count;
    crowns.count = crownCount;
    branches.count = branchCount;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    meshes.forEach((mesh) => { mesh.instanceMatrix.needsUpdate = true; });
  }
  sync(new Set());
  return {
    sync,
    updateFocus(position: THREE.Vector3) {
      if (focus.distanceToSquared(position) < 8 ** 2) return;
      focus.copy(position);
      sync(currentDetailed);
    },
    dispose() {
      for (const collider of ownedColliders) {
        const index = obstacles.indexOf(collider);
        if (index >= 0) obstacles.splice(index, 1);
      }
      meshes.forEach((mesh) => { scene.remove(mesh); mesh.dispose(); });
      [trunkGeo, crownGeo, bedGeo, branchGeo].forEach((geometry) => geometry.dispose());
      [trunkMaterial, crownMaterial, bedMaterial].forEach((material) => material.dispose());
    },
  };
}
