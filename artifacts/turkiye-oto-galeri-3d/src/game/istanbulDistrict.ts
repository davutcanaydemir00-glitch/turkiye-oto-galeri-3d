import * as THREE from 'three';

export type MarketBay = { position: THREE.Vector3; rotation: number };
export type ExpandedDistrict = { obstacles: THREE.Box3[]; marketBays: MarketBay[] };
export type AuthoredBuildingSite = { x: number; z: number; clearance: number };
export const ISTANBUL_WORLD_BOUNDS = 510;
export const ISTANBUL_ROAD_SPACING = 60;
export const ISTANBUL_TRAFFIC_HALF_SPAN = 480;
export const ISTANBUL_MARKET_CENTER = new THREE.Vector3(90, 0, 0);
// Buildings must not cover the authored destinations their map pins identify.
const protectedPlaces = [
  { x: 90, z: 0, halfWidth: 32, halfDepth: 35 }, // open market
  { x: -15, z: 15, halfWidth: 14, halfDepth: 12 }, // fuel fixtures
  { x: -15, z: -19, halfWidth: 15, halfDepth: 11 }, // dealership
  { x: 15, z: 20.5, halfWidth: 10, halfDepth: 9 }, // service
  { x: 45, z: 15, halfWidth: 7, halfDepth: 9 }, // wash
  { x: 45, z: -45, halfWidth: 12, halfDepth: 12 }, // neighborhood mosque
  { x: -10, z: -210, halfWidth: 18, halfDepth: 14 }, // mosque landmark
  { x: 370, z: -370, halfWidth: 11, halfDepth: 11 }, // Galata silhouette
];
export function isProtectedCityPlot(x: number, z: number, width: number, depth: number) {
  return protectedPlaces.some((place) =>
    Math.abs(x - place.x) < width / 2 + place.halfWidth + 2 &&
    Math.abs(z - place.z) < depth / 2 + place.halfDepth + 2,
  );
}
export const ISTANBUL_START_POSITION = new THREE.Vector3(65, 0, 60);
export const ISTANBUL_START_YAW = -Math.atan2(
  ISTANBUL_MARKET_CENTER.x - ISTANBUL_START_POSITION.x,
  ISTANBUL_START_POSITION.z - ISTANBUL_MARKET_CENTER.z,
) - 0.14;

const seeded = (index: number) => {
  const x = Math.sin(index * 127.1 + 23.7) * 43758.5453;
  return x - Math.floor(x);
};

const box = (scene: THREE.Scene, geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
};

