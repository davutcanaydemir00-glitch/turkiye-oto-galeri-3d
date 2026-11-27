import * as THREE from 'three';
import {
  CITY_ASPHALT_Y, CITY_HALF_SIZE, CITY_ROADS, CITY_ROAD_HALF_WIDTH,
  CITY_SIDEWALK_OUTER, CITY_SIDEWALK_Y, sidewalkGapAt, sidewalkSites,
} from './cityLayout';

export function createCityStreets(scene: THREE.Scene, obstacles: THREE.Box3[], asphalt?: THREE.Material) {
  const up = new THREE.Vector3(0, 1, 0);
  const transforms = new Map<string, THREE.Matrix4[]>();
  const add = (kind: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw = 0) => {
    if (kind === 'sidewalk' && sidewalkGapAt(x, z)) return;
    const list = transforms.get(kind) ?? [];
    list.push(new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromAxisAngle(up, yaw),
      new THREE.Vector3(sx, sy, sz),
    ));
    transforms.set(kind, list);
  };
  const half = CITY_ROAD_HALF_WIDTH;
  const sidewalkWidth = CITY_SIDEWALK_OUTER - half;
  const sidewalkCenter = (CITY_SIDEWALK_OUTER + half) / 2;
  for (const axis of CITY_ROADS) {
    add('asphalt', axis, CITY_ASPHALT_Y, 0, half * 2, 1, CITY_HALF_SIZE * 2);
    // Horizontal strips stop at vertical asphalt edges, never overlapping them.
    let start = -CITY_HALF_SIZE;
    for (const edge of [...CITY_ROADS, CITY_HALF_SIZE + half]) {
      const end = Math.min(edge - half, 491);
      if (end > start) add('asphalt', (start + end) / 2, CITY_ASPHALT_Y, axis, end - start, 1, half * 2);
      start = edge + half;
    }
    for (let along = -501; along <= 501; along += 12) {
      const nearestJunction = Math.abs(along - Math.round(along / 60) * 60);
      if (nearestJunction < 12) continue;
      add('paint', axis, 0.027, along, .12, .006, 3.8);
      add('paint', along, 0.027, axis, 3.8, .006, .12);
    }
    for (let block = -480; block < 480; block += 60) {
      const mid = block + 30;
      const length = 60 - CITY_SIDEWALK_OUTER * 2;
      for (const side of [-1, 1]) {
        add('sidewalk', axis + side * sidewalkCenter, .085, mid, sidewalkWidth, .23, length);
        add('sidewalk', mid, .085, axis + side * sidewalkCenter, length, .23, sidewalkWidth);
      }
    }
    for (const cross of CITY_ROADS) {
      for (const a of [-1, 1]) {
        for (const b of [-1, 1]) {
          add('sidewalk', axis + a * sidewalkCenter, .085, cross + b * sidewalkCenter, sidewalkWidth, .23, sidewalkWidth);
        }
        for (let stripe = -5; stripe <= 5; stripe++) {
          add('zebra', axis + stripe * .85, .029, cross + a * 8, .5, .006, 3);
          add('zebra', axis + a * 8, .029, cross + stripe * .85, 3, .006, .5);
        }
      }
    }
  }
  for (const site of sidewalkSites('lamp')) {
    add('pole', site.x, CITY_SIDEWALK_Y + 3.1, site.z, .13, 6.2, .13);
    const dx = Math.cos(site.rotation), dz = -Math.sin(site.rotation);
    add('arm', site.x + dx * .75, 6.25, site.z + dz * .75, 1.5, .1, .1, site.rotation);
    add('head', site.x + dx * 1.5, 6.2, site.z + dz * 1.5, .55, .13, .3, site.rotation);
    obstacles.push(new THREE.Box3(
      new THREE.Vector3(site.x - .18, CITY_SIDEWALK_Y, site.z - .18),
      new THREE.Vector3(site.x + .18, 6.5, site.z + .18),
    ));
  }
  const box = new THREE.BoxGeometry(1, 1, 1);
  const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const materials: Record<string, THREE.Material> = {
    asphalt: asphalt ?? new THREE.MeshStandardMaterial({ color: '#373c3d', roughness: .88 }),
    paint: new THREE.MeshStandardMaterial({ color: '#d9d7c6', roughness: .85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    zebra: new THREE.MeshStandardMaterial({ color: '#e5e1d3', roughness: .85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    sidewalk: new THREE.MeshStandardMaterial({ color: '#a39d8c', roughness: .94 }),
    pole: new THREE.MeshStandardMaterial({ color: '#4a5154', metalness: .55, roughness: .55 }),
    arm: new THREE.MeshStandardMaterial({ color: '#4a5154', metalness: .55, roughness: .55 }),
    head: new THREE.MeshStandardMaterial({ color: '#e9dfc5', emissive: '#bfb18a', emissiveIntensity: .3 }),
  };
  // Instanced road lengths vary from 11m to 1km. Sample in world metres instead
  // of stretching one asphalt image over each differently-sized unit plane.
  materials.asphalt.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      vec4 streetPosition = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        streetPosition = instanceMatrix * streetPosition;
      #endif
      vec2 streetUv = (modelMatrix * streetPosition).xz / 4.0;
      #ifdef USE_MAP
        vMapUv = streetUv;
      #endif
      #ifdef USE_NORMALMAP
        vNormalMapUv = streetUv;
      #endif
      #ifdef USE_ROUGHNESSMAP
        vRoughnessMapUv = streetUv;
      #endif`);
  };
  materials.asphalt.customProgramCacheKey = () => 'city-asphalt-world-metres';
  for (const [kind, matrices] of transforms) {
    const mesh = new THREE.InstancedMesh(kind === 'asphalt' ? plane : box, materials[kind], matrices.length);
    mesh.name = `city-street-${kind}`;
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  }
  return transforms;
}
