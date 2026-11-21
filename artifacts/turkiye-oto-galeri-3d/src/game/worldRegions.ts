import * as THREE from 'three';
import type { WorldRegion, WeatherMode } from './worldPreferences';

export type RegionScene = {
  obstacles: THREE.Box3[];
  trees: THREE.Group[];
  asphaltMaterial: THREE.MeshStandardMaterial;
  rockMaterial?: THREE.MeshStandardMaterial;
  spawn: THREE.Vector3;
  elevationAt: (x: number, z: number) => number;
  bounds: number;
  trafficCount: number;
};

const mat = (color: THREE.ColorRepresentation, roughness = 0.88, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

function elevationAt(region: WorldRegion, x: number, z: number): number {
  if (region !== 'mountain') return 0;
  const side = Math.abs(x - getRoadCenter(region, z));
  const terrainSide = Math.max(0, side - 6.5);
  const basin = 2.7 * (1 - Math.exp(-terrainSide / 31));
  const nearRidgeCenter = 54 + Math.sin(z * 0.016) * 11;
  const farRidgeCenter = 112 + Math.sin(z * 0.019 + 1.1) * 16;
  const nearRidge = 6.6 * Math.exp(-(((side - nearRidgeCenter) / 21) ** 2));
  const farRidge = 8.2 * Math.exp(-(((side - farRidgeCenter) / 28) ** 2));
  const rolling = (Math.sin(z * 0.019 + side * 0.035) + Math.cos(z * 0.012 - side * 0.029)) * 0.72
    * (1 - Math.exp(-terrainSide / 13));
  const valley = Math.sin((z + 115) * 0.018) * 2.1 + Math.sin((z + 40) * 0.043) * 0.8;
  return Math.max(0, valley + basin + nearRidge + farRidge + rolling);
}

function addRoadStrip(
  scene: THREE.Scene,
  material: THREE.Material,
  region: WorldRegion,
  centerX: (z: number) => number,
  width: number,
  zStart: number,
  zEnd: number,
  lanes = 2,
) {
  const segments = 120;
  const positions: number[] = [];
  const indices: number[] = [];
  const uv: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const z = zStart + (zEnd - zStart) * t;
    const cx = centerX(z);
    const y = elevationAt(region, cx, z) + 0.035;
    positions.push(cx - width / 2, y, z, cx + width / 2, y, z);
    uv.push(0, t * (zEnd - zStart) / 10, lanes, t * (zEnd - zStart) / 10);
    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const road = new THREE.Mesh(geometry, material);
  road.receiveShadow = true;
  scene.add(road);
}

export function getRoadCenter(region: WorldRegion, z: number) {
  if (region === 'mountain') return Math.sin(z * 0.024) * 14 + Math.sin(z * 0.008) * 5;
  return region === 'village' ? Math.sin(z * 0.006) * 3 : 0;
}

function createTree(x: number, y: number, z: number, shade: number, alpine = false) {
  const group = new THREE.Group();
  const trunkHeight = alpine ? 3.1 + (shade % 3) * 0.32 : 2.4;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, alpine ? 0.3 : 0.23, trunkHeight, 8), mat('#66533e'));
  trunk.position.y = trunkHeight / 2;
  trunk.castShadow = true;
  group.add(trunk);
  if (alpine) {
    const shades = ['#536c50', '#617955', '#4b634d', '#6b7c58'];
    for (let layer = 0; layer < 4; layer++) {
      const crownHeight = 1.35 + (layer % 2) * 0.18;
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(1.08 - layer * 0.13, crownHeight, 12, 2),
        mat(shades[(shade + layer) % shades.length], 0.95),
      );
      cone.position.set((layer % 2 ? 0.045 : -0.035), trunkHeight * 0.45 + layer * 0.52, (layer % 2 ? -0.04 : 0.03));
      cone.rotation.z = ((shade + layer) % 3 - 1) * 0.025;
      cone.castShadow = true;
      group.add(cone);
    }
  } else {
    const foliage = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.65 + shade * 0.4, 2),
      mat(['#60754c', '#748057', '#53684a'][shade % 3]),
    );
    foliage.position.y = 3.1;
    foliage.scale.set(1, 1.2, 0.92);
    foliage.castShadow = true;
    group.add(foliage);
  }
  group.position.set(x, y, z);
  return group;
}

