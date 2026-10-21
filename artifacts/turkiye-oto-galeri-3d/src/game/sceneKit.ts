import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { VehicleClass } from './types';

/* ---------- helpers ---------- */
const rng = (seed: number) => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const texCache = new Map<string, THREE.CanvasTexture>();
function canvasTex(
  key: string,
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D, w: number, h: number) => void,
  srgb = true,
) {
  const hit = texCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  texCache.set(key, t);
  return t;
}

function scaleUV(geo: THREE.BufferGeometry, su: number, sv: number, from = 0, count = -1) {
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  const end = count < 0 ? uv.count : from + count;
  for (let i = from; i < end; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  uv.needsUpdate = true;
}

function mesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  parent?: THREE.Object3D,
) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.receiveShadow = true;
  parent?.add(m);
  return m;
}

/* ---------- textures ---------- */
const asphaltTex = () =>
  canvasTex('asphalt', 512, 512, (g, w, h) => {
    const r = rng(3);
    g.fillStyle = '#3a3d40';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 14000; i++) {
      const v = 38 + Math.floor(r() * 55);
      g.fillStyle = `rgba(${v},${v + 2},${v + 5},0.45)`;
      g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
    }
    for (const x of [0.2, 0.31, 0.69, 0.8]) {
      const gr = g.createLinearGradient((x - 0.05) * w, 0, (x + 0.05) * w, 0);
      gr.addColorStop(0, 'rgba(0,0,0,0)');
      gr.addColorStop(0.5, 'rgba(10,10,12,0.22)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect((x - 0.05) * w, 0, 0.1 * w, h);
    }
    g.strokeStyle = 'rgba(15,15,18,0.5)';
    g.lineWidth = 1;
    for (let i = 0; i < 7; i++) {
      g.beginPath();
      let x = r() * w;
      let y = r() * h;
      g.moveTo(x, y);
      for (let s = 0; s < 6; s++) {
        x += (r() - 0.5) * 50;
        y += (r() - 0.3) * 40;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    for (let i = 0; i < 6; i++) {
      g.fillStyle = `rgba(20,22,24,${0.15 + r() * 0.15})`;
      g.beginPath();
      g.ellipse(r() * w, r() * h, 20 + r() * 40, 12 + r() * 25, r() * 3, 0, Math.PI * 2);
      g.fill();
    }
  });

const markingTex = () =>
  canvasTex('marking', 256, 256, (g, w, h) => {
    const r = rng(11);
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(232,228,214,0.92)';
    g.fillRect(w * 0.065, 0, w * 0.014, h);
    g.fillRect(w * 0.921, 0, w * 0.014, h);
    g.fillRect(w * 0.493, 0, w * 0.014, h * 0.28);
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 700; i++) {
      g.fillStyle = `rgba(0,0,0,${0.3 + r() * 0.6})`;
      g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 3);
    }
    g.globalCompositeOperation = 'source-over';
  });

const zebraTex = () =>
  canvasTex('zebra', 256, 64, (g, w, h) => {
    const r = rng(5);
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(235,231,219,0.9)';
    for (let i = 0; i < 8; i++) g.fillRect(i * 32 + 6, 0, 20, h);
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 500; i++) {
      g.fillStyle = `rgba(0,0,0,${0.3 + r() * 0.5})`;
      g.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 3);
    }
    g.globalCompositeOperation = 'source-over';
  });

const paveTex = () =>
  canvasTex('pave', 256, 256, (g, w, h) => {
    const r = rng(21);
    g.fillStyle = '#9b958a';
    g.fillRect(0, 0, w, h);
    const n = 4;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const v = 138 + Math.floor(r() * 26);
        g.fillStyle = `rgb(${v + 6},${v},${v - 8})`;
        g.fillRect((i * w) / n + 2, (j * h) / n + 2, w / n - 4, h / n - 4);
      }
    }
    for (let i = 0; i < 3000; i++) {
      g.fillStyle = `rgba(0,0,0,${r() * 0.12})`;
      g.fillRect(r() * w, r() * h, 1.5, 1.5);
    }
  });

const concreteTex = () =>
  canvasTex('concrete', 128, 128, (g, w, h) => {
    const r = rng(8);
    g.fillStyle = '#aaa59a';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1500; i++) {
      const v = 120 + Math.floor(r() * 70);
      g.fillStyle = `rgba(${v},${v - 3},${v - 10},0.3)`;
      g.fillRect(r() * w, r() * h, 2, 2);
    }
  });

