import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { VehicleClass } from './types';
import { FUEL_SHOP } from './cityLayout';
import { createDetailedVehicle } from './vehicleGeometry';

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

const brickTex = () =>
  canvasTex('brick', 256, 256, (g, w, h) => {
    const r = rng(31);
    g.fillStyle = '#9a7765';
    g.fillRect(0, 0, w, h);
    for (let row = 0; row < 8; row++) {
      const offset = row % 2 ? 16 : 0;
      for (let col = -1; col < 9; col++) {
        const shade = 130 + Math.floor(r() * 35);
        g.fillStyle = `rgb(${shade + 13},${shade},${shade - 9})`;
        g.fillRect(col * 32 + offset + 1, row * 32 + 1, 30, 30);
      }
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
      gr.addColorStop(0, '#4d87b2');
      gr.addColorStop(0.42, '#91bfd5');
      gr.addColorStop(0.5, '#bdd8e3');
      gr.addColorStop(1, '#d7e5e7');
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
    new THREE.SphereGeometry(150, 32, 18),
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
  sun.position.set(-35, 70, 45).normalize().multiplyScalar(-120).setY(60).setX(-70).setZ(-80);
  sun.renderOrder = -1;
  group.add(sun);
  const update = (daylight: number, weather: 'clear' | 'cloudy' | 'rain' | 'fog', phase: number) => {
    const canvas = tex.image as HTMLCanvasElement;
    const g = canvas.getContext('2d');
    if (g) {
      const nightNow = daylight < 0.2;
      const cloud = weather === 'cloudy' || weather === 'rain' || weather === 'fog';
        const top = nightNow ? '#111a29' : weather === 'fog' ? '#a9b1ad' : cloud ? '#74858a' : '#4d87b2';
        const middle = nightNow ? '#28364c' : cloud ? '#aeb5ae' : '#91bfd5';
        const horizon = nightNow ? '#38465a' : cloud ? '#c1c2b6' : '#c4dce5';
      const gradient = g.createLinearGradient(0, 0, 0, canvas.height);
      gradient.addColorStop(0, top);
      gradient.addColorStop(0.57, middle);
      gradient.addColorStop(1, horizon);
      g.fillStyle = gradient;
      g.fillRect(0, 0, canvas.width, canvas.height);
      if (cloud) {
        const alpha = weather === 'fog' ? 0.18 : 0.32;
        for (let i = 0; i < 16; i++) {
          const x = ((i * 131 + phase * 2) % (canvas.width + 120)) - 60;
          const y = 38 + (i % 4) * 21;
          const haze = g.createRadialGradient(x, y, 1, x, y, 64 + (i % 3) * 14);
          haze.addColorStop(0, `rgba(231,235,227,${alpha})`);
          haze.addColorStop(1, 'rgba(231,235,227,0)');
          g.fillStyle = haze;
          g.fillRect(x - 80, y - 45, 160, 90);
        }
      }
      if (nightNow) {
        const random = rng(77);
        for (let i = 0; i < 90; i++) {
          g.fillStyle = `rgba(255,255,255,${0.25 + random() * 0.6})`;
          g.fillRect(random() * canvas.width, random() * canvas.height * 0.4, 1, 1);
        }
      }
      tex.needsUpdate = true;
    }
    const angle = phase;
    sun.position.set(-Math.cos(angle) * 115, 26 + daylight * 92, -Math.sin(angle) * 115);
    sun.material.color.set(daylight < 0.2 ? '#cfd8ff' : '#fff0cf');
    sun.scale.set(daylight < 0.2 ? 36 : 90, daylight < 0.2 ? 36 : 90, 1);
    sun.material.opacity = weather === 'fog' ? 0.35 : 0.85;
  };
  return { group, horizon: night ? 0x2a354b : 0xd9d5c4, update };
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
  return createDetailedVehicle(color, scale, tireUpgrade, category ?? 'Sedan', brakeUpgrade, engineUpgrade, suspensionUpgrade, detail);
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
  [torso, leg, arm, head].forEach((geometry) => { geometry.userData.citySharedGeometry = true; });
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
export type CityServiceFixtures = {
  pumps: { x: number; z: number; screen: THREE.Mesh }[];
  /** Walk-in market behind the pumps: counter front (where the customer stands) and the cashier spot. */
  shop: { counter: { x: number; z: number }; cashier: { x: number; z: number; yaw: number } };
  wash: { sideBrushes: THREE.Mesh[]; overheadBrush: THREE.Mesh; spray: THREE.Points };
};

function addCityServiceFixtures(
  scene: THREE.Scene,
  night: boolean,
  obstacles: THREE.Box3[],
  pavementMaterial: THREE.MeshStandardMaterial,
  brickMaterial: THREE.MeshStandardMaterial,
): CityServiceFixtures {
  const pumps: CityServiceFixtures['pumps'] = [];
  const enamel = new THREE.MeshStandardMaterial({ color: '#315e5b', roughness: 0.42, metalness: 0.38 });
  const warmWhite = new THREE.MeshStandardMaterial({ color: '#d9d5c9', roughness: 0.72 });
  const iron = new THREE.MeshStandardMaterial({ color: '#3f4a49', roughness: 0.48, metalness: 0.72 });
  const pumpShell = new THREE.MeshStandardMaterial({ color: '#e1ddd2', roughness: 0.53, metalness: 0.22 });
  const screen = new THREE.MeshStandardMaterial({
    color: '#263b3c',
    emissive: night ? '#4db09a' : '#162b29',
    emissiveIntensity: night ? 0.8 : 0.18,
    roughness: 0.18,
    metalness: 0.42,
  });
  const hose = new THREE.MeshStandardMaterial({ color: '#202321', roughness: 0.84 });
  const station = new THREE.Group();
  station.name = 'city-fuel-stop-fixtures';

  const forecourt = mesh(new THREE.BoxGeometry(11.4, 0.16, 9), pavementMaterial, -15, 0.08, 15, station);
  forecourt.receiveShadow = true;
  const canopyRoof = mesh(new THREE.BoxGeometry(11.4, 0.32, 8.3), warmWhite, -15, 4.35, 15, station);
  canopyRoof.castShadow = true;
  mesh(new THREE.BoxGeometry(11.5, 0.3, 0.2), enamel, -15, 4.18, 10.82, station);
  mesh(new THREE.BoxGeometry(11.5, 0.3, 0.2), enamel, -15, 4.18, 19.18, station);
  for (const x of [-20.35, -9.65]) {
    for (const z of [11.65, 18.35]) {
      const column = mesh(new THREE.CylinderGeometry(0.11, 0.15, 4.15, 12), iron, x, 2.1, z, station);
      column.castShadow = true;
      mesh(new THREE.CylinderGeometry(0.24, 0.21, 0.12, 12), warmWhite, x, 0.17, z, station);
    }
  }
  const fuelSign = new THREE.Mesh(
    new THREE.PlaneGeometry(5.4, 0.95),
    new THREE.MeshStandardMaterial({
      map: signTex('AKARYAKIT', '#315e5b', '#f2e9d7', 768, 160),
      roughness: 0.62,
      emissive: night ? '#a7bb9d' : '#000000',
      emissiveIntensity: night ? 0.26 : 0,
    }),
  );
  fuelSign.position.set(-15, 4.38, 10.68);
  fuelSign.rotation.y = Math.PI;
  station.add(fuelSign);

  for (const x of [-18, -12]) {
    const island = mesh(new THREE.BoxGeometry(2.25, 0.18, 1.45), warmWhite, x, 0.25, 15, station);
    island.castShadow = true;
    const cabinet = mesh(new THREE.BoxGeometry(0.72, 1.55, 0.55), pumpShell, x, 1.12, 15, station);
    cabinet.castShadow = true;
    const pumpScreen = mesh(new THREE.BoxGeometry(0.5, 0.38, 0.035), screen.clone(), x, 1.42, 14.71, station);
    pumps.push({ x, z: 15, screen: pumpScreen });
    // Islands and the pump cabinets are solid; the lanes either side are drivable.
    obstacles.push(new THREE.Box3(new THREE.Vector3(x - 1.15, 0, 14.25), new THREE.Vector3(x + 1.15, 1.9, 15.75)));
    mesh(new THREE.BoxGeometry(0.52, 0.09, 0.08), enamel, x, 0.86, 14.69, station);
    const hoseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x + 0.34, 1.58, 14.72),
      new THREE.Vector3(x + 0.66, 1.5, 14.7),
      new THREE.Vector3(x + 0.69, 0.68, 14.68),
      new THREE.Vector3(x + 0.51, 0.47, 14.66),
    ]);
    const hoseMesh = new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 12, 0.035, 6, false), hose);
    hoseMesh.castShadow = true;
    station.add(hoseMesh);
    const nozzle = mesh(new THREE.BoxGeometry(0.12, 0.34, 0.09), iron, x + 0.48, 0.62, 14.64, station);
    nozzle.rotation.z = -0.22;
  }
  scene.add(station);
  for (const x of [-20.35, -9.65]) {
    for (const z of [11.65, 18.35]) {
      obstacles.push(new THREE.Box3(new THREE.Vector3(x - 0.25, 0, z - 0.25), new THREE.Vector3(x + 0.25, 4.4, z + 0.25)));
    }
  }

  const wash = new THREE.Group();
  wash.name = 'city-wash-bay-fixtures';
  const washPad = mesh(new THREE.BoxGeometry(8, 0.14, 10), pavementMaterial, 45, 0.07, 15, wash);
  washPad.receiveShadow = true;
  const portalX = [42.4, 47.6];
  portalX.forEach((x) => {
    const upright = mesh(new THREE.BoxGeometry(0.34, 4.25, 0.42), enamel, x, 2.15, 15, wash);
    upright.castShadow = true;
    const foot = mesh(new THREE.BoxGeometry(0.7, 0.2, 0.8), iron, x, 0.2, 15, wash);
    foot.castShadow = true;
  });
  const lintel = mesh(new THREE.BoxGeometry(5.55, 0.42, 0.5), enamel, 45, 4.14, 15, wash);
  lintel.castShadow = true;
  mesh(new THREE.BoxGeometry(5.2, 0.08, 0.66), warmWhite, 45, 3.82, 15, wash);
  const washSign = new THREE.Mesh(
    new THREE.PlaneGeometry(3.7, 0.72),
    new THREE.MeshStandardMaterial({
      map: signTex('OTO YIKAMA', '#b45b42', '#f3ebdb', 768, 160),
      roughness: 0.55,
      emissive: night ? '#9c4432' : '#000000',
      emissiveIntensity: night ? 0.25 : 0,
    }),
  );
  washSign.position.set(45, 4.15, 14.72);
  wash.add(washSign);
  const brushMaterial = new THREE.MeshStandardMaterial({ color: '#c17a50', roughness: 0.92 });
  const sideBrushes: THREE.Mesh[] = [];
  for (const x of [43.1, 46.9]) {
    const brush = mesh(new THREE.CylinderGeometry(0.34, 0.34, 2.6, 14), brushMaterial, x, 1.75, 14.2, wash);
    brush.castShadow = true;
    sideBrushes.push(brush);
  }
  const overheadBrush = mesh(
    new THREE.CylinderGeometry(0.38, 0.38, 4.3, 14),
    brushMaterial,
    45,
    3.15,
    15.3,
    wash,
  );
  overheadBrush.rotation.z = Math.PI / 2;
  overheadBrush.castShadow = true;
  for (const z of [11.4, 18.6]) {
    const light = mesh(
      new THREE.BoxGeometry(4.8, 0.055, 0.12),
      new THREE.MeshStandardMaterial({
        color: '#ede5cc',
        emissive: '#eddbaf',
        emissiveIntensity: night ? 1.4 : 0.12,
      }),
      45,
      3.68,
      z,
      wash,
    );
    light.castShadow = false;
  }
  // A low brick cheek wall gives the wash apron a grounded, town-scale edge.
  const brickReturn = mesh(new THREE.BoxGeometry(0.24, 1.15, 5.8), brickMaterial, 49.3, 0.58, 15, wash);
  brickReturn.castShadow = true;
  // Water spray, shown only while a car is being washed.
  const sprayCount = 260;
  const sprayPositions = new Float32Array(sprayCount * 3);
  const sprayGeometry = new THREE.BufferGeometry();
  sprayGeometry.setAttribute('position', new THREE.BufferAttribute(sprayPositions, 3));
  const spray = new THREE.Points(sprayGeometry, new THREE.PointsMaterial({
    color: '#dff3ff', size: 0.09, transparent: true, opacity: 0.75, depthWrite: false,
  }));
  spray.visible = false;
  spray.frustumCulled = false;
  wash.add(spray);
  scene.add(wash);
  // The bay is drive-through between the portal uprights.
  for (const x of portalX) {
    obstacles.push(new THREE.Box3(new THREE.Vector3(x - 0.4, 0, 14.5), new THREE.Vector3(x + 0.4, 4.4, 15.5)));
  }
  obstacles.push(new THREE.Box3(new THREE.Vector3(49.1, 0, 12), new THREE.Vector3(49.5, 1.3, 18)));
  const shop = addFuelShop(scene, night, obstacles);
  return { pumps, shop, wash: { sideBrushes, overheadBrush, spray } };
}