function instanced(scene: THREE.Scene, geometry: THREE.BufferGeometry, material: THREE.Material, transforms: THREE.Matrix4[], colors?: THREE.Color[]) {
  const mesh = new THREE.InstancedMesh(geometry, material, transforms.length);
  mesh.name = 'istanbul-district-instanced';
  mesh.receiveShadow = true;
  transforms.forEach((matrix, index) => {
    mesh.setMatrixAt(index, matrix);
    if (colors) mesh.setColorAt(index, colors[index]);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);
  return mesh;
}

function addUrbanGrid(scene: THREE.Scene, obstacles: THREE.Box3[], authoredBuildingSites: readonly AuthoredBuildingSite[]) {
  const asphalt = new THREE.MeshStandardMaterial({ color: '#343b3c', roughness: 0.92 });
  const sidewalk = new THREE.MeshStandardMaterial({ color: '#948f83', roughness: 0.96 });
  const curb = new THREE.MeshStandardMaterial({ color: '#c2bba9', roughness: 0.9 });
  const roadGeo = new THREE.PlaneGeometry(11, 1).rotateX(-Math.PI / 2);
  const roadMatrices: THREE.Matrix4[] = [];
  const dashMatrices: THREE.Matrix4[] = [];
  const sidewalkMatrices: THREE.Matrix4[] = [];
  const curbMatrices: THREE.Matrix4[] = [];
  const q = new THREE.Quaternion();
  const m = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  for (let i = -8; i <= 8; i++) {
    const axis = i * 60;
    if (Math.abs(axis) > 95) {
      pos.set(axis, 0.018, 0);
      roadMatrices.push(m.compose(pos.clone(), q, new THREE.Vector3(1, 1, 1000)));
    }
    for (let z = -465; z <= 465; z += 15) {
      if (Math.abs(axis) > 95) {
        pos.set(axis, 0.035, z);
        dashMatrices.push(m.compose(pos.clone(), q, new THREE.Vector3(0.06, 1, 3.8)));
      }
      if (Math.abs(axis) <= 95 && Math.abs(z) <= 95) continue;
      for (const side of [-1, 1]) {
        pos.set(axis + side * 6.2, 0.08, z);
        sidewalkMatrices.push(m.compose(pos.clone(), q, new THREE.Vector3(0.36, 1, 14.8)));
        pos.set(axis + side * 6.42, 0.12, z);
        curbMatrices.push(m.compose(pos.clone(), q, new THREE.Vector3(0.2, 1, 14.8)));
      }
    }
  }
  const horizontalRoads: THREE.Matrix4[] = [];
  for (let zIndex = -8; zIndex <= 8; zIndex++) {
    const z = zIndex * 60;
    if (Math.abs(z) <= 95) {
      for (const side of [-1, 1]) {
        const start = side < 0 ? -480 : 120;
        pos.set((start + (side < 0 ? -120 : 480)) / 2, 0.018, z);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
        horizontalRoads.push(m.compose(pos.clone(), q.clone(), new THREE.Vector3(1, 1, 360)));
        q.identity();
      }
    } else {
      pos.set(0, 0.018, z);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
      horizontalRoads.push(m.compose(pos.clone(), q.clone(), new THREE.Vector3(1, 1, 960)));
      q.identity();
    }
  }
  instanced(scene, roadGeo, asphalt, roadMatrices.concat(horizontalRoads));
  instanced(scene, new THREE.BoxGeometry(1, 0.02, 4), new THREE.MeshStandardMaterial({ color: '#d5cfba', roughness: 0.82 }), dashMatrices);
  instanced(scene, new THREE.BoxGeometry(1, 0.2, 1), sidewalk, sidewalkMatrices);
  instanced(scene, new THREE.BoxGeometry(1, 0.24, 1), curb, curbMatrices);

  const bodyGeo = new THREE.BoxGeometry(1, 1, 1);
  const bodyMat = new THREE.MeshStandardMaterial({ color: '#ded2bd', roughness: 0.9, vertexColors: true });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#665b51', roughness: 0.95, vertexColors: true });
  const windowMat = new THREE.MeshStandardMaterial({ color: '#354a50', roughness: 0.28, metalness: 0.2 });
  const bodies: THREE.Matrix4[] = [];
  const bodyColors: THREE.Color[] = [];
  const roofs: THREE.Matrix4[] = [];
  const roofColors: THREE.Color[] = [];
  const windows: THREE.Matrix4[] = [];
  const colors = ['#cabb9d', '#d6cdb8', '#b7b8aa', '#bca18d', '#aab5b2', '#d0c4ad', '#b6aa99'];
  const windowQ = new THREE.Quaternion();
  const buildingScale = new THREE.Vector3();
  let footprintIndex = 0;
  // Buildings occupy the center of each block (halfway between 60m streets),
  // never the road centerline or the opening spawn intersection.
  for (let bx = -480; bx < 480; bx += 60) {
    for (let bz = -480; bz < 480; bz += 60) {
      const centerX = bx + 30;
      const centerZ = bz + 30;
      // Leave a generous, walkable forecourt for the real-car open market.
      if (centerX >= 58 && centerX <= 122 && centerZ >= -32 && centerZ <= 32) continue;
      // Keep authored Innerscene landmarks free of procedural building overlap.
      if (authoredBuildingSites.some((site) =>
        Math.abs(centerX - site.x) < 30 + site.clearance &&
        Math.abs(centerZ - site.z) < 30 + site.clearance,
      )) continue;
      const parcels = 2 + Math.floor(seeded(footprintIndex + 5) * 2);
      for (let parcel = 0; parcel < parcels; parcel++) {
        const x = bx + 13 + seeded(footprintIndex * 3 + parcel) * 34;
        const z = bz + 13 + seeded(footprintIndex * 7 + parcel + 2) * 34;
        const width = 9 + seeded(footprintIndex + parcel * 5 + 2) * 7;
        const depth = 9 + seeded(footprintIndex + parcel * 8 + 1) * 8;
        const height = 10 + seeded(footprintIndex + parcel * 11 + 4) * 26;
        if (isProtectedCityPlot(x, z, width, depth)) {
          footprintIndex++;
          continue;
        }
        pos.set(x, height / 2 + 0.16, z);
        buildingScale.set(width, height, depth);
        bodies.push(m.compose(pos.clone(), new THREE.Quaternion(), buildingScale.clone()));
        bodyColors.push(new THREE.Color(colors[Math.floor(seeded(footprintIndex + parcel * 13 + 6) * colors.length)]));
        pos.set(x, height + 0.34, z);
        roofs.push(m.compose(pos.clone(), new THREE.Quaternion(), new THREE.Vector3(width + 0.45, 0.28, depth + 0.45)));
        roofColors.push(new THREE.Color('#6d6258'));
        const front = z + depth / 2 + 0.08;
        const floors = Math.max(2, Math.floor(height / 3.5));
        for (let floor = 0; floor < floors; floor++) {
          for (let column = 0; column < 2; column++) {
            pos.set(x + (column ? 1 : -1) * width * 0.22, 1.8 + floor * 3.4, front);
            windows.push(m.compose(pos.clone(), windowQ, new THREE.Vector3(1.2, 1.15, 0.08)));
          }
        }
        obstacles.push(new THREE.Box3(
          new THREE.Vector3(x - width / 2 - 0.35, 0, z - depth / 2 - 0.35),
          new THREE.Vector3(x + width / 2 + 0.35, height + 0.7, z + depth / 2 + 0.35),
        ));
        footprintIndex++;
      }
    }
  }
  instanced(scene, bodyGeo, bodyMat, bodies, bodyColors);
  instanced(scene, bodyGeo, roofMat, roofs, roofColors);
  instanced(scene, new THREE.BoxGeometry(1, 1, 1), windowMat, windows);
}

function addCoast(scene: THREE.Scene) {
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(580, 980),
    new THREE.MeshStandardMaterial({ color: '#547e88', roughness: 0.32, metalness: 0.16 }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.set(710, -0.32, 0);
  scene.add(water);
  const shore = new THREE.Mesh(new THREE.PlaneGeometry(42, 980), new THREE.MeshStandardMaterial({ color: '#c1b89f', roughness: 0.93 }));
  shore.rotation.x = -Math.PI / 2;
  shore.position.set(470, -0.01, 0);
  scene.add(shore);
  const promenade = new THREE.Mesh(new THREE.PlaneGeometry(10, 950), new THREE.MeshStandardMaterial({ color: '#aaa28f', roughness: 0.93 }));
  promenade.rotation.x = -Math.PI / 2;
  promenade.position.set(425, 0.015, 0);
  scene.add(promenade);
  const seawall = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.5, 960), new THREE.MeshStandardMaterial({ color: '#8c938e', roughness: 0.9 }));
  seawall.position.set(493, 0.7, 0);
  scene.add(seawall);
  const barrier = new THREE.Box3(new THREE.Vector3(492, 0, -490), new THREE.Vector3(494, 4, 490));
  return barrier;
}

