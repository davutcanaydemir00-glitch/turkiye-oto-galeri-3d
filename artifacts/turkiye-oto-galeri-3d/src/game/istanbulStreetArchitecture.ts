import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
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

/** Meter-scaled UVs so photographic plaster keeps the same grain on every building size. */
function texturedBox(
  width: number, height: number, depth: number, transform: THREE.Matrix4,
  tint: THREE.Color, tile: number, offset: number,
) {
  const geometry = new THREE.BoxGeometry(width, height, depth).toNonIndexed();
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
  const faceSize: Array<[number, number]> = [
    [depth, height], [depth, height], [width, depth], [width, depth], [width, height], [width, height],
  ];
  for (let index = 0; index < uv.count; index++) {
    const [u, v] = faceSize[Math.floor(index / 6)];
    uv.setXY(index, uv.getX(index) * u / tile + offset, uv.getY(index) * v / tile + offset * 0.37);
  }
  geometry.applyMatrix4(transform);
  return withColor(geometry, tint);
}

function withColor(geometry: THREE.BufferGeometry, tint: THREE.Color) {
  const colors = new Float32Array(geometry.getAttribute('position').count * 3);
  for (let index = 0; index < colors.length; index += 3) {
    colors[index] = tint.r; colors[index + 1] = tint.g; colors[index + 2] = tint.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** Hipped roof with eaves; ridge runs along the longer axis. Tile UVs follow each slope. */
function hipRoofGeometry(width: number, depth: number, rise: number, transform: THREE.Matrix4, tint: THREE.Color) {
  const alongX = width >= depth;
  const long = alongX ? width : depth;
  const short = alongX ? depth : width;
  const ridge = Math.max(0, (long - short) / 2);
  const hl = long / 2, hs = short / 2;
  // Corners and ridge in a frame where the ridge is on local X.
  const c = [[-hl, 0, -hs], [hl, 0, -hs], [hl, 0, hs], [-hl, 0, hs]];
  const r0 = [-ridge, rise, 0], r1 = [ridge, rise, 0];
  const faces = [
    [c[3], c[2], r1, r0], // +z slope
    [c[1], c[0], r0, r1], // -z slope
    [c[2], c[1], r1], // +x hip
    [c[0], c[3], r0], // -x hip
  ];
  const positions: number[] = [], uvs: number[] = [];
  const slope = Math.hypot(hs, rise);
  const tile = 2.4;
  const push = (p: number[], u: number, v: number) => { positions.push(...p); uvs.push(u / tile, v / tile); };
  for (const face of faces) {
    const tri = (a: number[], b: number[], d: number[], side: boolean) => {
      for (const p of [a, b, d]) {
        const along = side ? p[2] : p[0];
        const up = (p[1] / rise) * slope;
        push(p, along, up);
      }
    };
    const side = face.length === 3;
    if (face.length === 4) {
      tri(face[0], face[1], face[2], side);
      tri(face[0], face[2], face[3], side);
    } else tri(face[0], face[1], face[2], side);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (!alongX) geometry.rotateY(Math.PI / 2);
  geometry.computeVertexNormals();
  geometry.applyMatrix4(transform);
  return withColor(geometry, tint);
}

/** Stone window surround: jambs, lintel and projecting sill in one instance. */
function windowSurroundGeometry(width: number, height: number) {
  const parts = [
    new THREE.BoxGeometry(0.17, height + 0.32, 0.2).translate(-width / 2 - 0.085, 0, 0.1),
    new THREE.BoxGeometry(0.17, height + 0.32, 0.2).translate(width / 2 + 0.085, 0, 0.1),
    new THREE.BoxGeometry(width + 0.56, 0.24, 0.26).translate(0, height / 2 + 0.16, 0.13),
    new THREE.BoxGeometry(width + 0.5, 0.11, 0.32).translate(0, -height / 2 - 0.1, 0.16),
  ].map((part) => part.toNonIndexed());
  return mergeGeometries(parts, false)!;
}

/** PVC sash ring with a mullion and transom, set back into the opening. */
function windowSashGeometry(width: number, height: number) {
  const t = 0.07;
  const parts = [
    new THREE.BoxGeometry(width, t, 0.08).translate(0, height / 2 - t / 2, 0.05),
    new THREE.BoxGeometry(width, t, 0.08).translate(0, -height / 2 + t / 2, 0.05),
    new THREE.BoxGeometry(t, height, 0.08).translate(-width / 2 + t / 2, 0, 0.05),
    new THREE.BoxGeometry(t, height, 0.08).translate(width / 2 - t / 2, 0, 0.05),
    new THREE.BoxGeometry(0.06, height * 0.7, 0.07).translate(0, -height * 0.15, 0.05),
    new THREE.BoxGeometry(width, 0.06, 0.07).translate(0, height * 0.2, 0.05),
  ].map((part) => part.toNonIndexed());
  return mergeGeometries(parts, false)!;
}

/** Balcony slab with a wrought-iron railing on three sides. */
function balconyRailGeometry(width: number, depth: number) {
  const parts: THREE.BufferGeometry[] = [];
  const h = 1.0;
  parts.push(new THREE.BoxGeometry(width, 0.05, 0.05).translate(0, h, depth));
  parts.push(new THREE.BoxGeometry(width, 0.04, 0.04).translate(0, 0.12, depth));
  for (const side of [-1, 1]) {
    parts.push(new THREE.BoxGeometry(0.05, 0.05, depth).translate(side * width / 2, h, depth / 2));
    parts.push(new THREE.BoxGeometry(0.04, h, 0.04).translate(side * width / 2, h / 2, depth));
    for (let k = 1; k < 4; k++) {
      parts.push(new THREE.BoxGeometry(0.025, h, 0.025).translate(side * width / 2, h / 2, depth * k / 4));
    }
  }
  const balusters = Math.max(5, Math.round(width / 0.14));
  for (let k = 1; k < balusters; k++) {
    parts.push(new THREE.BoxGeometry(0.022, h, 0.022).translate(-width / 2 + width * k / balusters, h / 2, depth));
  }
  return mergeGeometries(parts.map((part) => part.toNonIndexed()), false)!;
}

export function createIstanbulStreetArchitecture(
  scene: THREE.Scene,
  obstacles: THREE.Box3[],
  authoredSites: readonly ArchitectureSite[],
) {
  const footprints = planIstanbulStreetParcels(authoredSites, obstacles);
  scene.userData.istanbulProceduralBuildingFootprints = footprints;
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const WINDOW_W = 1.2, WINDOW_H = 1.62;
  const surroundGeometry = windowSurroundGeometry(WINDOW_W, WINDOW_H);
  const sashGeometry = windowSashGeometry(WINDOW_W, WINDOW_H);
  const glassGeometry = new THREE.PlaneGeometry(WINDOW_W - 0.04, WINDOW_H - 0.04).translate(0, 0, 0.03);
  const shutterGeometry = new THREE.BoxGeometry(0.6, WINDOW_H + 0.05, 0.05).translate(0, 0, 0.05);
  const BALCONY_W = 2.6, BALCONY_D = 1.05;
  const railGeometry = balconyRailGeometry(BALCONY_W, BALCONY_D);
  // Facade and roofs receive photographic CC0 maps once the game loader resolves them;
  // this procedural grain keeps the first frame textured, never flat.
  const facadeMaterial = new THREE.MeshStandardMaterial({
    name: 'istanbul-facade-plaster', color: '#ffffff', roughness: 0.95, map: makeFacadeTexture(), vertexColors: true,
  });
  const tileRoofMaterial = new THREE.MeshStandardMaterial({
    name: 'istanbul-roof-tiles', color: '#ffffff', roughness: 0.88, vertexColors: true, side: THREE.DoubleSide,
  });
  const roofMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.93 });
  const roofDetailMaterial = new THREE.MeshStandardMaterial({ color: '#b9b5ad', roughness: 0.6, metalness: 0.2 });
  const glassMaterial = new THREE.MeshStandardMaterial({
    name: 'istanbul-window-glass', color: '#ffffff', roughness: 0.07, metalness: 0.82, envMapIntensity: 1.25,
  });
  const shopGlassMaterial = new THREE.MeshStandardMaterial({ color: '#3c4b50', roughness: 0.1, metalness: 0.6 });
  const frameMaterial = new THREE.MeshStandardMaterial({ color: '#b8aa91', roughness: 0.91 });
  const sashMaterial = new THREE.MeshStandardMaterial({ color: '#e4e0d6', roughness: 0.55 });
  const shutterMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.78 });
  const darkMaterial = new THREE.MeshStandardMaterial({ color: '#4c3a2c', roughness: 0.62 });
  const metalMaterial = new THREE.MeshStandardMaterial({ color: '#2d3231', roughness: 0.5, metalness: 0.55 });
  const awningMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 });
  const signHousingMaterial = new THREE.MeshStandardMaterial({ color: '#62574a', roughness: 0.87 });
  const applianceMaterial = new THREE.MeshStandardMaterial({ color: '#d9d8d2', roughness: 0.5, metalness: 0.15 });
  const facadePieces: THREE.BufferGeometry[] = [], roofPieces: THREE.BufferGeometry[] = [];
  const roofMatrices: THREE.Matrix4[] = [], roofColors: THREE.Color[] = [];
  const surrounds: THREE.Matrix4[] = [], sashes: THREE.Matrix4[] = [], glass: THREE.Matrix4[] = [], glassColors: THREE.Color[] = [];
  const shutters: THREE.Matrix4[] = [], shutterColors: THREE.Color[] = [];
  const doors: THREE.Matrix4[] = [], balconySlabs: THREE.Matrix4[] = [], balconyRails: THREE.Matrix4[] = [];
  const storeGlass: THREE.Matrix4[] = [], storefrontFrames: THREE.Matrix4[] = [], shutterBoxes: THREE.Matrix4[] = [];
  const signPanels: THREE.Matrix4[][] = [[], [], [], []], signHousings: THREE.Matrix4[] = [];
  const awnings: THREE.Matrix4[] = [], awningColors: THREE.Color[] = [];
  const tanks: THREE.Matrix4[] = [], acUnits: THREE.Matrix4[] = [], pipes: THREE.Matrix4[] = [], canopies: THREE.Matrix4[] = [];
  const palette = ['#e3d3b8', '#d9d2c4', '#cfae93', '#d3d8c9', '#e6dcc8', '#c9c6b6', '#dcbfa8'];
  const shutterPalette = ['#4f6b4a', '#6b4c35', '#3f5a63', '#7a6a52'];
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
  const place = (footprint: CityFootprint, localX: number, y: number, localZ: number, localYaw = 0) =>
    makeMatrix(footprint, localX, y, localZ, 1, 1, 1, localYaw);
  const GROUND = 3.6, STOREY = 3.1;

  for (const footprint of footprints) {
    const { x, z, width, depth, height, yaw, seed } = footprint;
    const quarterTurn = Math.abs(Math.sin(yaw)) > 0.5;
    const fw = quarterTurn ? depth : width;
    const fd = quarterTurn ? width : depth;
    const tint = new THREE.Color(palette[footprint.palette]);
    const stone = new THREE.Color('#d8cfbf');
    const plinth = new THREE.Color('#9b9384');
    const uvOffset = seeded(seed + 77) * 5;
    const upper = Math.max(1, Math.floor((height - GROUND - 0.7) / STOREY));
    const top = GROUND + upper * STOREY + 0.45;
    const box = (w: number, h: number, d: number, lx: number, y: number, lz: number, color: THREE.Color) =>
      facadePieces.push(texturedBox(w, h, d, place(footprint, lx, y, lz), color, 3.2, uvOffset));

    // Massing: plaster body, rusticated stone plinth, ground-floor band,
    // a string course at every storey and a two-step crowning cornice.
    box(fw, top, fd, 0, top / 2, 0, tint);
    box(fw + 0.14, 0.95, fd + 0.14, 0, 0.475, 0, plinth);
    box(fw + 0.3, 0.28, fd + 0.3, 0, GROUND - 0.1, 0, stone);
    for (let floor = 1; floor < upper; floor++) {
      box(fw + 0.12, 0.13, fd + 0.12, 0, GROUND + floor * STOREY - 0.05, 0, stone);
    }
    box(fw + 0.36, 0.3, fd + 0.36, 0, top - 0.15, 0, stone);
    box(fw + 0.62, 0.2, fd + 0.62, 0, top + 0.08, 0, stone);

    // Front feature: an Istanbul cumba (closed bay) or stacked iron balconies.
    const hasCumba = fw >= 10.5 && upper >= 2 && seeded(seed + 41) > 0.35;
    const cumbaX = (seeded(seed + 43) - 0.5) * (fw - 5.5) * 0.6;
    const cumbaW = 3.5, cumbaD = 0.95;
    const front = fd / 2;
    if (hasCumba) {
      const y0 = GROUND + 0.35, y1 = top - 0.55;
      box(cumbaW, y1 - y0, cumbaD, cumbaX, (y0 + y1) / 2, front + cumbaD / 2, tint);
      box(cumbaW + 0.25, 0.35, cumbaD + 0.2, cumbaX, y0 - 0.12, front + cumbaD / 2, stone);
      box(cumbaW + 0.3, 0.22, cumbaD + 0.3, cumbaX, y1 + 0.11, front + cumbaD / 2, stone);
    }
    const shutterTone = seeded(seed + 61) < 0.45
      ? new THREE.Color(shutterPalette[Math.floor(seeded(seed + 63) * shutterPalette.length)])
      : null;
    const addWindow = (lx: number, y: number, lz: number, faceYaw: number, withShutters: boolean, scaleX = 1) => {
      surrounds.push(makeMatrix(footprint, lx, y, lz, scaleX, 1, 1, faceYaw));
      sashes.push(makeMatrix(footprint, lx, y, lz, scaleX, 1, 1, faceYaw));
      glass.push(makeMatrix(footprint, lx, y, lz, scaleX, 1, 1, faceYaw));
      const v = seeded(lx * 3.1 + y * 7.7 + seed);
      glassColors.push(v > 0.82 ? new THREE.Color('#e8d7b8') : new THREE.Color().setScalar(0.32 + v * 0.22));
      if (withShutters && shutterTone) {
        const nx = Math.cos(faceYaw), nz = -Math.sin(faceYaw);
        for (const s of [-1, 1]) {
          const off = s * (WINDOW_W * scaleX / 2 + 0.5);
          shutters.push(place(footprint, lx + nx * off, y, lz + nz * off, faceYaw));
          shutterColors.push(shutterTone);
        }
      }
    };

    const doorX = footprint.shop ? -fw * 0.3 : 0;
    for (let face = 0; face < 4; face++) {
      const faceYaw = face * Math.PI / 2;
      const faceWidth = face % 2 === 0 ? fw : fd;
      const edge = face % 2 === 0 ? fd / 2 : fw / 2;
      const nX = Math.sin(faceYaw), nZ = Math.cos(faceYaw);
      const tX = Math.cos(faceYaw), tZ = -Math.sin(faceYaw);
      const columns = Math.max(2, Math.floor((faceWidth - 1.2) / 2.75));
      const spacing = (faceWidth - 1.6) / columns;
      for (let floor = -1; floor < upper; floor++) {
        const y = floor < 0 ? 1.95 : GROUND + floor * STOREY + 1.6;
        if (floor < 0 && face === 0) continue; // street front gets door/shop instead
        for (let column = 0; column < columns; column++) {
          const along = -faceWidth / 2 + 0.8 + spacing * (column + 0.5);
          if (face === 0 && hasCumba && Math.abs(along - cumbaX) < cumbaW / 2 + 0.75) continue;
          const lx = nX * edge + tX * along;
          const lz = nZ * edge + tZ * along;
          addWindow(lx, y, lz, faceYaw, face === 0 || face === 2);
          const balcony = face === 0 && !hasCumba && floor >= 0 && upper >= 2 &&
            (column === 0 || column === columns - 1) && seeded(seed + floor * 3 + column) > 0.25;
          if (balcony) {
            balconySlabs.push(makeMatrix(footprint, lx + nX * BALCONY_D / 2, y - 1.02, lz + nZ * BALCONY_D / 2,
              BALCONY_W + 0.1, 0.16, BALCONY_D, faceYaw));
            balconyRails.push(place(footprint, lx, y - 0.94, lz, faceYaw));
          }
          // Split air-conditioner units hang on the side and rear walls.
          if (face !== 0 && floor >= 0 && seeded(seed + floor * 13 + column * 7 + face) > 0.8) {
            acUnits.push(makeMatrix(footprint, lx + tX * 1.25 + nX * 0.2, y - 0.6, lz + tZ * 1.25 + nZ * 0.2,
              0.82, 0.56, 0.3, faceYaw));
          }
        }
      }
      // Cumba glazing: two windows on the front, narrow lights on each cheek.
      if (face === 0 && hasCumba) {
        for (let floor = 0; floor < upper; floor++) {
          const y = GROUND + floor * STOREY + 1.6;
          for (const s of [-1, 1]) addWindow(cumbaX + s * 0.85, y, front + cumbaD, 0, false, 0.95);
          for (const s of [-1, 1]) {
            addWindow(cumbaX + s * cumbaW / 2, y, front + cumbaD / 2, s * Math.PI / 2, false, 0.42);
          }
        }
      }
    }
    // Downpipes at the street corners.
    for (const s of [-1, 1]) {
      pipes.push(makeMatrix(footprint, s * (fw / 2 - 0.12), top / 2, front + 0.14, 0.1, top, 0.1));
    }
    // Entrance: stone surround, panelled door and a small concrete canopy.
    doors.push(makeMatrix(footprint, doorX, 1.25, front + 0.03, 1.25, 2.5, 0.06));
    for (const e of [-1, 1]) {
      storefrontFrames.push(makeMatrix(footprint, doorX + e * 0.74, 1.3, front + 0.1, 0.22, 2.6, 0.2));
    }
    storefrontFrames.push(makeMatrix(footprint, doorX, 2.66, front + 0.11, 1.75, 0.24, 0.22));
    canopies.push(makeMatrix(footprint, doorX, 2.95, front + 0.6, 2.1, 0.14, 1.2));
    if (footprint.shop) {
      const shopWidth = Math.min(fw * 0.5, 7.2);
      const shopCenter = fw * 0.18;
      storeGlass.push(makeMatrix(footprint, shopCenter, 1.4, front + 0.06, shopWidth, 2.3, 0.08));
      for (const e of [-1, 1]) {
        storefrontFrames.push(makeMatrix(footprint, shopCenter + e * (shopWidth / 2), 1.45, front + 0.12, 0.16, 2.5, 0.2));
      }
      storefrontFrames.push(makeMatrix(footprint, shopCenter, 1.4, front + 0.12, 0.08, 2.3, 0.14));
      shutterBoxes.push(makeMatrix(footprint, shopCenter, 2.72, front + 0.2, shopWidth + 0.3, 0.32, 0.36));
      const type = Math.floor(seeded(seed + 23) * signDefinitions.length);
      const signWidth = Math.min(fw * 0.72, 8.2);
      signHousings.push(makeMatrix(footprint, shopCenter * 0.4, 3.22, front + 0.16, signWidth + 0.16, 0.7, 0.2));
      signPanels[type].push(makeMatrix(footprint, shopCenter * 0.4, 3.22, front + 0.27, signWidth, 0.6, 1));
      awnings.push(makeMatrix(footprint, shopCenter, 2.5, front + 0.75, shopWidth + 0.6, 0.1, 1.3));
      awningColors.push(new THREE.Color(signDefinitions[type][1]));
    }

    // Roofscape.
    roofMatrices.push(makeMatrix(footprint, 0, top + 0.2, 0, fw + 0.1, 0.06, fd + 0.1));
    if (footprint.roof === 0) {
      roofColors.push(new THREE.Color('#6d6862'));
      box(fw + 0.36, 0.9, 0.24, 0, top + 0.6, fd / 2 + 0.06, tint);
      box(fw + 0.36, 0.9, 0.24, 0, top + 0.6, -fd / 2 - 0.06, tint);
      box(0.24, 0.9, fd, fw / 2 + 0.06, top + 0.6, 0, tint);
      box(0.24, 0.9, fd, -fw / 2 - 0.06, top + 0.6, 0, tint);
      box(2.6, 2.3, 2.4, -fw * 0.2, top + 1.15, -fd * 0.18, tint);
      tanks.push(makeMatrix(footprint, fw * 0.22, top + 0.85, -fd * 0.15, 0.75, 1.3, 0.75));
      tanks.push(makeMatrix(footprint, fw * 0.22 + 1.7, top + 0.85, -fd * 0.15, 0.75, 1.3, 0.75));
    } else {
      roofColors.push(new THREE.Color('#5c534b'));
      const rise = Math.min(fw, fd) * (footprint.roof === 1 ? 0.3 : 0.22);
      const roofTint = new THREE.Color(footprint.roof === 1 ? '#ffffff' : '#c99c84');
      roofPieces.push(hipRoofGeometry(fw + 1.1, fd + 1.1, rise, place(footprint, 0, top + 0.18, 0), roofTint));
      box(0.7, rise + 1.2, 0.7, fw * 0.24, top + rise * 0.5 + 0.6, -fd * 0.12, tint);
      box(0.9, 0.14, 0.9, fw * 0.24, top + rise + 1.25, -fd * 0.12, stone);
      tanks.push(makeMatrix(footprint, -fw * 0.2, top + rise * 0.55 + 0.4, fd * 0.08, 0.55, 0.9, 0.55));
    }
    obstacles.push(new THREE.Box3(
      new THREE.Vector3(x - width / 2 - 0.3, 0, z - depth / 2 - 0.3),
      new THREE.Vector3(x + width / 2 + 0.3, height + 0.65, z + depth / 2 + 0.3),
    ));
  }

  const facadeGeometry = mergeGeometries(facadePieces, false)!;
  facadePieces.forEach((piece) => piece.dispose());
  facadeGeometry.computeBoundingSphere();
  const facadeMesh = new THREE.Mesh(facadeGeometry, facadeMaterial);
  facadeMesh.name = 'istanbul-parcel-building-shells';
  facadeMesh.castShadow = facadeMesh.receiveShadow = true;
  scene.add(facadeMesh);
  if (roofPieces.length) {
    const tileGeometry = mergeGeometries(roofPieces, false)!;
    roofPieces.forEach((piece) => piece.dispose());
    const tileMesh = new THREE.Mesh(tileGeometry, tileRoofMaterial);
    tileMesh.name = 'istanbul-parcel-tile-roofs';
    tileMesh.castShadow = tileMesh.receiveShadow = true;
    scene.add(tileMesh);
  }
  addInstances(scene, unitBox, roofMaterial, roofMatrices, 'istanbul-parcel-roofs', roofColors);
  addInstances(scene, surroundGeometry, frameMaterial, surrounds, 'istanbul-parcel-window-reveals');
  addInstances(scene, sashGeometry, sashMaterial, sashes, 'istanbul-parcel-window-sashes');
  addInstances(scene, glassGeometry, glassMaterial, glass, 'istanbul-parcel-window-glazing', glassColors);
  addInstances(scene, shutterGeometry, shutterMaterial, shutters, 'istanbul-parcel-window-shutters', shutterColors);
  addInstances(scene, unitBox, darkMaterial, doors, 'istanbul-parcel-entry-doors');
  addInstances(scene, unitBox, frameMaterial, balconySlabs, 'istanbul-parcel-balcony-decks');
  addInstances(scene, railGeometry, metalMaterial, balconyRails, 'istanbul-parcel-balcony-rails');
  addInstances(scene, unitBox, shopGlassMaterial, storeGlass, 'istanbul-parcel-shopfront-glazing');
  addInstances(scene, unitBox, frameMaterial, storefrontFrames, 'istanbul-parcel-shopfront-frames');
  addInstances(scene, unitBox, metalMaterial, shutterBoxes, 'istanbul-parcel-shutter-boxes');
  addInstances(scene, unitBox, frameMaterial, canopies, 'istanbul-parcel-entry-canopies');
  addInstances(scene, unitBox, signHousingMaterial, signHousings, 'istanbul-parcel-sign-housings');
  signPanels.forEach((matrices, index) => {
    const sign = addInstances(scene, new THREE.PlaneGeometry(1, 1), signMaterials[index], matrices, `istanbul-shop-sign:${signDefinitions[index][0]}`);
    if (sign) sign.castShadow = false;
  });
  addInstances(scene, unitBox, awningMaterial, awnings, 'istanbul-parcel-shop-awnings', awningColors);
  addInstances(scene, new THREE.CylinderGeometry(1, 1, 1, 12), roofDetailMaterial, tanks, 'istanbul-parcel-roof-features');
  addInstances(scene, unitBox, applianceMaterial, acUnits, 'istanbul-parcel-ac-units');
  addInstances(scene, new THREE.CylinderGeometry(0.5, 0.5, 1, 6), metalMaterial, pipes, 'istanbul-parcel-downpipes');
  return footprints;
}