/** Walk-in fuel-station market: glass front with a door, shelves, fridges and a till. */
function addFuelShop(scene: THREE.Scene, night: boolean, obstacles: THREE.Box3[]): CityServiceFixtures['shop'] {
  const { minX, maxX, minZ, maxZ, floorY } = FUEL_SHOP;
  const height = 3.6;
  const cx = (minX + maxX) / 2;
  const doorHalf = 1.0;
  const group = new THREE.Group();
  group.name = 'city-fuel-shop';
  const wall = new THREE.MeshStandardMaterial({ color: '#d9d4c6', roughness: 0.85 });
  const inner = new THREE.MeshStandardMaterial({ color: '#efece4', roughness: 0.8, emissive: '#fff6e4', emissiveIntensity: night ? 0.22 : 0.12 });
  const floor = new THREE.MeshStandardMaterial({ color: '#c9c6bd', roughness: 0.45, metalness: 0.05 });
  const teal = new THREE.MeshStandardMaterial({ color: '#315e5b', roughness: 0.42, metalness: 0.3 });
  const glass = new THREE.MeshStandardMaterial({ color: '#a9c8cc', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
  const frame = new THREE.MeshStandardMaterial({ color: '#2b3033', roughness: 0.4, metalness: 0.6 });
  const shelfMaterial = new THREE.MeshStandardMaterial({ color: '#f4f2ec', roughness: 0.6, metalness: 0.1 });
  const counterTop = new THREE.MeshStandardMaterial({ color: '#3b3a37', roughness: 0.35 });
  const fridgeGlow = new THREE.MeshStandardMaterial({ color: '#dff4ff', emissive: '#cdeeff', emissiveIntensity: 0.65, roughness: 0.1 });
  const lightPanel = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fffaf0', emissiveIntensity: 1.1 });
  const solid = (x0: number, z0: number, x1: number, z1: number, top: number) =>
    obstacles.push(new THREE.Box3(new THREE.Vector3(x0, 0, z0), new THREE.Vector3(x1, top, z1)));

  const floorSlab = mesh(new THREE.BoxGeometry(maxX - minX, floorY, maxZ - minZ), floor, cx, floorY / 2, (minZ + maxZ) / 2, group);
  floorSlab.receiveShadow = true;
  // Shell: back, sides, roof; the front is glass either side of the door.
  mesh(new THREE.BoxGeometry(maxX - minX, height, 0.2), wall, cx, height / 2, maxZ - 0.1, group).castShadow = true;
  for (const x of [minX + 0.1, maxX - 0.1]) mesh(new THREE.BoxGeometry(0.2, height, maxZ - minZ), wall, x, height / 2, (minZ + maxZ) / 2, group).castShadow = true;
  mesh(new THREE.BoxGeometry(maxX - minX + 0.3, 0.3, maxZ - minZ + 0.3), wall, cx, height + 0.15, (minZ + maxZ) / 2, group).castShadow = true;
  mesh(new THREE.PlaneGeometry(maxX - minX - 0.4, maxZ - minZ - 0.4).rotateX(Math.PI / 2), inner, cx, height - 0.01, (minZ + maxZ) / 2, group);
  for (const x of [minX + 0.11, maxX - 0.11]) {
    mesh(new THREE.PlaneGeometry(maxZ - minZ - 0.3, height - 0.2).rotateY(x < cx ? Math.PI / 2 : -Math.PI / 2), inner, x + (x < cx ? 0.1 : -0.1), height / 2, (minZ + maxZ) / 2, group);
  }
  mesh(new THREE.PlaneGeometry(maxX - minX - 0.4, height - 0.2).rotateY(Math.PI), inner, cx, height / 2, maxZ - 0.21, group);
  // Fascia above the glass, with the shop sign.
  mesh(new THREE.BoxGeometry(maxX - minX, 0.9, 0.22), teal, cx, height - 0.45, minZ + 0.1, group);
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(4.2, 0.62),
    new THREE.MeshStandardMaterial({
      map: signTex('MARKET · 7/24', '#315e5b', '#f2e9d7', 768, 120),
      emissive: night ? '#d9e6d2' : '#000000',
      emissiveIntensity: night ? 0.35 : 0,
      roughness: 0.6,
    }),
  );
  sign.position.set(cx, height - 0.45, minZ - 0.02);
  sign.rotation.y = Math.PI;
  group.add(sign);
  const glassTop = height - 0.9;
  for (const [x0, x1] of [[minX + 0.2, cx - doorHalf], [cx + doorHalf, maxX - 0.2]] as const) {
    const pane = mesh(new THREE.PlaneGeometry(x1 - x0, glassTop - floorY), glass, (x0 + x1) / 2, (glassTop + floorY) / 2, minZ + 0.1, group);
    pane.rotation.y = Math.PI;
    pane.renderOrder = 3;
    mesh(new THREE.BoxGeometry(x1 - x0, 0.12, 0.14), frame, (x0 + x1) / 2, floorY + 0.06, minZ + 0.1, group);
    for (const x of [x0, (x0 + x1) / 2, x1]) mesh(new THREE.BoxGeometry(0.08, glassTop - floorY, 0.14), frame, x, (glassTop + floorY) / 2, minZ + 0.1, group);
    solid(x0, minZ - 0.05, x1, minZ + 0.25, height);
  }
  mesh(new THREE.BoxGeometry(doorHalf * 2 + 0.16, 0.12, 0.16), frame, cx, glassTop, minZ + 0.1, group);
  solid(minX - 0.05, minZ, minX + 0.25, maxZ, height);
  solid(maxX - 0.25, minZ, maxX + 0.05, maxZ, height);
  solid(minX, maxZ - 0.25, maxX, maxZ + 0.05, height);
  // Ceiling lights.
  for (const x of [cx - 2.4, cx, cx + 2.4]) mesh(new THREE.BoxGeometry(1.2, 0.04, 0.4), lightPanel, x, height - 0.04, (minZ + maxZ) / 2, group);

  // Wall shelves with products on the west side, drinks fridges on the east side.
  const productColors = ['#c8402f', '#e3b23c', '#2f6aa8', '#3c8a4f', '#f1ece0', '#7b3f8c', '#e07a2d', '#1f2a36'];
  const productMaterials = productColors.map((value) => new THREE.MeshStandardMaterial({ color: value, roughness: 0.45 }));
  const bottleGeometry = new THREE.CylinderGeometry(0.035, 0.035, 0.26, 8);
  const packGeometry = new THREE.BoxGeometry(0.09, 0.14, 0.05);
  const productGeometry = new THREE.BoxGeometry(0.16, 0.24, 0.12);
  const products = new THREE.InstancedMesh(productGeometry, new THREE.MeshStandardMaterial({ roughness: 0.55 }), 320);
  let productIndex = 0;
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  const shelfX = minX + 0.55;
  const shelf = mesh(new THREE.BoxGeometry(0.6, 2.1, maxZ - minZ - 1.4), shelfMaterial, shelfX, floorY + 1.05, (minZ + maxZ) / 2 + 0.25, group);
  shelf.castShadow = true;
  solid(minX, minZ + 0.85, shelfX + 0.35, maxZ - 0.3, 2.3);
  for (let level = 0; level < 4; level++) {
    const y = floorY + 0.45 + level * 0.48;
    mesh(new THREE.BoxGeometry(0.62, 0.04, maxZ - minZ - 1.4), frame, shelfX + 0.04, y - 0.14, (minZ + maxZ) / 2 + 0.25, group);
    for (let z = minZ + 1.05; z < maxZ - 0.5 && productIndex < products.count; z += 0.19) {
      matrix.makeTranslation(shelfX + 0.26, y, z);
      products.setMatrixAt(productIndex, matrix);
      products.setColorAt(productIndex, color.set(productColors[(productIndex * 7 + level) % productColors.length]));
      productIndex++;
    }
  }
  // A free-standing snack gondola in the middle-left of the floor.
  const gondolaX = cx - 2.1;
  mesh(new THREE.BoxGeometry(0.9, 1.3, 1.8), shelfMaterial, gondolaX, floorY + 0.65, minZ + 2.2, group).castShadow = true;
  solid(gondolaX - 0.5, minZ + 1.25, gondolaX + 0.5, minZ + 3.15, 1.4);
  for (const side of [-1, 1]) {
    for (let level = 0; level < 3; level++) {
      for (let z = minZ + 1.4; z < minZ + 3.05 && productIndex < products.count; z += 0.19) {
        matrix.makeTranslation(gondolaX + side * 0.5, floorY + 0.35 + level * 0.4, z);
        products.setMatrixAt(productIndex, matrix);
        products.setColorAt(productIndex, color.set(productColors[(productIndex * 5 + level) % productColors.length]));
        productIndex++;
      }
    }
  }
  products.count = productIndex;
  products.instanceMatrix.needsUpdate = true;
  if (products.instanceColor) products.instanceColor.needsUpdate = true;
  group.add(products);
  const fridgeX = maxX - 0.6;
  for (const z of [minZ + 1.3, minZ + 2.45]) {
    mesh(new THREE.BoxGeometry(0.7, 2.2, 1.1), frame, fridgeX, floorY + 1.1, z, group).castShadow = true;
    const door = mesh(new THREE.PlaneGeometry(0.98, 1.9), fridgeGlow, fridgeX - 0.36, floorY + 1.15, z, group);
    door.rotation.y = -Math.PI / 2;
    for (let level = 0; level < 4; level++) {
      for (let k = -2; k <= 2; k++) {
        const bottle = mesh(bottleGeometry, productMaterials[(level + k + 8) % productColors.length], fridgeX - 0.42, floorY + 0.45 + level * 0.45, z + k * 0.18, group);
        bottle.castShadow = false;
      }
    }
  }
  solid(fridgeX - 0.4, minZ + 0.7, maxX, minZ + 3.05, 2.3);

  // Till counter across the back, cashier behind it.
  const counterZ = maxZ - 1.25;
  const counterX = cx + 1.2;
  mesh(new THREE.BoxGeometry(2.8, 1.0, 0.7), teal, counterX, floorY + 0.5, counterZ, group).castShadow = true;
  mesh(new THREE.BoxGeometry(2.9, 0.06, 0.8), counterTop, counterX, floorY + 1.03, counterZ, group);
  mesh(new THREE.BoxGeometry(0.42, 0.3, 0.05), frame, counterX - 0.6, floorY + 1.25, counterZ + 0.1, group);
  mesh(new THREE.BoxGeometry(0.4, 0.26, 0.02), fridgeGlow, counterX - 0.6, floorY + 1.25, counterZ + 0.07, group).rotation.y = Math.PI;
  // Cigarette/sundries cabinet behind the cashier.
  mesh(new THREE.BoxGeometry(2.6, 1.4, 0.2), shelfMaterial, counterX, floorY + 1.9, maxZ - 0.36, group);
  for (let k = 0; k < 24; k++) {
    mesh(packGeometry, productMaterials[k % productColors.length], counterX - 1.15 + (k % 12) * 0.21, floorY + 1.6 + Math.floor(k / 12) * 0.45, maxZ - 0.49, group);
  }
  solid(counterX - 1.45, counterZ - 0.4, counterX + 1.45, counterZ + 0.4, 1.1);
  // Low staff-only partitions close the space behind the till on both sides.
  const eastStart = counterX + 1.45;
  mesh(new THREE.BoxGeometry(maxX - 0.2 - eastStart, 1.0, 0.5), teal, (eastStart + maxX - 0.2) / 2, floorY + 0.5, counterZ, group);
  solid(eastStart, counterZ - 0.3, maxX, counterZ + 0.3, 1.1);
  const westEnd = counterX - 1.45;
  const westStart = shelfX + 0.3;
  mesh(new THREE.BoxGeometry(westEnd - westStart, 1.0, 0.12), shelfMaterial, (westStart + westEnd) / 2, floorY + 0.5, counterZ + 0.2, group);
  solid(westStart, counterZ, westEnd, counterZ + 0.4, 1.1);
  // Floor mat at the door.
  mesh(new THREE.BoxGeometry(1.6, 0.01, 1.0), frame, cx, floorY + 0.005, minZ + 0.75, group);
  scene.add(group);
  return {
    counter: { x: counterX, z: counterZ - 0.95 },
    cashier: { x: counterX, z: counterZ + 0.6, yaw: 0 },
  };
}

export function createCity(
  scene: THREE.Scene,
  night: boolean,
  options: {
    proceduralBuildings?: boolean;
    proceduralTrees?: boolean;
    proceduralLandmarks?: boolean;
    proceduralFacilities?: boolean;
    serviceFixtures?: boolean;
    streetGrid?: boolean;
  } = {},
) {
  const obstacles: THREE.Box3[] = [];
  const trees: THREE.Group[] = [];
  let serviceFixtures: CityServiceFixtures | undefined;
  const r = rng(404);
  const roads = options.streetGrid === false ? [] : [-60, -30, 0, 30, 60];

  // Ground
  const concreteMaterial = new THREE.MeshStandardMaterial({
    map: concreteTex(),
    color: '#73736c',
    roughness: 0.96,
  });
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(options.streetGrid === false ? 1050 : 1200, 1200),
    concreteMaterial,
  );
  concreteMaterial.map!.repeat.set(120, 120);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.05;
  if (options.streetGrid === false) ground.position.x = -75;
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
  const pavementMaterial = new THREE.MeshStandardMaterial({ map: paveTex(), roughness: 0.92 });
  const brickMaterial = new THREE.MeshStandardMaterial({ map: brickTex(), roughness: 0.9 });
  const curbM = new THREE.MeshStandardMaterial({ color: '#b8b3a6', roughness: 0.9 });
  const centers = [-105, -75, -45, -15, 15, 45, 75, 105];
  const isInner = (v: number) => Math.abs(v) < 65;
  const special = new Set(['-15,-15', '-15,15', '15,15']);
  // These raised plots belong exclusively to the old 30 m layout. Keeping
  // them under the 60 m city puts invisible steps through roads/market bays.
  if (options.streetGrid !== false) {
    const slabGeo = new THREE.BoxGeometry(20, 0.2, 20);
    scaleUV(slabGeo, 5, 5, 8, 4);
    const slabMats = [curbM, curbM, pavementMaterial, curbM, curbM, curbM];
    const slabs = new THREE.InstancedMesh(slabGeo, slabMats, centers.length * centers.length);
    slabs.name = 'city-block-sidewalk-instanced';
    slabs.receiveShadow = true;
    let slabIndex = 0;
    for (const bx of centers) {
      for (const bz of centers) {
        m4.makeTranslation(bx, 0.1, bz);
        slabs.setMatrixAt(slabIndex++, m4);
      }
    }
    slabs.count = slabIndex;
    slabs.instanceMatrix.needsUpdate = true;
    scene.add(slabs);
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

  if (options.proceduralBuildings !== false) {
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
  }

  // Minaret
  if (options.proceduralLandmarks !== false) {
  const stone = new THREE.MeshStandardMaterial({ color: '#e7e1d2', roughness: 0.75 });
  const minaret = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.55, 0.8, 24, 14), stone, 0, 12, 0, minaret).castShadow = true;
  for (const y of [18, 21])
    mesh(new THREE.CylinderGeometry(1.1, 1.0, 0.3, 14), stone, 0, y, 0, minaret);
  mesh(new THREE.ConeGeometry(0.75, 5, 14), new THREE.MeshStandardMaterial({ color: '#50575b', metalness: 0.4, roughness: 0.5 }), 0, 26.4, 0, minaret);
  minaret.position.set(50.8, 0.2, -50.8);
  scene.add(minaret);
  }

  // The player's dealership is built by dealership.ts (walk-in showroom + car park).
  if (options.proceduralFacilities !== false) {
  const dWall = new THREE.MeshStandardMaterial({ color: '#d9d4c6', roughness: 0.85 });
  const frameM = new THREE.MeshStandardMaterial({ color: '#2b3033', roughness: 0.4, metalness: 0.6 });

  // Station (block -15,15)
  const station = new THREE.Group();
  if (options.serviceFixtures) {
    serviceFixtures = addCityServiceFixtures(scene, night, obstacles, pavementMaterial, brickMaterial);
  }
  // With service fixtures the shop is the walk-in market built by addFuelShop.
  if (!options.serviceFixtures) {
    const shop = mesh(new THREE.BoxGeometry(9, 3.6, 5), dWall, -15, 2.0, 21.5, station);
    shop.castShadow = true;
    mesh(new THREE.BoxGeometry(7.2, 2.2, 0.08), shopGlass, -15, 1.6, 18.96, station);
    obstacles.push(new THREE.Box3(new THREE.Vector3(-19.7, 0, 18.8), new THREE.Vector3(-10.3, 4, 24.2)));
  }
  scene.add(station);

  // Service (block 15,15)
  const service = new THREE.Group();
  mesh(new THREE.BoxGeometry(11.2, 0.25, 8), pavementMaterial, 15, 0.075, 20.5, service);
  const sBody = mesh(new THREE.BoxGeometry(11.2, 4.6, 8), new THREE.MeshStandardMaterial({ color: '#b3b8aa', roughness: 0.9 }), 15, 2.5, 20.5, service);
  sBody.castShadow = true;
  const rollerTex = canvasTex('roller', 64, 64, (g, w, h) => {
    g.fillStyle = '#7d8683';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    for (let y = 0; y < h; y += 6) g.fillRect(0, y, w, 2);
  });
  for (const x of [11.2, 15, 18.8])
    mesh(new THREE.BoxGeometry(3.2, 3.1, 0.1), new THREE.MeshStandardMaterial({ map: rollerTex, roughness: 0.5, metalness: 0.4 }), x, 1.75, 16.45, service);
  const sBand = new THREE.Mesh(new THREE.BoxGeometry(11.2, 0.9, 0.3), [frameM, frameM, frameM, frameM, new THREE.MeshStandardMaterial({ map: signTex('OTO SERVİS', '#1f5148', '#f0ead8', 512, 96) }), frameM]);
  sBand.position.set(15, 4.6, 16.35);
  service.add(sBand);
  for (let i = 0; i < 3; i++) {
    const t = mesh(new THREE.TorusGeometry(0.34, 0.13, 8, 16), rubberMat(), 21.3, 0.33 + i * 0.26, 14.6, service);
    t.rotation.x = Math.PI / 2;
  }
  scene.add(service);
  obstacles.push(new THREE.Box3(new THREE.Vector3(9.3, 0, 16.4), new THREE.Vector3(20.7, 5, 24.6)));
  }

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
  if (options.proceduralTrees !== false) {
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

  return {
    obstacles,
    trees,
    serviceFixtures,
    asphaltMaterial: asphaltMat,
    pavementMaterial,
    concreteMaterial,
    brickMaterial,
  };
}

function rubberMat() {
  return new THREE.MeshStandardMaterial({ color: '#141516', roughness: 0.9 });
}