function addSuspensionBridge(scene: THREE.Scene) {
  const steel = new THREE.MeshStandardMaterial({ color: '#6e8587', metalness: 0.7, roughness: 0.4 });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(174, 0.8, 12), new THREE.MeshStandardMaterial({ color: '#383d3e', roughness: 0.88 }));
  deck.position.set(570, 28, -150);
  deck.name = 'bosphorus-suspension-bridge-deck';
  scene.add(deck);
  for (const x of [510, 630]) {
    for (const z of [-150, -146.8, -153.2]) {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(2.1, 59, 1.6), steel);
      tower.position.set(x, 29.5, z);
      scene.add(tower);
    }
  }
  const mainCable = (z: number) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(480, 55, z),
      new THREE.Vector3(510, 58, z),
      new THREE.Vector3(570, 39, z),
      new THREE.Vector3(630, 58, z),
      new THREE.Vector3(660, 55, z),
    ]);
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.42, 6, false), steel));
  };
  mainCable(-153.5);
  mainCable(-146.5);
  const hangers: THREE.Matrix4[] = [];
  const q = new THREE.Quaternion();
  const m = new THREE.Matrix4();
  for (const x of [486, 494, 502, 518, 526, 534, 542, 550, 558, 566, 574, 582, 590, 598, 606, 614, 622, 638, 646, 654]) {
    const height = 55 - Math.min(Math.abs(x - 570) * 0.13, 10) - 28;
    for (const z of [-153.5, -146.5]) {
      m.compose(new THREE.Vector3(x, 28 + height / 2, z), q, new THREE.Vector3(0.12, height, 0.12));
      hangers.push(m.clone());
    }
  }
  instanced(scene, new THREE.BoxGeometry(1, 1, 1), steel, hangers);
}

