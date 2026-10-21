import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { VehicleClass } from '@/game/types';
import {
  clearFleetLoadError,
  createFleetVehicle,
  disposeFleetVehicle,
  getFleetAssetId,
  loadFleetSourcePreview,
  loadFleetTemplate,
  type FleetAssetId,
} from '@/game/fleetAssets';

type PreviewResult = { image: string | null; unsupported: boolean; error?: string };
type Request = { key: string; assetId: FleetAssetId; color: string };
type PreviewState = { image: string | null; sourceImage: string | null; unsupported: boolean; error: string | null };

let renderer: THREE.WebGLRenderer | null = null;
let rendererFailed = false;
let environment: THREE.Texture | null = null;
let contextLossHandler: ((event: Event) => void) | null = null;
const images = new Map<string, string>();
const pending = new Map<string, Array<(result: PreviewResult) => void>>();
const queue: Request[] = [];
let rendering = false;

function disposePreviewRenderer() {
  environment?.dispose();
  environment = null;
  if (renderer && contextLossHandler) {
    renderer.domElement.removeEventListener('webglcontextlost', contextLossHandler, false);
  }
  renderer?.forceContextLoss();
  renderer?.dispose();
  renderer?.domElement.remove();
  renderer = null;
  contextLossHandler = null;
}

function retryPreviewRenderer() {
  disposePreviewRenderer();
  rendererFailed = false;
}

function failPreviewRenderer() {
  rendererFailed = true;
  disposePreviewRenderer();
}

function getRenderer() {
  if (rendererFailed) return null;
  if (renderer) return renderer;
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2', {
      antialias: true,
      alpha: true,
      powerPreference: 'low-power',
      preserveDrawingBuffer: true,
    });
    if (!context) {
      rendererFailed = true;
      return null;
    }
    renderer = new THREE.WebGLRenderer({
      canvas,
      context,
      antialias: true,
      alpha: true,
      powerPreference: 'low-power',
      preserveDrawingBuffer: true,
    });
    contextLossHandler = (event) => {
      event.preventDefault();
      failPreviewRenderer();
    };
    renderer.domElement.addEventListener('webglcontextlost', contextLossHandler, false);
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
    failPreviewRenderer();
    return null;
  }
}

function finish(key: string, result: PreviewResult) {
  const callbacks = pending.get(key) ?? [];
  pending.delete(key);
  callbacks.forEach((resolve) => resolve(result));
}

function frameCamera(camera: THREE.PerspectiveCamera, bounds: THREE.Box3) {
  const target = bounds.getCenter(new THREE.Vector3());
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
  camera.position.copy(target).addScaledVector(direction, distance * 1.08 + .14);
  camera.lookAt(target);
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
  void loadFleetTemplate(job.assetId)
    .then(() => createFleetVehicle(job.assetId, job.color))
    .then((car) => {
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
      car.rotation.y = -0.32;
      scene.add(car);
      car.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(car);
      const camera = new THREE.PerspectiveCamera(34, 2, 0.1, 50);
      frameCamera(camera, bounds);
      try {
        const gl = activeRenderer.getContext();
        if (renderer !== activeRenderer || rendererFailed || gl.isContextLost()) {
          throw new Error('Önizleme grafik bağlamı kullanılamıyor.');
        }
        activeRenderer.render(scene, camera);
        if (gl.isContextLost()) throw new Error('Önizleme grafik bağlamı çizim sırasında kapandı.');
        const corner = new Uint8Array(4);
        gl.readPixels(2, 2, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, corner);
        if (gl.isContextLost() || corner[3] < 200 || Math.max(corner[0], corner[1], corner[2]) < 24) {
          throw new Error('Önizleme görüntüsü geçersiz veya boş.');
        }
        const image = activeRenderer.domElement.toDataURL('image/webp', 0.84);
        if (gl.isContextLost() || !image.startsWith('data:image/webp') || image.length < 900) {
          throw new Error('Önizleme yakalanamadı.');
        }
        images.set(job.key, image);
        finish(job.key, { image, unsupported: false });
      } catch {
        if (renderer === activeRenderer) failPreviewRenderer();
        finish(job.key, { image: null, unsupported: true });
      } finally {
        scene.remove(car);
        disposeFleetVehicle(car);
        rendering = false;
        if (queue.length) requestAnimationFrame(runQueue);
      }
    })
    .catch((error: unknown) => {
      finish(job.key, {
        image: null,
        unsupported: false,
        error: error instanceof Error ? error.message : 'Kaynak araç modeli yüklenemedi.',
      });
      rendering = false;
      if (queue.length) requestAnimationFrame(runQueue);
    });
}

