import * as THREE from 'three';
import { CITY_BUILDING_SETBACK, CITY_MARKET, CITY_MOSQUE, CITY_GALATA } from './cityLayout';

export type ArchitectureSite = { x: number; z: number; clearance: number };
export type CityFootprint = {
  x: number; z: number; width: number; depth: number; height: number; yaw: number;
  roof: number; shop: boolean; palette: number; seed: number;
};

const protectedPlaces = [
  { ...CITY_MARKET, halfWidth: 26, halfDepth: 26 },
  { x: -15, z: 15, halfWidth: 14, halfDepth: 12 },
  { x: -30, z: -30, halfWidth: 20.5, halfDepth: 20.5 },
  { x: -40.8, z: 30, halfWidth: 9.8, halfDepth: 20.6 },
  { x: 15, z: 20.5, halfWidth: 10, halfDepth: 9 },
  { x: 45, z: 15, halfWidth: 7, halfDepth: 9 },
  { x: 45, z: -45, halfWidth: 12, halfDepth: 12 },
  { ...CITY_MOSQUE, halfWidth: 18, halfDepth: 14 },
  { ...CITY_GALATA, halfWidth: 11, halfDepth: 11 },
];

export function isProtectedCityPlot(x: number, z: number, width: number, depth: number) {
  return protectedPlaces.some((place) =>
    Math.abs(x - place.x) < width / 2 + place.halfWidth + 2 &&
    Math.abs(z - place.z) < depth / 2 + place.halfDepth + 2,
  );
}

const seeded = (index: number) => {
  const value = Math.sin(index * 127.1 + 23.7) * 43758.5453;
  return value - Math.floor(value);
};

function parcelHitsSite(parcel: CityFootprint, site: ArchitectureSite) {
  const dx = Math.max(Math.abs(parcel.x - site.x) - parcel.width / 2, 0);
  const dz = Math.max(Math.abs(parcel.z - site.z) - parcel.depth / 2, 0);
  return dx * dx + dz * dz < (site.clearance + 1.5) ** 2;
}

function overlaps(a: CityFootprint, b: CityFootprint, gap = 0.65) {
  return Math.abs(a.x - b.x) < (a.width + b.width) / 2 + gap &&
    Math.abs(a.z - b.z) < (a.depth + b.depth) / 2 + gap;
}

/** Stable, parcel-sized footprint placement. Roads remain the exact 60 m authored grid. */
export function planIstanbulStreetParcels(
  authoredSites: readonly ArchitectureSite[] = [],
  obstacles: readonly THREE.Box3[] = [],
): CityFootprint[] {
  const parcels: CityFootprint[] = [];
  const accepted: CityFootprint[] = [];
  let seed = 0;
  for (let bx = -480; bx < 480; bx += 60) {
    for (let bz = -480; bz < 480; bz += 60) {
      // Two or three narrow street-facing lots per block, distributed across
      // distinct sides instead of dropping an entire block around one asset.
      const count = 2 + Math.floor(seeded(seed + 5) * 2);
      const firstSide = Math.floor(seeded(seed + 17) * 4);
      for (let parcelIndex = 0; parcelIndex < count; parcelIndex++) {
        const side = (firstSide + parcelIndex * 2 + Math.floor(parcelIndex / 2)) % 4;
        const width = 10 + seeded(seed + parcelIndex * 5 + 2) * 5.8;
        const depth = 10 + seeded(seed + parcelIndex * 8 + 1) * 5.2;
        const horizontalStreetFront = side === 0 || side === 1;
        const along = (horizontalStreetFront ? 60 - width : 60 - depth) *
          (0.28 + seeded(seed + parcelIndex * 11 + 3) * 0.44);
        const edgeInset = CITY_BUILDING_SETBACK + (horizontalStreetFront ? depth : width) / 2 + 0.8;
        const x = horizontalStreetFront
          ? bx + along + width / 2
          : bx + (side === 2 ? edgeInset : 60 - edgeInset);
        const z = horizontalStreetFront
          ? bz + (side === 0 ? edgeInset : 60 - edgeInset)
          : bz + along + depth / 2;
        const height = 9.2 + seeded(seed + parcelIndex * 11 + 4) * 17.2;
        const yaw = side === 0 ? 0 : side === 1 ? Math.PI : side === 2 ? -Math.PI / 2 : Math.PI / 2;
        const candidate: CityFootprint = {
          x, z, width, depth, height, yaw,
          roof: Math.floor(seeded(seed + parcelIndex * 13 + 9) * 3),
          shop: (seed + parcelIndex * 3) % 3 !== 1,
          palette: Math.floor(seeded(seed + parcelIndex * 13 + 6) * 7),
          seed: seed + parcelIndex * 31,
        };
        const insideBlock = x - width / 2 >= bx + CITY_BUILDING_SETBACK &&
          x + width / 2 <= bx + 60 - CITY_BUILDING_SETBACK &&
          z - depth / 2 >= bz + CITY_BUILDING_SETBACK &&
          z + depth / 2 <= bz + 60 - CITY_BUILDING_SETBACK;
        if (!insideBlock || isProtectedCityPlot(x, z, width, depth)) continue;
        if (authoredSites.some((site) => parcelHitsSite(candidate, site))) continue;
        if (obstacles.some((obstacle) =>
          obstacle.max.y > 8 &&
          x + width / 2 + 0.3 > obstacle.min.x && x - width / 2 - 0.3 < obstacle.max.x &&
          z + depth / 2 + 0.3 > obstacle.min.z && z - depth / 2 - 0.3 < obstacle.max.z,
        )) continue;
        if (accepted.some((existing) => overlaps(candidate, existing))) continue;
        accepted.push(candidate);
        parcels.push(candidate);
      }
      seed++;
    }
  }
  return parcels;
}

function makeFacadeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#c6bba8';
    ctx.fillRect(0, 0, 256, 256);
    // Fine plaster grain and faint water streaks read as surface, not a flat tint.
    for (let i = 0; i < 210; i++) {
      const x = seeded(i + 810) * 256;
      const y = seeded(i + 920) * 256;
      const alpha = 0.025 + seeded(i + 930) * 0.07;
      ctx.fillStyle = i % 3 ? `rgba(78,66,55,${alpha})` : `rgba(255,249,231,${alpha})`;
      ctx.fillRect(x, y, 1 + seeded(i + 940) * 3, 1 + seeded(i + 950) * 9);
    }
    ctx.strokeStyle = 'rgba(79,69,57,.12)';
    ctx.lineWidth = 1;
    for (let y = 32; y < 256; y += 32) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 2;
  return texture;
}

function makeShopTexture(label: string, background: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = background; ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = '#eee4ce'; ctx.fillRect(12, 12, 488, 4);
    ctx.fillRect(12, 112, 488, 4);
    ctx.fillStyle = '#f1e8d8';
    ctx.font = '700 49px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, 256, 66, 470);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 2;
  return texture;
}

function addInstances(
  scene: THREE.Scene,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  matrices: THREE.Matrix4[],
  name: string,
  colors?: THREE.Color[],
) {
  if (!matrices.length) return null;
  const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
  mesh.name = name;
  matrices.forEach((matrix, index) => {
    mesh.setMatrixAt(index, matrix);
    if (colors) mesh.setColorAt(index, colors[index]);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

export function createIstanbulStreetArchitecture(
  scene: THREE.Scene,
  obstacles: THREE.Box3[],
  authoredSites: readonly ArchitectureSite[],
) {
  const footprints = planIstanbulStreetParcels(authoredSites, obstacles);
  scene.userData.istanbulProceduralBuildingFootprints = footprints;
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const plasterTexture = makeFacadeTexture();
  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: '#ffffff', roughness: 0.94, map: plasterTexture,
  });
  const roofMaterial = new THREE.MeshStandardMaterial({ color: '#746459', roughness: 0.93 });
  const roofDetailMaterial = new THREE.MeshStandardMaterial({ color: '#746459', roughness: 0.93 });
  const glassMaterial = new THREE.MeshStandardMaterial({ color: '#344e54', roughness: 0.25, metalness: 0.22 });
  const frameMaterial = new THREE.MeshStandardMaterial({ color: '#b8aa91', roughness: 0.91 });
  const darkMaterial = new THREE.MeshStandardMaterial({ color: '#4c4138', roughness: 0.75 });
  const metalMaterial = new THREE.MeshStandardMaterial({ color: '#394443', roughness: 0.58, metalness: 0.42 });
  const awningMaterial = new THREE.MeshStandardMaterial({ color: '#a64f3d', roughness: 0.8 });
  const signHousingMaterial = new THREE.MeshStandardMaterial({ color: '#62574a', roughness: 0.87 });
  const bodyMatrices: THREE.Matrix4[] = [], roofMatrices: THREE.Matrix4[] = [], cornices: THREE.Matrix4[] = [];
  const frameMatrices: THREE.Matrix4[] = [], glassMatrices: THREE.Matrix4[] = [], sillMatrices: THREE.Matrix4[] = [];
  const doors: THREE.Matrix4[] = [], balconyDecks: THREE.Matrix4[] = [], balconyRails: THREE.Matrix4[] = [];
  const storeGlass: THREE.Matrix4[] = [], storefrontFrames: THREE.Matrix4[] = [];
  const signPanels: THREE.Matrix4[][] = [[], [], [], []], signHousings: THREE.Matrix4[] = [];
  const awnings: THREE.Matrix4[] = [], roofFeatures: THREE.Matrix4[] = [], hipRoofs: THREE.Matrix4[] = [];
  const bodyColors: THREE.Color[] = [], roofColors: THREE.Color[] = [], awningColors: THREE.Color[] = [];
  const palette = ['#d4c5ad', '#c9c1b2', '#bca38f', '#c4c9bd', '#d5cdbd', '#b8b6a9', '#c7b2a0'];
  const signDefinitions = [
    ['BÜFE', '#315b57'], ['FIRIN', '#a6533e'], ['OTO SERVİS', '#4c5960'], ['KURUYEMİŞ', '#877245'],
  ];
  const signMaterials = signDefinitions.map(([label, color]) =>
    new THREE.MeshStandardMaterial({ map: makeShopTexture(label, color), roughness: 0.72 }),
  );
  const up = new THREE.Vector3(0, 1, 0);
  const scratch = new THREE.Matrix4();
  const makeMatrix = (
    footprint: CityFootprint, localX: number, y: number, localZ: number,
    sx: number, sy: number, sz: number, localYaw = 0,
  ) => {
    const rotation = new THREE.Quaternion().setFromAxisAngle(up, footprint.yaw)
      .multiply(new THREE.Quaternion().setFromAxisAngle(up, localYaw));
    const point = new THREE.Vector3(localX, y, localZ)
      .applyAxisAngle(up, footprint.yaw)
      .add(new THREE.Vector3(footprint.x, 0, footprint.z));
    return scratch.compose(point, rotation, new THREE.Vector3(sx, sy, sz)).clone();
  };

  for (const footprint of footprints) {
    const { x, z, width, depth, height, yaw } = footprint;
    const quarterTurn = Math.abs(Math.sin(yaw)) > 0.5;
    const facadeWidth = quarterTurn ? depth : width;
    const facadeDepth = quarterTurn ? width : depth;
    bodyMatrices.push(makeMatrix(footprint, 0, height / 2, 0, facadeWidth, height, facadeDepth));
    bodyColors.push(new THREE.Color(palette[footprint.palette]));
    const roofY = height + 0.15;
    roofMatrices.push(makeMatrix(footprint, 0, roofY, 0, facadeWidth + 0.5, 0.3, facadeDepth + 0.5));
    roofColors.push(new THREE.Color(footprint.roof === 1 ? '#934e3c' : footprint.roof === 2 ? '#827b6d' : '#625951'));
    // Parapet/cornice profile and a compact roof vocabulary: water tank,
    // low pitched ridge or a small stair-head, never a blank tower cap.
    cornices.push(makeMatrix(footprint, 0, height - 0.2, facadeDepth / 2 + 0.16, facadeWidth + 0.26, 0.34, 0.32));
    cornices.push(makeMatrix(footprint, 0, height - 0.2, -facadeDepth / 2 - 0.16, facadeWidth + 0.26, 0.34, 0.32));
    cornices.push(makeMatrix(footprint, facadeWidth / 2 + 0.16, height - 0.2, 0, 0.32, 0.34, facadeDepth + 0.26));
    cornices.push(makeMatrix(footprint, -facadeWidth / 2 - 0.16, height - 0.2, 0, 0.32, 0.34, facadeDepth + 0.26));
    if (footprint.roof === 0) {
      roofFeatures.push(makeMatrix(footprint, facadeWidth * 0.23, height + 0.72, -facadeDepth * 0.18, 1.2, 0.85, 1.1));
    } else if (footprint.roof === 1) {
      hipRoofs.push(makeMatrix(footprint, 0, height + 1.15, 0, facadeWidth * 0.46, 2.2, facadeDepth * 0.46));
    } else {
      roofFeatures.push(makeMatrix(footprint, -facadeWidth * 0.22, height + 0.55, -facadeDepth * 0.18, 2.2, 0.8, 1.8));
    }
    const floors = Math.max(2, Math.floor((height - 1) / 3.25));
    // Dress all four sides, including windows, reveals and projecting sills.
    for (let face = 0; face < 4; face++) {
      const faceYaw = face * Math.PI / 2;
      const faceWidth = face % 2 === 0 ? facadeWidth : facadeDepth;
      const edge = face % 2 === 0 ? facadeDepth / 2 : facadeWidth / 2;
      const faceZ = face === 0 ? edge : face === 2 ? -edge : 0;
      const faceX = face === 1 ? edge : face === 3 ? -edge : 0;
      const columns = Math.max(2, Math.floor(faceWidth / 3.4));
      const normalX = Math.sin(faceYaw);
      const normalZ = Math.cos(faceYaw);
      for (let floor = 0; floor < floors; floor++) {
        const y = 1.9 + floor * 3.15;
        if (y > height - 1.8) continue;
        if (face === 0 && floor === 0 && footprint.shop) continue;
        for (let column = 0; column < columns; column++) {
          const fraction = ((column + .5) / columns - .5) * .82;
          const localX = faceX + (face % 2 === 0 ? fraction * faceWidth : 0);
          const localZ = faceZ + (face % 2 === 1 ? fraction * faceWidth : 0);
          const panelX = localX + (face === 1 ? 0.065 : face === 3 ? -0.065 : 0);
          const panelZ = localZ + (face === 0 ? 0.065 : face === 2 ? -0.065 : 0);
          frameMatrices.push(makeMatrix(footprint, panelX, y, panelZ, 1.55, 1.72, 0.17, faceYaw));
          // Offset along the face normal, not only world Z. Side-face glass
          // used to sit inside its opaque backing and render as a blank panel.
          glassMatrices.push(makeMatrix(footprint, panelX + normalX * .105, y, panelZ + normalZ * .105, 1.18, 1.34, 0.08, faceYaw));
          sillMatrices.push(makeMatrix(footprint, panelX + normalX * .12, y - 0.82, panelZ + normalZ * .12, 1.78, 0.14, 0.28, faceYaw));
          if (floor === 1 && column === 0 && face === 0 && height > 13) {
            balconyDecks.push(makeMatrix(footprint, panelX, y - 0.85, panelZ + 0.52, 1.95, 0.14, 0.9));
            balconyRails.push(makeMatrix(footprint, panelX, y - 0.25, panelZ + 0.94, 1.95, 0.08, 0.08));
            for (const postX of [-0.88, 0.88]) {
              balconyRails.push(makeMatrix(footprint, panelX + postX, y - 0.55, panelZ + 0.94, 0.07, 0.55, 0.07));
            }
          }
        }
      }
    }
    // Recessed entry and continuous shop glazing/signboard on street-facing side.
    doors.push(makeMatrix(footprint, -facadeWidth * 0.27, 1.25, facadeDepth / 2 + 0.08, 0.92, 2.35, 0.16));
    if (footprint.shop) {
      const shopWidth = Math.min(facadeWidth * 0.56, 7.4);
      const shopCenter = facadeWidth * 0.2;
      storeGlass.push(makeMatrix(footprint, shopCenter, 1.45, facadeDepth / 2 + 0.085, shopWidth, 2.15, 0.15));
      for (const edge of [-1, 1]) {
        storefrontFrames.push(makeMatrix(footprint, shopCenter + edge * (shopWidth / 2), 1.45, facadeDepth / 2 + 0.18, 0.16, 2.36, 0.24));
      }
      storefrontFrames.push(makeMatrix(footprint, shopCenter, 1.45, facadeDepth / 2 + 0.18, 0.1, 2.15, 0.24));
      storefrontFrames.push(makeMatrix(footprint, shopCenter, 2.61, facadeDepth / 2 + 0.18, shopWidth + 0.2, 0.16, 0.24));
      const type = Math.floor(seeded(footprint.seed + 23) * signDefinitions.length);
      const signWidth = Math.min(facadeWidth * 0.78, 8.2);
      signHousings.push(makeMatrix(footprint, 0.1, 3.05, facadeDepth / 2 + 0.18, signWidth + 0.16, 0.94, 0.2));
      signPanels[type].push(makeMatrix(footprint, 0.1, 3.05, facadeDepth / 2 + 0.3, signWidth, 0.82, 0.08));
      const tone = new THREE.Color(signDefinitions[type][1]);
      awnings.push(makeMatrix(footprint, 0, 2.72, facadeDepth / 2 + 0.57, Math.min(facadeWidth * 0.84, 8.6), 0.16, 0.92));
      awningColors.push(tone);
    }
    obstacles.push(new THREE.Box3(
      new THREE.Vector3(x - width / 2 - 0.3, 0, z - depth / 2 - 0.3),
      new THREE.Vector3(x + width / 2 + 0.3, height + 0.65, z + depth / 2 + 0.3),
    ));
  }
  const bodyMesh = addInstances(scene, unitBox, bodyMaterial, bodyMatrices, 'istanbul-parcel-building-shells', bodyColors);
  if (bodyMesh) bodyMesh.castShadow = true;
  const roofMesh = addInstances(scene, unitBox, roofMaterial, roofMatrices, 'istanbul-parcel-roofs', roofColors);
  if (roofMesh) roofMesh.castShadow = true;
  addInstances(scene, unitBox, frameMaterial, cornices, 'istanbul-parcel-cornices');
  addInstances(scene, unitBox, frameMaterial, frameMatrices, 'istanbul-parcel-window-reveals');
  addInstances(scene, unitBox, glassMaterial, glassMatrices, 'istanbul-parcel-window-glazing');
  addInstances(scene, unitBox, frameMaterial, sillMatrices, 'istanbul-parcel-window-sills');
  addInstances(scene, unitBox, darkMaterial, doors, 'istanbul-parcel-entry-doors');
  addInstances(scene, unitBox, metalMaterial, balconyDecks, 'istanbul-parcel-balcony-decks');
  addInstances(scene, unitBox, metalMaterial, balconyRails, 'istanbul-parcel-balcony-rails');
  addInstances(scene, unitBox, glassMaterial, storeGlass, 'istanbul-parcel-shopfront-glazing');
  addInstances(scene, unitBox, frameMaterial, storefrontFrames, 'istanbul-parcel-shopfront-frames');
  addInstances(scene, unitBox, signHousingMaterial, signHousings, 'istanbul-parcel-sign-housings');
  signPanels.forEach((matrices, index) => {
    const sign = addInstances(scene, new THREE.PlaneGeometry(1, 1), signMaterials[index], matrices, `istanbul-shop-sign:${signDefinitions[index][0]}`);
    if (sign) sign.castShadow = false;
  });
  addInstances(scene, unitBox, awningMaterial, awnings, 'istanbul-parcel-shop-awnings', awningColors);
  addInstances(scene, unitBox, roofDetailMaterial, roofFeatures, 'istanbul-parcel-roof-features');
  const hipRoofMesh = addInstances(
    scene, new THREE.ConeGeometry(1, 1, 4), roofDetailMaterial, hipRoofs, 'istanbul-parcel-hip-roofs',
  );
  if (hipRoofMesh) hipRoofMesh.castShadow = true;
  return footprints;
}