function addGalataAndMosque(scene: THREE.Scene) {
  const stone = new THREE.MeshStandardMaterial({ color: '#ad987a', roughness: 0.82 });
  const darkStone = new THREE.MeshStandardMaterial({ color: '#827362', roughness: 0.82 });
  const towerX = 370;
  const towerZ = -370;
  const tower = new THREE.Group();
  tower.name = 'galata-tower-landmark';
  const base = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 8.2, 34, 18), stone);
  base.position.y = 17;
  tower.add(base);
  const crown = new THREE.Mesh(new THREE.ConeGeometry(6.6, 8, 18), darkStone);
  crown.position.y = 38;
  tower.add(crown);
  const balcony = new THREE.Mesh(new THREE.CylinderGeometry(9, 8, 1, 18), darkStone);
  balcony.position.y = 27;
  tower.add(balcony);
  tower.position.set(towerX, 0, towerZ);
  scene.add(tower);
  tower.updateMatrixWorld(true);
  const towerBounds = new THREE.Box3().setFromObject(tower).expandByScalar(1.2);
  const mosqueX = -10;
  const mosqueZ = -210;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(8, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), stone);
  dome.position.set(mosqueX, 8, mosqueZ);
  scene.add(dome);
  const mosqueBase = new THREE.Mesh(new THREE.BoxGeometry(23, 12, 19), stone);
  mosqueBase.name = 'istanbul-mosque-landmark';
  mosqueBase.position.set(mosqueX, 6, mosqueZ);
  scene.add(mosqueBase);
  const minarets = new THREE.Group();
  const shaft = new THREE.CylinderGeometry(0.65, 0.85, 34, 12);
  const tip = new THREE.ConeGeometry(0.68, 7, 12);
  for (const x of [mosqueX - 13, mosqueX + 13]) {
    const stem = new THREE.Mesh(shaft, stone);
    stem.position.set(x, 18, mosqueZ);
    minarets.add(stem);
    const roof = new THREE.Mesh(tip, darkStone);
    roof.position.set(x, 38.5, mosqueZ);
    minarets.add(roof);
    const balcony = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.05, 0.34, 12), stone);
    balcony.position.set(x, 25, mosqueZ);
    minarets.add(balcony);
  }
  scene.add(minarets);
  scene.userData.istanbulLandmarkObstacles = [
    towerBounds,
    new THREE.Box3(
      new THREE.Vector3(mosqueX - 16, 0, mosqueZ - 12),
      new THREE.Vector3(mosqueX + 16, 42, mosqueZ + 12),
    ),
  ];
}

