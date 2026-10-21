import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { VehicleClass } from '@/game/types';
import { createDetailedVehicle, disposeVehicleMaterials, getVehicleVisualBounds } from '@/game/vehicleGeometry';

type PreviewResult = { image: string | null; unsupported: boolean };
type Request = { key: string; category: VehicleClass; color: string };

let renderer: THREE.WebGLRenderer | null = null;
let rendererFailed = false;
let environment: THREE.Texture | null = null;
const images = new Map<string, string>();
const pending = new Map<string, Array<(result: PreviewResult) => void>>();
const queue: Request[] = [];
let rendering = false;

function getRenderer() {
  if (rendererFailed) return null;
  if (renderer) return renderer;
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'low-power' });
    if (!context) {
      rendererFailed = true;
      return null;
    }
    renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true, alpha: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(1);
    renderer.setSize(320, 160);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    environment = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    return renderer;
  } catch {
    rendererFailed = true;
    renderer?.dispose();
    renderer = null;
    return null;
  }
}

function finish(key: string, result: PreviewResult) {
  const callbacks = pending.get(key) ?? [];
  pending.delete(key);
  callbacks.forEach((resolve) => resolve(result));
}

function runQueue() {
  if (rendering || queue.length === 0) return;
  rendering = true;
  const job = queue.shift()!;
  const activeRenderer = getRenderer();
  if (!activeRenderer) {
    finish(job.key, { image: null, unsupported: true });
    rendering = false;
    runQueue();
    return;
  }
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#d9e4e0');
  scene.environment = environment;
  scene.environmentIntensity = 0.92;
  scene.add(new THREE.HemisphereLight('#f1f7ff', '#59605c', 2.2));
  const keyLight = new THREE.DirectionalLight('#fff4df', 3.5);
  keyLight.position.set(-3, 7, -5);
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight('#b9d5e0', 1.25);
  fill.position.set(5, 3, 4);
  scene.add(fill);
  const car = createDetailedVehicle(job.color, 1, 0, job.category, 0, 0, 0, false);
  car.rotation.y = -0.32;
  scene.add(car);
  car.updateMatrixWorld(true);
  const bounds = getVehicleVisualBounds(car);
  const target = bounds.getCenter(new THREE.Vector3());
  const camera = new THREE.PerspectiveCamera(34, 2, 0.1, 50);
  const direction = new THREE.Vector3(5.25, 3.15, -7.4).normalize();
  const forward = direction.clone().negate();
  const right = forward.clone().cross(new THREE.Vector3(0, 1, 0)).normalize();
  const cameraUp = right.clone().cross(forward).normalize();
  const verticalTangent = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const horizontalTangent = verticalTangent * camera.aspect;
  let distance = 0;
  for (const x of [bounds.min.x, bounds.max.x]) {
    for (const y of [bounds.min.y, bounds.max.y]) {
      for (const z of [bounds.min.z, bounds.max.z]) {
        const relative = new THREE.Vector3(x, y, z).sub(target);
        const depthOffset = relative.dot(direction);
        distance = Math.max(
          distance,
          depthOffset + Math.abs(relative.dot(right)) / horizontalTangent,
          depthOffset + Math.abs(relative.dot(cameraUp)) / verticalTangent,
        );
      }
    }
  }
  camera.position.copy(target).addScaledVector(direction, distance * 1.1 + .18);
  camera.lookAt(target);
  try {
    activeRenderer.render(scene, camera);
    const image = activeRenderer.domElement.toDataURL('image/webp', 0.84);
    images.set(job.key, image);
    finish(job.key, { image, unsupported: false });
  } catch {
    finish(job.key, { image: null, unsupported: true });
  } finally {
    scene.remove(car);
    disposeVehicleMaterials(car);
    rendering = false;
    if (queue.length) requestAnimationFrame(runQueue);
  }
}

function requestPreview(category: VehicleClass, color: string) {
  const key = `${category}|${color.toLowerCase()}`;
  return new Promise<PreviewResult>((resolve) => {
    const hit = images.get(key);
    if (hit) {
      resolve({ image: hit, unsupported: false });
      return;
    }
    const waiting = pending.get(key);
    if (waiting) {
      waiting.push(resolve);
      return;
    }
    pending.set(key, [resolve]);
    queue.push({ key, category, color });
    runQueue();
  });
}

export default function VehiclePreview({ category, color, label, id }: { category: string; color: string; label?: string; id: string }) {
  const [result, setResult] = useState<PreviewResult>({ image: null, unsupported: false });
  useEffect(() => {
    let mounted = true;
    const validCategory = (category in {
      'Şehir otomobili': true, Sedan: true, Hatchback: true, SUV: true, Pickup: true,
      'Spor otomobil': true, 'Lüks otomobil': true, Klasik: true, 'Hafif ticari': true, Performans: true,
    } ? category : 'Sedan') as VehicleClass;
    setResult({ image: null, unsupported: false });
    void requestPreview(validCategory, color).then((value) => {
      if (mounted) setResult(value);
    });
    return () => { mounted = false; };
  }, [category, color]);

  return (
    <div className="vehicle-preview" data-testid={`vehicle-preview-${id}`}>
      {result.image ? (
        <img src={result.image} alt={`${label ?? category} araç model görselleştirmesi`} />
      ) : (
        <div className={`vehicle-preview-fallback ${result.unsupported ? 'is-unsupported' : ''}`} role="status">
          <i aria-hidden="true" />
          <span>{result.unsupported ? '3D önizleme bu cihazda desteklenmiyor' : 'Model görselleştirmesi hazırlanıyor'}</span>
        </div>
      )}
      <span className="vehicle-preview-caption">{result.unsupported ? 'Önizleme kullanılamıyor' : 'Model görselleştirmesi'}</span>
    </div>
  );
}