function addFacade(scene: THREE.Scene, x: number, z: number, variant: number, obstacles: THREE.Box3[]) {
  const width = 5 + (variant % 3) * 1.4;
  const height = 4.8 + (variant % 4) * 0.65;
  const depth = 5.8;
  const body = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), mat(['#c7b99e', '#d8cfb7', '#acb7ae', '#c4a68e'][variant % 4]));
  body.position.set(x, height / 2, z);
  body.castShadow = true;
  body.receiveShadow = true;
  scene.add(body);
  const timber = mat(variant % 3 === 0 ? '#57483b' : '#725a46');
  const roofMaterial = mat(['#974f40', '#7c4e3e', '#566762'][variant % 3], 0.78);
  for (const side of [-1, 1]) {
    const roof = new THREE.Mesh(new THREE.BoxGeometry(width * 0.62, 0.28, depth + 0.65), roofMaterial);
    roof.position.set(x + side * width * 0.24, height + 0.52, z);
    roof.rotation.z = side * 0.38;
    roof.castShadow = true;
    scene.add(roof);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, height * 0.9, 0.18), timber);
    post.position.set(x + side * (width / 2 - 0.22), height * 0.48, z + depth / 2 + 0.06);
    scene.add(post);
  }
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, depth + 0.78), roofMaterial);
  ridge.position.set(x, height + 1.02, z);
  ridge.castShadow = true;
  scene.add(ridge);
  const sill = new THREE.Mesh(new THREE.BoxGeometry(width + 0.16, 0.22, depth + 0.15), mat('#7a7567'));
  sill.position.set(x, 0.12, z);
  sill.castShadow = true;
  scene.add(sill);
  const bay = new THREE.Mesh(new THREE.BoxGeometry(width * 0.38, 0.85, 0.34), mat('#c2b397'));
  bay.position.set(x, height * 0.63, z + depth / 2 + 0.14);
  bay.castShadow = true;
  scene.add(bay);
  const bayGlass = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.32, 0.48), new THREE.MeshStandardMaterial({
    color: '#567079', roughness: 0.24, metalness: 0.18,
  }));
  bayGlass.position.set(x, height * 0.64, z + depth / 2 + 0.32);
  scene.add(bayGlass);
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(1.35, 1.55),
    new THREE.MeshStandardMaterial({ color: '#526a70', roughness: 0.22, metalness: 0.2 }),
  );
  for (const side of [-1, 1]) {
    const window = glass.clone();
    window.position.set(x + side * 1.45, height * 0.62, z + depth / 2 + 0.02);
    scene.add(window);
  }
  obstacles.push(new THREE.Box3().setFromObject(body).expandByScalar(0.35));
}