function addDistantSkyline(scene: THREE.Scene) {
  const buildings = [
    { x: -90, z: -380, width: 28, depth: 25, height: 43, tone: '#788b8c' },
    { x: 130, z: -440, width: 36, depth: 30, height: 48, tone: '#8d9997' },
    { x: 210, z: -390, width: 30, depth: 27, height: 65, tone: '#718689' },
    { x: 285, z: -465, width: 28, depth: 28, height: 76, tone: '#879390' },
    { x: 450, z: -560, width: 38, depth: 34, height: 54, tone: '#9a9b90' },
  ];
  const podiums: THREE.Matrix4[] = [];
  const bodies: THREE.Matrix4[] = [];
  const crowns: THREE.Matrix4[] = [];
  const windows: THREE.Matrix4[] = [];
  const podiumColors: THREE.Color[] = [];
  const bodyColors: THREE.Color[] = [];
  const crownColors: THREE.Color[] = [];
  const matrix = new THREE.Matrix4();
  const rotation = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  for (const building of buildings) {
    const tint = new THREE.Color(building.tone);
    const podiumHeight = 7;
    const bodyHeight = building.height - 14;
    matrix.compose(
      new THREE.Vector3(building.x, podiumHeight / 2, building.z),
      rotation,
      new THREE.Vector3(building.width * 1.32, podiumHeight, building.depth * 1.2),
    );
    podiums.push(matrix.clone());
    podiumColors.push(tint.clone().multiplyScalar(0.82));
    matrix.compose(
      new THREE.Vector3(building.x, podiumHeight + bodyHeight / 2, building.z),
      rotation,
      new THREE.Vector3(building.width, bodyHeight, building.depth),
    );
    bodies.push(matrix.clone());
    bodyColors.push(tint);
    matrix.compose(
      new THREE.Vector3(building.x, building.height - 2, building.z),
      rotation,
      new THREE.Vector3(building.width * 0.72, 4, building.depth * 0.72),
    );
    crowns.push(matrix.clone());
    crownColors.push(tint.clone().multiplyScalar(0.9));

    const floors = Math.floor(bodyHeight / 4.2);
    const columns = Math.max(4, Math.floor(building.width / 4.2));
    for (let floor = 0; floor < floors; floor++) {
      const y = podiumHeight + 2.5 + floor * 4.2;
      for (let column = 0; column < columns; column++) {
        const x = building.x - building.width * 0.38 + column * (building.width * 0.76 / Math.max(columns - 1, 1));
        for (const face of ['front', 'side'] as const) {
          const side = face === 'side';
          const q = side
            ? new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2)
            : rotation;
          const point = side
            ? new THREE.Vector3(building.x - building.width / 2 - 0.07, y, building.z)
            : new THREE.Vector3(x, y, building.z + building.depth / 2 + 0.07);
          scale.set(side ? 0.12 : 1.8, 1.45, side ? 1.8 : 0.12);
          matrix.compose(point, q, scale);
          windows.push(matrix.clone());
        }
      }
    }
  }
  const podiumMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, vertexColors: true });
  const bodyMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.82, vertexColors: true });
  const crownMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, vertexColors: true });
  const windowMaterial = new THREE.MeshStandardMaterial({
    color: '#526d76',
    roughness: 0.38,
    metalness: 0.18,
    emissive: '#273d43',
    emissiveIntensity: 0.12,
  });
  instanced(scene, new THREE.BoxGeometry(1, 1, 1), podiumMaterial, podiums, podiumColors);
  instanced(scene, new THREE.BoxGeometry(1, 1, 1), bodyMaterial, bodies, bodyColors);
  instanced(scene, new THREE.BoxGeometry(1, 1, 1), crownMaterial, crowns, crownColors);
  instanced(scene, new THREE.BoxGeometry(1, 1, 1), windowMaterial, windows);
}