function requestPreview(assetId: FleetAssetId, color: string) {
  const key = `${assetId}|${color.toLowerCase()}`;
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
    queue.push({ key, assetId, color });
    runQueue();
  });
}

function validCategory(category: string): VehicleClass {
  const categories: VehicleClass[] = [
    'Şehir otomobili', 'Sedan', 'Hatchback', 'SUV', 'Pickup', 'Spor otomobil',
    'Lüks otomobil', 'Klasik', 'Hafif ticari', 'Performans',
  ];
  return categories.includes(category as VehicleClass) ? category as VehicleClass : 'Sedan';
}

export default function VehiclePreview({ category, color, label, id }: { category: string; color: string; label?: string; id: string }) {
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<PreviewState>({ image: null, sourceImage: null, unsupported: false, error: null });

  useEffect(() => {
    let mounted = true;
    const className = validCategory(category);
    const assetId = getFleetAssetId(className);
    setResult({ image: null, sourceImage: null, unsupported: false, error: null });
    void loadFleetSourcePreview(assetId).then((sourceImage) => {
      if (mounted) setResult((state) => ({ ...state, sourceImage }));
    }).catch(() => {
      if (mounted) setResult((state) => state.image ? state : ({ ...state, error: 'Kaynak görseli yüklenemedi.' }));
    });
    void requestPreview(assetId, color).then((preview) => {
      if (!mounted) return;
      setResult((state) => ({
        ...state,
        image: preview.image,
        unsupported: preview.unsupported,
        error: preview.error ?? (preview.image ? null : state.error),
      }));
    });
    return () => { mounted = false; };
  }, [category, color, retry]);

  const hasRenderedModel = Boolean(result.image);
  const sourceOnly = !hasRenderedModel && Boolean(result.sourceImage);
  const retryModel = () => {
    const assetId = getFleetAssetId(validCategory(category));
    if (result.error) clearFleetLoadError(assetId);
    retryPreviewRenderer();
    setRetry((current) => current + 1);
  };

  return (
    <div className="vehicle-preview" data-testid={`vehicle-preview-${id}`} data-model-state={result.error ? 'error' : hasRenderedModel ? 'ready' : sourceOnly ? 'source' : 'loading'}>
      {(result.image || result.sourceImage) ? (
        <img
          src={result.image ?? result.sourceImage ?? undefined}
          alt={hasRenderedModel ? `${label ?? category} seçili boyayla yetkili 3B araç görünümü` : `${label ?? category} lisanslı kaynak model görünümü, boya uygulanmadı`}
        />
      ) : (
        <div className={`vehicle-preview-fallback ${result.error ? 'is-error' : result.unsupported ? 'is-unsupported' : ''}`} role="status">
          <i aria-hidden="true" />
          <span>{result.error ? 'Araç modeli alınamadı' : 'Yetkili araç modeli yükleniyor'}</span>
        </div>
      )}
      {(result.error || result.unsupported) && (
        <button type="button" className="vehicle-preview-retry" onClick={retryModel} aria-label={`${category} modelini yeniden yükle`}>
          Yeniden dene
        </button>
      )}
      <span className="vehicle-preview-caption">
        {hasRenderedModel
          ? 'Oyun modeli · seçili boya uygulandı'
          : sourceOnly
            ? 'Kaynak model görseli · boya uygulanmadı'
            : result.unsupported
              ? 'Kaynak model görseli bekleniyor'
              : 'Lisanslı model yükleniyor'}
      </span>
    </div>
  );
}