const WALLS = ['#d1bc9c', '#bda68a', '#dccfb5', '#aab0a6', '#c79e7e', '#93a2a8'];
function facadeMaps(variant: number, night: boolean) {
  const wall = WALLS[variant % WALLS.length];
  const map = canvasTex(`facade-${variant}`, 256, 256, (g, w, h) => {
    const r = rng(variant * 7 + 1);
    g.fillStyle = wall;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 3500; i++) {
      g.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '40,30,20'},${r() * 0.07})`;
      g.fillRect(r() * w, r() * h, 2 + r() * 3, 2 + r() * 3);
    }
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 2; col++) {
        const cx = col * 128;
        const cy = row * 128;
        const x = cx + 30;
        const y = cy + 24;
        const ww = 68;
        const hh = 78;
        g.fillStyle = 'rgba(0,0,0,0.18)';
        g.fillRect(x - 3, y - 3, ww + 6, hh + 8);
        g.fillStyle = '#ece6d8';
        g.fillRect(x - 4, y - 4, ww + 8, hh + 8);
        const gr = g.createLinearGradient(x, y, x + ww, y + hh);
        gr.addColorStop(0, '#5b7a86');
        gr.addColorStop(0.45, '#27383f');
        gr.addColorStop(1, '#1a262c');
        g.fillStyle = gr;
        g.fillRect(x, y, ww, hh);
        g.fillStyle = 'rgba(200,225,235,0.14)';
        g.beginPath();
        g.moveTo(x, y + hh * 0.6);
        g.lineTo(x + ww * 0.55, y);
        g.lineTo(x + ww * 0.8, y);
        g.lineTo(x, y + hh);
        g.fill();
        if (r() < 0.45) {
          g.fillStyle = r() > 0.5 ? 'rgba(222,208,178,0.9)' : 'rgba(176,120,96,0.85)';
          g.fillRect(x, y, ww, hh * (0.25 + r() * 0.5));
        }
        g.fillStyle = '#ece6d8';
        g.fillRect(x + ww / 2 - 1.5, y, 3, hh);
        g.fillRect(x, y + hh * 0.38, ww, 3);
        g.fillStyle = '#a89d8a';
        g.fillRect(x - 9, y + hh + 4, ww + 18, 6);
        g.fillStyle = 'rgba(0,0,0,0.2)';
        g.fillRect(x - 9, y + hh + 10, ww + 18, 4);
        if (variant % 2 === 0 && row === 1) {
          g.fillStyle = '#3d4244';
          g.fillRect(x - 12, y + hh - 22, ww + 24, 3);
          for (let b = 0; b < 12; b++) g.fillRect(x - 12 + b * 8.5, y + hh - 22, 1.6, 22);
        }
      }
    }
  });
  const em = night
    ? canvasTex(`facade-em-${variant}`, 256, 256, (g, w, h) => {
        const r = rng(variant * 13 + 2);
        g.fillStyle = '#000';
        g.fillRect(0, 0, w, h);
        for (let row = 0; row < 2; row++) {
          for (let col = 0; col < 2; col++) {
            if (r() < 0.55) {
              g.fillStyle = r() > 0.3 ? '#ffd592' : '#cfe4ff';
              g.fillRect(col * 128 + 30, row * 128 + 24, 68, 78);
            }
          }
        }
      })
    : null;
  return { map, em };
}

function signTex(text: string, bg: string, fg: string, w = 1024, h = 160) {
  return canvasTex(`sign-${text}-${bg}`, w, h, (g, cw, ch) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, cw, ch);
    g.fillStyle = 'rgba(255,255,255,0.1)';
    g.fillRect(0, 0, cw, 6);
    g.fillStyle = fg;
    g.font = '700 96px "Barlow Condensed", "Arial Narrow", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, cw / 2, ch / 2 + 4);
  });
}

const blobTex = () =>
  canvasTex(
    'blob',
    64,
    64,
    (g, w, h) => {
      const gr = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
      gr.addColorStop(0, 'rgba(0,0,0,0.62)');
      gr.addColorStop(0.6, 'rgba(0,0,0,0.3)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    },
    false,
  );

const glowTex = () =>
  canvasTex(
    'glow',
    64,
    64,
    (g, w, h) => {
      const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      gr.addColorStop(0, 'rgba(255,236,190,1)');
      gr.addColorStop(0.25, 'rgba(255,214,150,0.5)');
      gr.addColorStop(1, 'rgba(255,200,120,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    },
    true,
  );

/* ---------- sky + environment ---------- */
export function createSky(night: boolean) {
  const group = new THREE.Group();
  const tex = canvasTex(`sky-${night}`, 512, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    if (night) {
      gr.addColorStop(0, '#070c18');
      gr.addColorStop(0.55, '#1b2740');
      gr.addColorStop(0.5, '#1b2740');
      gr.addColorStop(1, '#3a4660');
    } else {
      gr.addColorStop(0, '#5f93bd');
      gr.addColorStop(0.42, '#a8c3d0');
      gr.addColorStop(0.5, '#d7d8cb');
      gr.addColorStop(1, '#ddd5c0');
    }
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    const r = rng(77);
    for (let i = 0; i < 26; i++) {
      const cx = r() * w;
      const cy = h * (0.12 + r() * 0.3);
      for (let k = 0; k < 6; k++) {
        const rad = 14 + r() * 30;
        const rg = g.createRadialGradient(cx + k * 14, cy + (r() - 0.5) * 8, 0, cx + k * 14, cy, rad);
        const a = night ? 0.05 : 0.32;
        rg.addColorStop(0, `rgba(255,255,255,${a})`);
        rg.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = rg;
        g.fillRect(cx + k * 14 - rad, cy - rad, rad * 2, rad * 2);
      }
    }
    if (night) {
      for (let i = 0; i < 90; i++) {
        g.fillStyle = `rgba(255,255,255,${0.25 + r() * 0.6})`;
        g.fillRect(r() * w, r() * h * 0.4, 1, 1);
      }
    }
  });
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(330, 32, 18),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false }),
  );
  dome.renderOrder = -2;
  group.add(dome);
  const sun = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex(),
      color: night ? '#cfd8ff' : '#fff0cf',
      fog: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      transparent: true,
    }),
  );
  sun.scale.set(night ? 40 : 110, night ? 40 : 110, 1);
  sun.position.set(-35, 70, 45).normalize().multiplyScalar(-300).setY(120).setX(-170).setZ(-230);
  sun.renderOrder = -1;
  group.add(sun);
  return { group, horizon: night ? 0x2a354b : 0xd9d5c4 };
}

export function createEnvironment(renderer: THREE.WebGLRenderer, scene: THREE.Scene, night: boolean) {
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = night ? 0.22 : 0.62;
    pmrem.dispose();
  } catch {
    // Yansıma haritası kurulamazsa sahne düz ışıkla çalışır.
  }
}

/* ---------- vehicles ---------- */
const geoCache = new Map<string, THREE.BufferGeometry>();
function cachedGeo(key: string, make: () => THREE.BufferGeometry) {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}

function extrudeProfile(shape: THREE.Shape, width: number, bevel: number) {
  const depth = width - bevel * 2;
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 4,
    curveSegments: 20,
  });
  g.translate(0, 0, -depth / 2);
  g.rotateY(Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

function glassQuad(p0: [number, number], p1: [number, number], w: number, off: [number, number]) {
  const lerp = (t: number): [number, number] => [
    p0[0] + (p1[0] - p0[0]) * t + off[0],
    p0[1] + (p1[1] - p0[1]) * t + off[1],
  ];
  const a = lerp(0.1);
  const b = lerp(0.9);
  const hw = w / 2;
  const g = new THREE.BufferGeometry();
  g.setAttribute(
    'position',
    new THREE.BufferAttribute(
      new Float32Array([-hw, a[1], -a[0], hw, a[1], -a[0], hw, b[1], -b[0], -hw, b[1], -b[0]]),
      3,
    ),
  );
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return g;
}

function bodyGeos() {
  const lower = cachedGeo('car-lower', () => {
    const s = new THREE.Shape();
    s.moveTo(-1.78, 0.4);
    s.lineTo(1.72, 0.4);
    s.quadraticCurveTo(1.84, 0.44, 1.85, 0.58);
    s.quadraticCurveTo(1.87, 0.72, 1.76, 0.78);
    s.bezierCurveTo(1.4, 0.86, 0.95, 0.9, 0.72, 0.93);
    s.lineTo(-0.95, 0.94);
    s.bezierCurveTo(-1.42, 0.94, -1.7, 0.92, -1.82, 0.86);
    s.quadraticCurveTo(-1.88, 0.8, -1.87, 0.6);
    s.quadraticCurveTo(-1.87, 0.45, -1.78, 0.4);
    return extrudeProfile(s, 1.74, 0.13);
  });
  const cabin = cachedGeo('car-cabin', () => {
    const s = new THREE.Shape();
    s.moveTo(-1.0, 0.92);
    s.lineTo(-0.55, 1.4);
    s.quadraticCurveTo(-0.1, 1.48, 0.38, 1.42);
    s.lineTo(0.96, 0.92);
    s.closePath();
    return extrudeProfile(s, 1.46, 0.06);
  });
  const sideGlass = cachedGeo('car-side-glass', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.91, 0.99);
    s.lineTo(-0.5, 1.36);
    s.quadraticCurveTo(-0.1, 1.42, 0.32, 1.375);
    s.lineTo(0.86, 0.99);
    s.closePath();
    return extrudeProfile(s, 1.5, 0.01);
  });
  const windshield = cachedGeo('car-ws', () => glassQuad([0.96, 0.92], [0.38, 1.42], 1.3, [0.012, 0.014]));
  const rearGlass = cachedGeo('car-rg', () => glassQuad([-1.0, 0.92], [-0.55, 1.4], 1.28, [-0.014, 0.012]));
  return { lower, cabin, sideGlass, windshield, rearGlass };
}

function wheelGeos() {
  const tire = cachedGeo('w-tire', () => {
    const pts = [
      [0.22, -0.115],
      [0.3, -0.125],
      [0.345, -0.105],
      [0.362, -0.055],
      [0.366, 0],
      [0.362, 0.055],
      [0.345, 0.105],
      [0.3, 0.125],
      [0.22, 0.115],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const g = new THREE.LatheGeometry(pts, 28);
    g.rotateZ(Math.PI / 2);
    return g;
  });
  const disc = cachedGeo('w-disc', () => {
    const g = new THREE.CylinderGeometry(0.2, 0.2, 0.2, 20);
    g.rotateZ(Math.PI / 2);
    return g;
  });
  const rim = cachedGeo('w-rim', () => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) {
      for (const s of [-1, 1]) {
        const b = new THREE.BoxGeometry(0.02, 0.17, 0.05);
        b.translate(s * 0.105, 0.1, 0);
        b.rotateX((i * Math.PI * 2) / 5);
        parts.push(b);
      }
    }
    for (const s of [-1, 1]) {
      const t = new THREE.TorusGeometry(0.205, 0.018, 6, 20);
      t.rotateY(Math.PI / 2);
      t.translate(s * 0.1, 0, 0);
      parts.push(t);
      const c = new THREE.CylinderGeometry(0.05, 0.05, 0.02, 10);
      c.rotateZ(Math.PI / 2);
      c.translate(s * 0.11, 0, 0);
      parts.push(c);
    }
    return mergeGeometries(parts)!;
  });
  return { tire, disc, rim };
}

export function buildVehicle(
  color: string,
  scale = 1,
  tireUpgrade = 0,
  category?: VehicleClass,
  brakeUpgrade = 0,
  engineUpgrade = 0,
  suspensionUpgrade = 0,
  detail = true,
) {
  const car = new THREE.Group();
  const sway = new THREE.Group();
  car.add(sway);
  const body = new THREE.Group();
  sway.add(body);

  const paint = new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0.5,
    roughness: 0.3,
    clearcoat: 1,
    clearcoatRoughness: 0.07,
  });
  const glass = new THREE.MeshPhysicalMaterial({
    color: '#0f1a20',
    metalness: 0.6,
    roughness: 0.05,
    envMapIntensity: 1.6,
    side: THREE.DoubleSide,
  });
  const trim = new THREE.MeshStandardMaterial({ color: '#141719', roughness: 0.6, metalness: 0.1 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#c3c8c6', metalness: 1, roughness: 0.2 });
  const lamp = new THREE.MeshStandardMaterial({ color: '#fff4dc', emissive: '#ffd89a', emissiveIntensity: 0.35, roughness: 0.15 });
  const tail = new THREE.MeshStandardMaterial({ color: '#8c1710', emissive: '#d0281b', emissiveIntensity: 0.45, roughness: 0.25 });
  const rubber = new THREE.MeshStandardMaterial({ color: '#101112', roughness: 0.88 });
  const discMat = new THREE.MeshStandardMaterial({ color: '#2b2d2f', roughness: 0.5, metalness: 0.6 });

  const g = bodyGeos();
  const cast = (m: THREE.Mesh) => {
    m.castShadow = detail;
    return m;
  };
  cast(mesh(g.lower, paint, 0, 0, 0, body));
  cast(mesh(g.cabin, paint, 0, 0, 0, body));
  mesh(g.sideGlass, glass, 0, 0, 0, body);
  mesh(g.windshield, glass, 0, 0, 0, body);
  mesh(g.rearGlass, glass, 0, 0, 0, body);
  mesh(new THREE.BoxGeometry(1.54, 0.4, 0.07), paint, 0, 1.18, 0.08, body);
  mesh(new THREE.BoxGeometry(1.5, 0.12, 3.5), trim, 0, 0.38, 0, body);

  const box = (w: number, h: number, d: number) => cachedGeo(`b${w}-${h}-${d}`, () => new THREE.BoxGeometry(w, h, d));
  mesh(box(1.5, 0.13, 0.14), trim, 0, 0.5, -1.86, body);
  mesh(box(1.5, 0.13, 0.12), trim, 0, 0.5, 1.84, body);
  mesh(box(0.8, 0.12, 0.05), trim, 0, 0.68, -1.89, body);
  mesh(box(0.46, 0.1, 0.02), new THREE.MeshStandardMaterial({ color: '#e9e6d8' }), 0, 0.5, -1.935, body);
  mesh(box(0.46, 0.1, 0.02), new THREE.MeshStandardMaterial({ color: '#e9e6d8' }), 0, 0.64, 1.92, body);
  mesh(box(0.7, 0.025, 0.04), chrome, 0, 0.72, -1.91, body);

  const lampGeo = cachedGeo('lamp', () => {
    const s = new THREE.SphereGeometry(1, 12, 8);
    s.scale(0.17, 0.07, 0.09);
    return s;
  });
  const tailGeo = cachedGeo('tail', () => new THREE.BoxGeometry(0.34, 0.1, 0.05));
  for (const s of [-1, 1]) {
    const hl = mesh(lampGeo, lamp, s * 0.6, 0.77, -1.82, body);
    hl.rotation.y = s * 0.35;
    mesh(tailGeo, tail, s * 0.6, 0.83, 1.85, body).rotation.y = s * -0.2;
  }

  if (detail) {
    const mirror = cachedGeo('mirror', () => new THREE.BoxGeometry(0.1, 0.08, 0.17));
    for (const s of [-1, 1]) {
      mesh(mirror, paint, s * 0.86, 1.04, -0.55, body);
      mesh(box(0.2, 0.02, 0.03), trim, s * 0.78, 1.0, -0.55, body);
      mesh(box(0.012, 0.012, 0.3), trim, s * 0.876, 0.84, 0.0, body);
      mesh(box(0.012, 0.012, 0.3), trim, s * 0.876, 0.84, 0.95, body);
      mesh(box(0.012, 0.02, 0.1), chrome, s * 0.876, 0.9, -0.15, body);
    }
  }

  let bodyScaleY = 1;
  let bodyScaleZ = 1;
  let lift = 0;
  if (category === 'SUV') {
    bodyScaleY = 1.16;
    lift = 0.1;
    mesh(box(1.3, 0.04, 1.2), trim, 0, 1.5, 0.15, body);
    mesh(box(0.04, 0.06, 1.2), trim, -0.55, 1.5, 0.15, body);
    mesh(box(0.04, 0.06, 1.2), trim, 0.55, 1.5, 0.15, body);
  } else if (category === 'Pickup') {
    bodyScaleY = 1.1;
    lift = 0.07;
    mesh(box(1.5, 0.05, 1.05), trim, 0, 0.96, 1.18, body);
    mesh(box(0.06, 0.3, 1.1), paint, -0.76, 1.1, 1.18, body);
    mesh(box(0.06, 0.3, 1.1), paint, 0.76, 1.1, 1.18, body);
    mesh(box(1.5, 0.3, 0.06), paint, 0, 1.1, 1.72, body);
    mesh(box(1.5, 0.3, 0.06), paint, 0, 1.1, 0.64, body);
  } else if (category === 'Hafif ticari') {
    bodyScaleY = 1.32;
    lift = 0.05;
  } else if (category === 'Spor otomobil' || category === 'Performans') {
    bodyScaleY = 0.88;
    mesh(box(1.4, 0.04, 0.3), trim, 0, 1.0 + 0.14, 1.72, body);
    for (const s of [-1, 1]) mesh(box(0.04, 0.12, 0.26), trim, s * 0.6, 0.97, 1.72, body);
  } else if (category === 'Lüks otomobil') {
    bodyScaleZ = 1.06;
    mesh(box(1.6, 0.02, 0.02), chrome, 0, 0.99, -0.5, body);
  } else if (category === 'Klasik') {
    mesh(box(1.8, 0.07, 0.1), chrome, 0, 0.42, -1.9, body);
    mesh(box(1.8, 0.07, 0.1), chrome, 0, 0.42, 1.86, body);
  }
  body.scale.set(1, bodyScaleY, bodyScaleZ);
  body.position.y = 0.36 * (1 - bodyScaleY) + lift;

  if (engineUpgrade > 0) {
    const ex = cachedGeo('exhaust', () => {
      const c = new THREE.CylinderGeometry(0.05, 0.05, 0.2, 10);
      c.rotateX(Math.PI / 2);
      return c;
    });
    mesh(ex, chrome, -0.4, 0.34, 1.92, body);
    if (engineUpgrade > 1) mesh(ex, chrome, 0.4, 0.34, 1.92, body);
  }

  const wg = wheelGeos();
  const archGeo = cachedGeo('arch', () => {
    const t = new THREE.TorusGeometry(0.45, 0.03, 6, 20);
    t.rotateY(Math.PI / 2);
    return t;
  });
  const wheels: THREE.Object3D[] = [];
  const frontHubs: THREE.Object3D[] = [];
  const boost = 1 + Math.min(tireUpgrade, 3) * 0.05;
  for (const x of [-0.79, 0.79]) {
    for (const z of [-1.18, 1.18]) {
      const hub = new THREE.Group();
      hub.position.set(x, 0.366 * boost, z);
      const spin = new THREE.Group();
      spin.scale.setScalar(boost);
      hub.add(spin);
      const tire = mesh(wg.tire, rubber, 0, 0, 0, spin);
      tire.castShadow = detail;
      mesh(wg.disc, discMat, 0, 0, 0, spin);
      mesh(wg.rim, chrome, 0, 0, 0, spin);
      if (brakeUpgrade > 0) {
        mesh(
          box(0.05, 0.13, 0.15),
          new THREE.MeshStandardMaterial({ color: brakeUpgrade > 1 ? '#d9a63e' : '#bf3b2b', roughness: 0.4 }),
          Math.sign(x) * 0.07,
          0.17,
          0,
          hub,
        );
      }
      sway.add(hub);
      mesh(archGeo, trim, x * 1.07, 0.42 * 1, z, body).position.y = 0.42;
      wheels.push(spin);
      if (z < 0) frontHubs.push(hub);
    }
  }
  // arch liners (dark disc behind wheel)
  const archDisc = cachedGeo('archdisc', () => {
    const c = new THREE.CylinderGeometry(0.45, 0.45, 0.06, 18);
    c.rotateZ(Math.PI / 2);
    return c;
  });
  for (const x of [-0.84, 0.84]) for (const z of [-1.18, 1.18]) mesh(archDisc, trim, x, 0.42, z, body);

  const blob = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 5),
    new THREE.MeshBasicMaterial({ map: blobTex(), transparent: true, depthWrite: false, opacity: 0.9 }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.045;
  blob.renderOrder = 1;
  car.add(blob);

  const classScale =
    category === 'SUV' ? [1.04, 1, 1.02] : category === 'Pickup' ? [1.03, 1, 1.1] : category === 'Spor otomobil' || category === 'Performans' ? [1.05, 1, 1.03] : [1, 1, 1];
  car.scale.set(scale * classScale[0], scale * classScale[1], scale * classScale[2]);
  sway.position.y = suspensionUpgrade * 0.04;
  car.userData = { wheels, frontHubs, sway, tail, lamp };
  return car;
}

/* ---------- pedestrians ---------- */
export function createPedestrian(i: number) {
  const r = rng(i * 31 + 5);
  const skin = ['#d1a27d', '#b27f5a', '#8f5f43', '#e0b894'][i % 4];
  const tops = ['#a85c46', '#476a78', '#b09a5c', '#59606a', '#7d4a54', '#d8d2c2'][i % 6];
  const pants = ['#2b3038', '#3b4150', '#5a5246', '#222428'][Math.floor(r() * 4)];
  const g = new THREE.Group();
  const topM = new THREE.MeshStandardMaterial({ color: tops, roughness: 0.85 });
  const skinM = new THREE.MeshStandardMaterial({ color: skin, roughness: 0.7 });
  const pantM = new THREE.MeshStandardMaterial({ color: pants, roughness: 0.9 });
  const torso = cachedGeo('p-torso', () => new THREE.CapsuleGeometry(0.17, 0.38, 4, 10));
  const leg = cachedGeo('p-leg', () => {
    const c = new THREE.CapsuleGeometry(0.07, 0.62, 3, 8);
    c.translate(0, -0.36, 0);
    return c;
  });
  const arm = cachedGeo('p-arm', () => {
    const c = new THREE.CapsuleGeometry(0.05, 0.5, 3, 8);
    c.translate(0, -0.27, 0);
    return c;
  });
  const head = cachedGeo('p-head', () => new THREE.SphereGeometry(0.115, 12, 10));
  const t = mesh(torso, topM, 0, 1.2, 0, g);
  t.castShadow = true;
  mesh(head, skinM, 0, 1.64, 0, g).castShadow = true;
  const hair = mesh(head, new THREE.MeshStandardMaterial({ color: ['#1d1816', '#3a2a1e', '#6b5a48'][i % 3] }), 0, 1.67, -0.015, g);
  hair.scale.set(1.04, 0.85, 1.05);
  const legs: THREE.Object3D[] = [];
  const arms: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const lp = new THREE.Group();
    lp.position.set(s * 0.09, 0.88, 0);
    mesh(leg, pantM, 0, 0, 0, lp).castShadow = true;
    g.add(lp);
    legs.push(lp);
    const ap = new THREE.Group();
    ap.position.set(s * 0.23, 1.43, 0);
    mesh(arm, topM, 0, 0, 0, ap);
    g.add(ap);
    arms.push(ap);
  }
  g.userData = { legs, arms };
  return g;
}

/* ---------- city ---------- */
export function createCity(scene: THREE.Scene, night: boolean) {
  const obstacles: THREE.Box3[] = [];
  const trees: THREE.Group[] = [];
  const r = rng(404);
  const roads = [-60, -30, 0, 30, 60];

  // Ground
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(900, 900),
    new THREE.MeshStandardMaterial({ map: concreteTex(), color: '#6d6a60', roughness: 1 }),
  );
  (ground.material as THREE.MeshStandardMaterial).map!.repeat.set(120, 120);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.05;
  ground.receiveShadow = true;
  scene.add(ground);

  // Roads
  const asphaltMat = new THREE.MeshStandardMaterial({ map: asphaltTex(), roughness: 0.82, metalness: 0.05 });
  const markMat = new THREE.MeshStandardMaterial({
    map: markingTex(),
    transparent: true,
    roughness: 0.7,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const roadStrip = (len: number, cx: number, cz: number, horizontal: boolean) => {
    const geo = new THREE.PlaneGeometry(10, len);
    geo.rotateX(-Math.PI / 2);
    scaleUV(geo, 1, len / 10);
    const road = new THREE.Mesh(geo, asphaltMat);
    road.userData.surface = 'road';
    road.position.set(cx, 0.02, cz);
    road.receiveShadow = true;
    const mgeo = new THREE.PlaneGeometry(10, len);
    mgeo.rotateX(-Math.PI / 2);
    scaleUV(mgeo, 1, len / 12);
    const mark = new THREE.Mesh(mgeo, markMat);
    mark.position.set(cx, 0.03, cz);
    mark.renderOrder = 1;
    if (horizontal) {
      road.rotation.y = Math.PI / 2;
      mark.rotation.y = Math.PI / 2;
    }
    scene.add(road, mark);
  };
  for (const x of roads) roadStrip(240, x, 0, false);
  const edges = [-120, ...roads.flatMap((x) => [x - 5, x + 5]), 120];
  for (const z of roads) {
    for (let i = 0; i < edges.length; i += 2) {
      const a = edges[i];
      const b = edges[i + 1];
      if (b - a > 0.5) roadStrip(b - a, (a + b) / 2, z, true);
    }
  }

  // Crosswalks (instanced)
  const zebraGeo = new THREE.PlaneGeometry(10, 3);
  zebraGeo.rotateX(-Math.PI / 2);
  const zebra = new THREE.InstancedMesh(
    zebraGeo,
    new THREE.MeshStandardMaterial({
      map: zebraTex(),
      transparent: true,
      roughness: 0.7,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
    roads.length * roads.length * 4,
  );
  let zi = 0;
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  for (const cx of roads) {
    for (const cz of roads) {
      for (const [dx, dz, rot] of [
        [0, -7, 0],
        [0, 7, 0],
        [-7, 0, Math.PI / 2],
        [7, 0, Math.PI / 2],
      ] as const) {
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot);
        m4.compose(new THREE.Vector3(cx + dx, 0.034, cz + dz), q, one);
        zebra.setMatrixAt(zi++, m4);
      }
    }
  }
  zebra.renderOrder = 2;
  scene.add(zebra);

  // Block slabs (sidewalk + curb)
  const paveM = new THREE.MeshStandardMaterial({ map: paveTex(), roughness: 0.92 });
  const curbM = new THREE.MeshStandardMaterial({ color: '#b8b3a6', roughness: 0.9 });
  const slabGeo = new THREE.BoxGeometry(20, 0.2, 20);
  scaleUV(slabGeo, 5, 5, 8, 4);
  const slabMats = [curbM, curbM, paveM, curbM, curbM, curbM];
  const centers = [-105, -75, -45, -15, 15, 45, 75, 105];
  const isInner = (v: number) => Math.abs(v) < 65;
  const special = new Set(['-15,-15', '-15,15', '15,15']);
  for (const bx of centers) {
    for (const bz of centers) {
      const s = new THREE.Mesh(slabGeo, slabMats);
      s.position.set(bx, 0.1, bz);
      s.receiveShadow = true;
      scene.add(s);
    }
  }

  // Buildings
  const facadeMats = new Map<number, THREE.MeshStandardMaterial>();
  const sideMat = (variant: number) => {
    let m = facadeMats.get(variant);
    if (!m) {
      const { map, em } = facadeMaps(variant, night);
      const materialOptions: THREE.MeshStandardMaterialParameters = {
        map,
        roughness: 0.88,
        emissive: em ? '#ffffff' : '#000000',
        emissiveIntensity: em ? 1.1 : 0,
      };
      if (em) materialOptions.emissiveMap = em;
      m = new THREE.MeshStandardMaterial(materialOptions);
      facadeMats.set(variant, m);
    }
    return m;
  };
  const roofM = new THREE.MeshStandardMaterial({ color: '#5d5853', roughness: 0.95 });
  const corniceM = new THREE.MeshStandardMaterial({ color: '#d6cfbf', roughness: 0.9 });
  const awningCols = ['#a8402f', '#2f6a68', '#c99b3a', '#35557a'];
  const shopGlass = new THREE.MeshStandardMaterial({
    color: '#1f3036',
    roughness: 0.08,
    metalness: 0.5,
    emissive: night ? '#ffc980' : '#000000',
    emissiveIntensity: night ? 0.7 : 0,
  });
  const tankGeo = new THREE.CylinderGeometry(0.8, 0.8, 1.2, 12);
  const acGeo = new THREE.BoxGeometry(1.2, 0.8, 1);
  const metal = new THREE.MeshStandardMaterial({ color: '#8a8f8d', roughness: 0.5, metalness: 0.6 });

  const addBuilding = (x: number, z: number, w: number, d: number, h: number, variant: number, shop: boolean) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    scaleUV(geo, d / 6.4, h / 6.8, 0, 8);
    scaleUV(geo, w / 6.4, h / 6.8, 16, 8);
    const sm = sideMat(variant);
    const b = new THREE.Mesh(geo, [sm, sm, roofM, roofM, sm, sm]);
    b.position.set(x, 0.2 + h / 2, z);
    b.castShadow = true;
    b.receiveShadow = true;
    scene.add(b);
    const cor = mesh(new THREE.BoxGeometry(w + 0.5, 0.35, d + 0.5), corniceM, x, 0.2 + h + 0.1, z, scene);
    cor.castShadow = true;
    if (shop) {
      const sg = mesh(new THREE.PlaneGeometry(w * 0.8, 2.3), shopGlass, x, 1.45, z + d / 2 + 0.03, scene);
      sg.receiveShadow = false;
      const aw = mesh(
        new THREE.BoxGeometry(w * 0.86, 0.1, 1.3),
        new THREE.MeshStandardMaterial({ color: awningCols[variant % 4], roughness: 0.8 }),
        x,
        3.0,
        z + d / 2 + 0.6,
        scene,
      );
      aw.rotation.x = 0.22;
      aw.castShadow = true;
    }
    if (h < 22 && r() > 0.3) {
      const t = mesh(tankGeo, metal, x + w * 0.2, 0.2 + h + 0.95, z - d * 0.2, scene);
      t.castShadow = true;
      mesh(acGeo, metal, x - w * 0.22, 0.2 + h + 0.6, z + d * 0.15, scene);
    }
    b.updateMatrixWorld();
    obstacles.push(new THREE.Box3().setFromObject(b).expandByScalar(0.2));
  };

  let bi = 0;
  for (const bx of centers) {
    for (const bz of centers) {
      if (special.has(`${bx},${bz}`)) continue;
      const inner = isInner(bx) && isInner(bz);
      bi++;
      if (inner) {
        const w = 13 + (bi % 3);
        const d = 12 + (bi % 2) * 2;
        addBuilding(bx, bz, w, d, 9 + ((bi * 5) % 4) * 3.4, bi + 1, true);
      } else {
        addBuilding(bx, bz, 18, 18, 14 + ((bi * 7) % 6) * 3.6, bi, false);
      }
    }
  }

  // Minaret
  const stone = new THREE.MeshStandardMaterial({ color: '#e7e1d2', roughness: 0.75 });
  const minaret = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.55, 0.8, 24, 14), stone, 0, 12, 0, minaret).castShadow = true;
  for (const y of [18, 21])
    mesh(new THREE.CylinderGeometry(1.1, 1.0, 0.3, 14), stone, 0, y, 0, minaret);
  mesh(new THREE.ConeGeometry(0.75, 5, 14), new THREE.MeshStandardMaterial({ color: '#50575b', metalness: 0.4, roughness: 0.5 }), 0, 26.4, 0, minaret);
  minaret.position.set(50.8, 0.2, -50.8);
  scene.add(minaret);

  // Dealership (block -15,-15)
  const dealer = new THREE.Group();
  const dWall = new THREE.MeshStandardMaterial({ color: '#d9d4c6', roughness: 0.85 });
  const signM = new THREE.MeshStandardMaterial({ map: signTex('TÜRKİYE OTO GALERİ', '#b9412c', '#f5ecd8'), roughness: 0.6 });
  const dbody = mesh(new THREE.BoxGeometry(14, 4.8, 8), dWall, -15, 2.6, -19, dealer);
  dbody.castShadow = true;
  const dglass = mesh(
    new THREE.BoxGeometry(11.6, 3.0, 0.1),
    new THREE.MeshPhysicalMaterial({
      color: '#18272c',
      roughness: 0.04,
      metalness: 0.7,
      emissive: night ? '#ffcf8e' : '#000000',
      emissiveIntensity: night ? 0.55 : 0,
    }),
    -15,
    1.8,
    -14.95,
    dealer,
  );
  dglass.receiveShadow = false;
  const frameM = new THREE.MeshStandardMaterial({ color: '#2b3033', roughness: 0.4, metalness: 0.6 });
  for (let i = 0; i <= 6; i++) mesh(new THREE.BoxGeometry(0.1, 3.1, 0.16), frameM, -15 - 5.8 + i * 1.9333, 1.8, -14.92, dealer);
  mesh(new THREE.BoxGeometry(11.8, 0.1, 0.16), frameM, -15, 3.3, -14.92, dealer);
  const banner = new THREE.Mesh(new THREE.BoxGeometry(14.2, 1.1, 0.35), [frameM, frameM, frameM, frameM, signM, frameM]);
  banner.position.set(-15, 4.5, -14.9);
  banner.castShadow = true;
  dealer.add(banner);
  const canopy = mesh(new THREE.BoxGeometry(14.4, 0.2, 2.6), new THREE.MeshStandardMaterial({ color: '#ece7da', roughness: 0.7 }), -15, 3.65, -13.8, dealer);
  canopy.castShadow = true;
  for (const x of [-21.4, -8.6]) mesh(new THREE.CylinderGeometry(0.1, 0.1, 3.6, 8), frameM, x, 1.9, -12.6, dealer);
  const pylon = mesh(new THREE.BoxGeometry(0.5, 9, 0.5), frameM, -5.8, 4.7, -9, dealer);
  pylon.castShadow = true;
  const pylonSign = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 1.6, 0.3),
    [frameM, frameM, frameM, frameM, new THREE.MeshStandardMaterial({ map: signTex('OTO', '#b9412c', '#f5ecd8', 256, 128), emissive: night ? '#ff8a5c' : '#000', emissiveIntensity: night ? 0.35 : 0 }), frameM],
  );
  pylonSign.position.set(-5.8, 8.3, -8.8);
  dealer.add(pylonSign);
  scene.add(dealer);
  dealer.updateMatrixWorld(true);
  obstacles.push(new THREE.Box3(new THREE.Vector3(-22.2, 0, -23.2), new THREE.Vector3(-7.8, 6, -14.7)));

  // Station (block -15,15)
  const station = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: '#ebe7dc', roughness: 0.6 });
  const red = new THREE.MeshStandardMaterial({ color: '#b9412c', roughness: 0.6 });
  mesh(new THREE.BoxGeometry(12.4, 0.5, 8.4), white, -15, 4.8, 15, station).castShadow = true;
  mesh(new THREE.BoxGeometry(12.5, 0.2, 8.5), red, -15, 4.45, 15, station);
  for (const x of [-19.5, -10.5]) mesh(new THREE.CylinderGeometry(0.18, 0.18, 4.6, 10), white, x, 2.5, 15, station).castShadow = true;
  for (const x of [-18, -12]) {
    const pump = mesh(new THREE.BoxGeometry(0.8, 1.5, 0.5), white, x, 0.95, 15, station);
    pump.castShadow = true;
    mesh(new THREE.BoxGeometry(0.5, 0.4, 0.04), new THREE.MeshStandardMaterial({ color: '#143c3a', emissive: '#2fb39a', emissiveIntensity: 0.5 }), x, 1.35, 14.73, station);
    mesh(new THREE.BoxGeometry(0.8, 0.2, 0.5), red, x, 1.75, 15, station);
    mesh(new THREE.BoxGeometry(1.4, 0.15, 1), new THREE.MeshStandardMaterial({ color: '#8d8a82' }), x, 0.28, 15, station);
  }
  const shop = mesh(new THREE.BoxGeometry(9, 3.6, 5), dWall, -15, 2.0, 21.5, station);
  shop.castShadow = true;
  mesh(new THREE.BoxGeometry(7.2, 2.2, 0.08), shopGlass, -15, 1.6, 18.96, station);
  scene.add(station);
  obstacles.push(new THREE.Box3(new THREE.Vector3(-19.7, 0, 18.8), new THREE.Vector3(-10.3, 4, 24.2)));

  // Service (block 15,15)
  const service = new THREE.Group();
  const sBody = mesh(new THREE.BoxGeometry(13, 4.6, 8), new THREE.MeshStandardMaterial({ color: '#b3b8aa', roughness: 0.9 }), 15, 2.5, 20.5, service);
  sBody.castShadow = true;
  const rollerTex = canvasTex('roller', 64, 64, (g, w, h) => {
    g.fillStyle = '#7d8683';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    for (let y = 0; y < h; y += 6) g.fillRect(0, y, w, 2);
  });
  for (const x of [11.2, 15, 18.8])
    mesh(new THREE.BoxGeometry(3.2, 3.1, 0.1), new THREE.MeshStandardMaterial({ map: rollerTex, roughness: 0.5, metalness: 0.4 }), x, 1.75, 16.45, service);
  const sBand = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.9, 0.3), [frameM, frameM, frameM, frameM, new THREE.MeshStandardMaterial({ map: signTex('OTO SERVİS', '#1f5148', '#f0ead8', 512, 96) }), frameM]);
  sBand.position.set(15, 4.6, 16.35);
  service.add(sBand);
  for (let i = 0; i < 3; i++) {
    const t = mesh(new THREE.TorusGeometry(0.34, 0.13, 8, 16), rubberMat(), 21.3, 0.33 + i * 0.26, 14.6, service);
    t.rotation.x = Math.PI / 2;
  }
  scene.add(service);
  obstacles.push(new THREE.Box3(new THREE.Vector3(8.4, 0, 16.4), new THREE.Vector3(21.6, 5, 24.6)));

  // Street lights (instanced)
  const poleGeo = new THREE.CylinderGeometry(0.06, 0.1, 6.2, 8);
  poleGeo.translate(0, 3.1, 0);
  const armGeo = new THREE.CylinderGeometry(0.04, 0.04, 1.9, 6);
  armGeo.rotateZ(Math.PI / 2);
  armGeo.translate(0.95, 6.1, 0);
  const headGeo = new THREE.BoxGeometry(0.7, 0.12, 0.3);
  headGeo.translate(1.8, 6.0, 0);
  const lightSpots: [number, number, number][] = [];
  for (const rd of roads) {
    for (const c of [-45, -15, 15, 45]) {
      const t = c + 6;
      lightSpots.push([rd + 5.8, t, Math.PI], [rd - 5.8, t + 12, 0]);
      lightSpots.push([t, rd + 5.8, Math.PI / 2], [t + 12, rd - 5.8, -Math.PI / 2]);
    }
  }
  const poleM = new THREE.MeshStandardMaterial({ color: '#4a5154', roughness: 0.5, metalness: 0.6 });
  const headM = new THREE.MeshStandardMaterial({
    color: '#f4e7c4',
    emissive: '#ffd58f',
    emissiveIntensity: night ? 3 : 0.25,
  });
  const poles = new THREE.InstancedMesh(poleGeo, poleM, lightSpots.length);
  const arms = new THREE.InstancedMesh(armGeo, poleM, lightSpots.length);
  const heads = new THREE.InstancedMesh(headGeo, headM, lightSpots.length);
  const pools = night
    ? new THREE.InstancedMesh(
        new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map: glowTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 }),
        lightSpots.length,
      )
    : null;
  lightSpots.forEach(([x, z, ry], i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry);
    m4.compose(new THREE.Vector3(x, 0.2, z), q, one);
    poles.setMatrixAt(i, m4);
    arms.setMatrixAt(i, m4);
    heads.setMatrixAt(i, m4);
    if (pools) {
      const dir = new THREE.Vector3(1.8, 0, 0).applyQuaternion(q);
      m4.compose(new THREE.Vector3(x + dir.x, 0.05, z + dir.z), new THREE.Quaternion(), one);
      pools.setMatrixAt(i, m4);
    }
  });
  poles.castShadow = true;
  scene.add(poles, arms, heads);
  if (pools) scene.add(pools);

  // Trees
  const canopyGeo = new THREE.IcosahedronGeometry(1, 2);
  {
    const p = canopyGeo.getAttribute('position') as THREE.BufferAttribute;
    const tr = rng(9);
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const n = 1 + (Math.sin(v.x * 4.1 + v.y * 3.3) * Math.cos(v.z * 3.7 + v.x * 2.1)) * 0.18 + (tr() - 0.5) * 0.02;
      p.setXYZ(i, v.x * n, v.y * n * 0.9, v.z * n);
    }
    canopyGeo.computeVertexNormals();
  }
  const trunkGeo = new THREE.CylinderGeometry(0.12, 0.2, 2.6, 7);
  trunkGeo.translate(0, 1.3, 0);
  const trunkM = new THREE.MeshStandardMaterial({ color: '#5a4a3a', roughness: 1 });
  const leafMs = [
    new THREE.MeshStandardMaterial({ color: '#4d6b45', roughness: 0.9 }),
    new THREE.MeshStandardMaterial({ color: '#627a45', roughness: 0.9 }),
    new THREE.MeshStandardMaterial({ color: '#3f5e4a', roughness: 0.9 }),
  ];
  const cypressGeo = new THREE.ConeGeometry(0.7, 5.2, 8);
  cypressGeo.translate(0, 2.8, 0);
  let ti = 0;
  for (const rd of roads) {
    for (const c of [-45, -15, 15, 45]) {
      for (const side of [-1, 1]) {
        if (r() < 0.35) continue;
        const grp = new THREE.Group();
        const kind = r() < 0.25 ? 'cypress' : 'round';
        if (kind === 'cypress') {
          mesh(cypressGeo, leafMs[2], 0, 0, 0, grp).castShadow = true;
        } else {
          mesh(trunkGeo, trunkM, 0, 0, 0, grp);
          const crown = mesh(canopyGeo, leafMs[ti % 3], 0, 3.6, 0, grp);
          const sc = 1.7 + r() * 0.7;
          crown.scale.set(sc, sc * 0.95, sc);
          crown.castShadow = true;
          const crown2 = mesh(canopyGeo, leafMs[(ti + 1) % 3], 0.5, 4.3, 0.3, grp);
          crown2.scale.setScalar(sc * 0.65);
        }
        ti++;
        grp.position.set(rd + side * 6.3, 0.2, c - side * 6 - 3);
        scene.add(grp);
        trees.push(grp);
      }
    }
  }

  // Bollards, bins & benches (instanced, along sidewalks)
  const bollGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.8, 8);
  bollGeo.translate(0, 0.6, 0);
  const bolls = new THREE.InstancedMesh(bollGeo, poleM, 80);
  let bo = 0;
  for (const rd of roads) {
    for (const c of [-45, -15, 15, 45]) {
      for (let k = 0; k < 4 && bo < 80; k++) {
        m4.makeTranslation(rd + 5.35, 0, c - 8 + k * 1.2 - 0.5);
        bolls.setMatrixAt(bo++, m4);
      }
    }
  }
  bolls.count = bo;
  scene.add(bolls);

  return { obstacles, trees, asphaltMaterial: asphaltMat };
}

function rubberMat() {
  return new THREE.MeshStandardMaterial({ color: '#141516', roughness: 0.9 });
}