function addMarket(scene: THREE.Scene, obstacles: THREE.Box3[]) {
  const centerX = 90;
  const centerZ = 0;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(56, 56), new THREE.MeshStandardMaterial({ color: '#88877e', roughness: 0.94 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(centerX, 0.025, centerZ);
  scene.add(ground);
  const yellow = new THREE.MeshStandardMaterial({ color: '#d3ad67', roughness: 0.7 });
  const lineGeo = new THREE.BoxGeometry(0.12, 0.035, 12);
  const bayMatrices: THREE.Matrix4[] = [];
  const marketBays: MarketBay[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  for (const x of [72, 90, 108]) {
    for (const z of [-18, 0, 18]) {
      bayMatrices.push(m.compose(new THREE.Vector3(x - 5.4, 0.07, z), q, new THREE.Vector3(1, 1, 1)).clone());
      bayMatrices.push(m.compose(new THREE.Vector3(x + 5.4, 0.07, z), q, new THREE.Vector3(1, 1, 1)).clone());
      marketBays.push({ position: new THREE.Vector3(x, 0, z), rotation: 0 });
    }
  }
  instanced(scene, lineGeo, yellow, bayMatrices);
  const sign = new THREE.Group();
  const postMaterial = new THREE.MeshStandardMaterial({ color: '#343b3b', metalness: 0.55, roughness: 0.5 });
  for (const x of [68, 112]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.35, 8.5, 0.35), postMaterial);
    post.position.set(x, 4.25, -31);
    sign.add(post);
  }
  const panel = new THREE.Mesh(new THREE.BoxGeometry(48, 2.1, 0.5), new THREE.MeshStandardMaterial({ color: '#294947', roughness: 0.6 }));
  panel.position.set(90, 8.2, -31);
  sign.add(panel);
  // Directional type is drawn into a modest canvas texture, not a screen-space overlay.
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#294947';
    ctx.fillRect(0, 0, 512, 64);
    ctx.fillStyle = '#eee5d2';
    ctx.font = '700 36px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('İSTANBUL OTO PAZARI', 256, 33);
    const text = new THREE.Mesh(new THREE.PlaneGeometry(42, 1.8), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas) }));
    text.position.set(90, 8.2, -30.73);
    sign.add(text);
  }
  scene.add(sign);
  obstacles.push(new THREE.Box3(new THREE.Vector3(118, 0, -60), new THREE.Vector3(182, 0.2, 60)));
  // Keep the floor collider shallow and omit the stall sign from car access.
  obstacles.pop();
  return marketBays;
}

export function createIstanbulDistrict(
  scene: THREE.Scene,
  authoredBuildingSites: readonly AuthoredBuildingSite[] = [],
): ExpandedDistrict {
  const obstacles: THREE.Box3[] = [];
  addUrbanGrid(scene, obstacles, authoredBuildingSites);
  addGalataAndMosque(scene);
  addDistantSkyline(scene);
  obstacles.push(...(scene.userData.istanbulLandmarkObstacles as THREE.Box3[]));
  delete scene.userData.istanbulLandmarkObstacles;
  obstacles.push(addCoast(scene));
  addSuspensionBridge(scene);
  const marketBays = addMarket(scene, obstacles);
  scene.userData.istanbulWorldBounds = ISTANBUL_WORLD_BOUNDS;
  scene.userData.istanbulRoadSpacing = ISTANBUL_ROAD_SPACING;
    scene.userData.istanbulExpandedRoadSpan = ISTANBUL_TRAFFIC_HALF_SPAN * 2;
  scene.userData.istanbulMarketBayCount = marketBays.length;
  scene.userData.istanbulDistantSkylineBuildings = 5;
  return { obstacles, marketBays };
}