export function createNonCityRegion(
  scene: THREE.Scene,
  region: Exclude<WorldRegion, 'city'>,
  weather: WeatherMode,
): RegionScene {
  const mountain = region === 'mountain';
  const highway = region === 'highway';
  const width = highway ? 17 : mountain ? 8.5 : 7.5;
  const bounds = 112;
  const groundGeometry = new THREE.PlaneGeometry(280, 300, mountain ? 96 : 1, mountain ? 108 : 1);
  groundGeometry.rotateX(-Math.PI / 2);
  const groundMaterial = mat(mountain ? '#ffffff' : highway ? '#73806b' : '#8b8c6f', 1);
  if (mountain) {
    const vertices = groundGeometry.getAttribute('position') as THREE.BufferAttribute;
    const colors: number[] = [];
    const grass = new THREE.Color('#657855');
    const scree = new THREE.Color('#77776b');
    for (let i = 0; i < vertices.count; i++) {
      const x = vertices.getX(i);
      const z = -vertices.getZ(i);
      const y = elevationAt(region, x, z);
      vertices.setY(i, y - 0.03);
      const side = Math.abs(x - getRoadCenter(region, z));
      const rockCover = THREE.MathUtils.smoothstep(y + side * 0.035, 6.5, 17);
      const mottling = 0.92 + (Math.sin(x * 1.31 + z * 0.73) * Math.cos(z * 1.07 - x * 0.39)) * 0.075;
      const color = grass.clone().lerp(scree, rockCover).multiplyScalar(mottling);
      colors.push(color.r, color.g, color.b);
    }
    vertices.needsUpdate = true;
    groundGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    groundGeometry.computeVertexNormals();
    groundMaterial.vertexColors = true;
    groundMaterial.needsUpdate = true;
  }
  const ground = new THREE.Mesh(
    groundGeometry,
    groundMaterial,
  );
  ground.position.set(0, mountain ? -0.05 : -0.12, 0);
  ground.receiveShadow = true;
  scene.add(ground);
  const asphaltMaterial = new THREE.MeshStandardMaterial({
    color: weather === 'rain' ? '#323b3d' : '#444747',
    roughness: weather === 'rain' ? 0.32 : 0.9,
    metalness: weather === 'rain' ? 0.14 : 0.02,
  });
  addRoadStrip(scene, asphaltMaterial, region, (z) => getRoadCenter(region, z), width, -130, 130, highway ? 4 : 2);
  const edgeMaterial = mat('#c9c3ad', 0.88);
  for (const side of [-1, 1]) {
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 260), edgeMaterial);
    edge.position.set(side * width * 0.51, 0.14, 0);
    scene.add(edge);
  }
  const markingMaterial = new THREE.MeshStandardMaterial({ color: '#e5dfca', roughness: 0.75 });
  const dashCount = 34;
  for (let i = 0; i < dashCount; i++) {
    const z = -125 + i * 7.5;
    const cx = getRoadCenter(region, z);
    if (highway) {
      for (const lane of [-0.25, 0.25]) {
        const dash = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.025, 3.2), markingMaterial);
        dash.position.set(cx + lane * width, elevationAt(region, cx, z) + 0.12, z);
        scene.add(dash);
      }
    } else {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 3.4), markingMaterial);
      dash.position.set(cx, elevationAt(region, cx, z) + 0.12, z);
      scene.add(dash);
    }
  }

  const obstacles: THREE.Box3[] = [];
  const trees: THREE.Group[] = [];
  const rockMaterial = mountain
    ? new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88, metalness: 0.02 })
    : undefined;
  const guardrailMaterial = mountain ? mat('#68736f', 0.43, 0.72) : undefined;
  if (region === 'village') {
    for (let i = 0; i < 21; i++) {
      const z = -104 + i * 10;
      const cx = getRoadCenter(region, z);
      for (const side of [-1, 1]) {
        const x = cx + side * (10 + (i % 3) * 2.5);
        if (i % 3 === 0) addFacade(scene, x, z + side * 1.8, i, obstacles);
        else trees.push(createTree(x, 0, z, i));
      }
    }
    // A distinct village landmark and roadside stone wall.
    const towerGroup = new THREE.Group();
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 13, 12), mat('#d7cfbb'));
    tower.position.y = 6.5;
    tower.castShadow = true;
    const balcony = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.88, 0.2, 12), mat('#9e9a89'));
    balcony.position.y = 10.2;
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.72, 2.4, 12), mat('#6f5143'));
    spire.position.y = 14.2;
    towerGroup.add(tower, balcony, spire);
    towerGroup.position.set(18, 0, -48);
    towerGroup.traverse((child) => {
      if (child instanceof THREE.Mesh) child.castShadow = true;
    });
    scene.add(towerGroup);
    obstacles.push(new THREE.Box3().setFromObject(towerGroup).expandByScalar(0.6));
  } else if (mountain) {
    for (let i = 0; i < 28; i++) {
      const z = -124 + i * 9;
      const cx = getRoadCenter(region, z);
      for (const side of [-1, 1]) {
        const x = cx + side * (12 + (i % 4) * 3);
        const y = elevationAt(region, x, z);
        const tree = createTree(x, y, z, i + (side > 0 ? 1 : 0), true);
        tree.scale.setScalar(0.9 + (i % 5) * 0.12);
        trees.push(tree);
        if (i % 5 === 0) {
          const rockX = x + side * 2.4;
          const rockY = elevationAt(region, rockX, z);
          const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(1.12 + (i % 3) * 0.25, 2), rockMaterial);
          rock.position.set(rockX, rockY + 0.62, z);
          rock.scale.set(1.24, 0.88, 1.05);
          rock.rotation.set((i % 4) * 0.1, i * 0.41, (i % 3 - 1) * 0.08);
          rock.castShadow = true;
          scene.add(rock);
          obstacles.push(new THREE.Box3().setFromObject(rock).expandByScalar(0.4));
        }
      }
      // Low galvanized rails and grounded posts follow both road curvature and grade.
      for (const side of [-1, 1]) {
        const railX = cx + side * 5.35;
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 8.8), guardrailMaterial!);
        rail.position.set(railX, elevationAt(region, railX, z) + 0.83, z);
        rail.rotation.y = Math.atan2(getRoadCenter(region, z + 1) - getRoadCenter(region, z - 1), 2);
        rail.rotation.x = -Math.atan2(elevationAt(region, railX, z + 4.4) - elevationAt(region, railX, z - 4.4), 8.8);
        rail.castShadow = true;
        scene.add(rail);
        for (const end of [-1, 1]) {
          const postZ = z + end * 4.1;
          const postY = elevationAt(region, railX, postZ) + 0.39;
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.065, 0.78, 8), guardrailMaterial!);
          post.position.set(railX, postY, postZ);
          post.castShadow = true;
          scene.add(post);
          obstacles.push(new THREE.Box3().setFromObject(post).expandByScalar(0.12));
        }
        obstacles.push(new THREE.Box3().setFromObject(rail).expandByScalar(0.1));
      }
    }
  } else {
    // Wide separated carriageways, median planting and repeating gantry signs.
    const median = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.42, 260), mat('#839078'));
    median.position.y = 0.16;
    scene.add(median);
    for (let z = -105, i = 0; z < 115; z += 36, i++) {
      const signPost = new THREE.Mesh(new THREE.BoxGeometry(0.22, 6.2, 0.22), mat('#5e6866', 0.5));
      signPost.position.set(9.3, 3.1, z);
      const sign = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.3, 0.12), mat(i % 2 ? '#286050' : '#315c72', 0.55));
      sign.position.set(7.8, 5.1, z);
      scene.add(signPost, sign);
      obstacles.push(new THREE.Box3().setFromObject(signPost).expandByScalar(0.22));
    }
    for (let i = 0; i < 18; i++) {
      const z = -120 + i * 14;
      for (const side of [-1, 1]) trees.push(createTree(side * (18 + i % 3 * 3), 0, z, i));
    }
  }
  trees.forEach((tree) => scene.add(tree));
  return {
    obstacles,
    trees,
    asphaltMaterial,
    rockMaterial,
    spawn: new THREE.Vector3(
      getRoadCenter(region, -2) + (highway ? -4.2 : 0),
      elevationAt(region, getRoadCenter(region, -2) + (highway ? -4.2 : 0), -2),
      -2,
    ),
    elevationAt: (x, z) => elevationAt(region, x, z),
    bounds,
    trafficCount: highway ? 7 : mountain ? 5 : 6,
  };
}

export function getRegionLabel(region: WorldRegion) {
  return ({
    city: 'İstanbul · Galata çevresi',
    village: 'Safranbolu · köy yolu',
    mountain: 'Kaçkarlar · dağ geçidi',
    highway: 'Anadolu Otoyolu · kuzey hattı',
  })[region];
}

export function addCityTrafficSignals(scene: THREE.Scene, obstacles: THREE.Box3[] = []) {
  const signals: THREE.Group[] = [];
  const poleMaterial = new THREE.MeshStandardMaterial({ color: '#454b4a', metalness: 0.68, roughness: 0.42 });
  const housingMaterial = new THREE.MeshStandardMaterial({ color: '#242a29', roughness: 0.62 });
  const lampMaterials = {
    red: new THREE.MeshStandardMaterial({ color: '#402b28', emissive: '#e84636', emissiveIntensity: 0.18 }),
    amber: new THREE.MeshStandardMaterial({ color: '#423b29', emissive: '#f0b14a', emissiveIntensity: 0.16 }),
    green: new THREE.MeshStandardMaterial({ color: '#293a30', emissive: '#67c88a', emissiveIntensity: 0.16 }),
  };
  for (const [x, z] of [[7.35, -7.35], [-7.35, -7.35], [7.35, 7.35], [-7.35, 7.35]] as const) {
    const group = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.11, 5.8, 8), poleMaterial);
    pole.position.set(x, 2.9, z);
    pole.castShadow = true;
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.12, 0.42), housingMaterial);
    housing.position.set(x, 5.15, z);
    group.add(pole, housing);
    const lamps: THREE.Mesh[] = [];
    (['red', 'amber', 'green'] as const).forEach((color, index) => {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 8), lampMaterials[color]);
      lamp.position.set(x, 5.48 - index * 0.34, z + 0.23);
      group.add(lamp);
      lamps.push(lamp);
    });
    group.userData.lamps = lamps;
    group.position.y = .2;
    obstacles.push(new THREE.Box3(new THREE.Vector3(x - .2, .2, z - .2), new THREE.Vector3(x + .2, 5.8, z + .2)));
    scene.add(group);
    signals.push(group);
  }
  return signals;
}
