import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { TextureLoader } from 'three';
import type { Vehicle } from './types';
import { ASSET_CREDITS, REALISM_ASSETS, loadCachedAsset } from './realismAssets';
import { buildVehicle, createCity, createEnvironment, createPedestrian, createSky } from './sceneKit';
import { disposeVehicleMaterials, isSharedVehicleGeometry } from './vehicleGeometry';

type GameWorldProps = {
  vehicle: Vehicle;
  active: boolean;
  day: number;
  onSpeed: (speed: number) => void;
  onFuelUse: (amount: number) => void;
  onCrash: () => void;
};

type TouchControl = 'left' | 'right' | 'throttle' | 'brake';
type RendererMode = 'webgl' | 'fallback' | 'unavailable';
type ModelStatus = 'loading' | 'ready' | 'error' | 'procedural';

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export default function GameWorld({
  vehicle,
  active,
  day,
  onSpeed,
  onFuelUse,
  onCrash,
}: GameWorldProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const fallbackCanvasRef = useRef<HTMLCanvasElement>(null);
  const [webGlFailed, setWebGlFailed] = useState(false);
  const [rendererMode, setRendererMode] = useState<RendererMode>('unavailable');
  const [modelStatus, setModelStatus] = useState<ModelStatus>('loading');
  const [sceneAssetWarning, setSceneAssetWarning] = useState(false);
  const [fallbackEnabled, setFallbackEnabled] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [cameraMode, setCameraMode] = useState<'follow' | 'interior'>('follow');
  const speedCallback = useRef(onSpeed);
  const fuelCallback = useRef(onFuelUse);
  const crashCallback = useRef(onCrash);
  const activeRef = useRef(active);
  const colorRef = useRef(vehicle.color);
  const fuelRef = useRef(vehicle.fuel);
  const touchControls = useRef(new Set<TouchControl>());
  const audioContextRef = useRef<AudioContext | null>(null);
  const hornRef = useRef<() => void>(() => {});
  const cameraControlRef = useRef<() => void>(() => {});

  hornRef.current = () => {
    try {
      if (typeof window.AudioContext !== 'function') return;
      const context =
        audioContextRef.current ?? new window.AudioContext({ latencyHint: 'interactive' });
      audioContextRef.current = context;
      if (context.state === 'suspended') void context.resume();
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.12, context.currentTime + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.28);
      gain.connect(context.destination);
      for (const frequency of [360, 440]) {
        const oscillator = context.createOscillator();
        oscillator.type = 'square';
        oscillator.frequency.value = frequency;
        oscillator.connect(gain);
        oscillator.start();
        oscillator.stop(context.currentTime + 0.29);
      }
    } catch {
      // Ses desteklenmese de sürüş kontrolleri çalışmaya devam eder.
    }
  };

  useEffect(
    () => () => {
      if (audioContextRef.current) void audioContextRef.current.close();
      audioContextRef.current = null;
    },
    [],
  );

  useEffect(() => {
    speedCallback.current = onSpeed;
    fuelCallback.current = onFuelUse;
    crashCallback.current = onCrash;
    activeRef.current = active && !creditsOpen;
    colorRef.current = vehicle.color;
    fuelRef.current = vehicle.fuel;
  }, [onSpeed, onFuelUse, onCrash, active, creditsOpen, vehicle.color, vehicle.fuel]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const scene = new THREE.Scene();
    const isNight = day % 5 === 0;
    const dayTint = isNight ? 0x2a354b : 0xd9d5c4;
    scene.background = new THREE.Color(dayTint);
    scene.fog = new THREE.Fog(dayTint, isNight ? 35 : 75, isNight ? 160 : 240);
    const yAxis = new THREE.Vector3(0, 1, 0);
    const camera = new THREE.PerspectiveCamera(
      58,
      host.clientWidth / Math.max(host.clientHeight, 1),
      0.3,
      420,
    );
    let renderer: THREE.WebGLRenderer;
    try {
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('webgl2', {
        antialias: true,
        powerPreference: 'high-performance',
      });
      if (!context) {
        setWebGlFailed(true);
        setRendererMode('unavailable');
        setModelStatus('procedural');
        return;
      }
      renderer = new THREE.WebGLRenderer({
        canvas,
        context,
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch (error) {
      console.warn('WebGL açılamadı; çizim yedeği gösteriliyor.', error);
      setWebGlFailed(true);
      setRendererMode('unavailable');
      setModelStatus('procedural');
      return;
    }
    setWebGlFailed(false);
    setFallbackEnabled(false);
    setRendererMode('webgl');
    setModelStatus('loading');
    setSceneAssetWarning(false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.className = 'game-world-canvas';
    renderer.domElement.setAttribute('aria-label', 'Türkiye şehir sürüş sahnesi');
    host.appendChild(renderer.domElement);

    const skyDome = createSky(isNight);
    scene.add(skyDome.group);
    let loadedHdr: THREE.DataTexture | null = null;
    let active = true;
    const assetAbort = new AbortController();
    const loadedSurfaceTextures: THREE.Texture[] = [];
    const gltfOwnedMaterials = new Set<THREE.Material>();
    const gltfOwnedTextures = new Set<THREE.Texture>();
    scene.add(
      new THREE.HemisphereLight(
        isNight ? '#7f96bd' : '#cfe0ec',
        isNight ? '#2a2a30' : '#8a7f6c',
        isNight ? 0.5 : 1.15,
      ),
    );
    const sun = new THREE.DirectionalLight(isNight ? '#9fb4e0' : '#ffe9c4', isNight ? 0.45 : 3.1);
    const sunOffset = new THREE.Vector3(-38, 62, 44);
    sun.castShadow = true;
    const smallScreen = host.clientWidth < 700;
    sun.shadow.mapSize.set(smallScreen ? 1024 : 2048, smallScreen ? 1024 : 2048);
    const sc = sun.shadow.camera;
    sc.left = -30;
    sc.right = 30;
    sc.top = 30;
    sc.bottom = -30;
    sc.near = 5;
    sc.far = 180;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.04;
    scene.add(sun, sun.target);
    const { obstacles, trees, asphaltMaterial } = createCity(scene, isNight);
    if (isNight) createEnvironment(renderer, scene, true);

    const proceduralPlayer = buildVehicle(
      colorRef.current,
      1,
      vehicle.tiresUpgrade ?? 0,
      vehicle.category,
      vehicle.brakesUpgrade ?? 0,
      vehicle.engineUpgrade ?? 0,
      vehicle.suspensionUpgrade ?? 0,
    );
    const player = new THREE.Group();
    player.add(proceduralPlayer);
    player.userData.wheels = proceduralPlayer.userData.wheels;
    player.userData.frontHubs = proceduralPlayer.userData.frontHubs;
    player.userData.sway = proceduralPlayer.userData.sway;
    player.userData.tail = proceduralPlayer.userData.tail;
    player.userData.lamp = proceduralPlayer.userData.lamp;
    player.position.set(0, 0, -1);
    scene.add(player);
    (player.userData.lamp as THREE.MeshStandardMaterial).emissiveIntensity = isNight ? 3 : 0.4;
    if (isNight) {
      const spot = new THREE.SpotLight('#ffe7bd', 120, 60, 0.5, 0.7, 1.2);
      spot.position.set(0, 0.8, -1.6);
      spot.target.position.set(0, 0, -16);
      player.add(spot, spot.target);
    }
    // Start the actual licensed assets on the same canvas as the procedural fallback.
    // The asset root is transformed from its named wheel pivots, not guessed from artwork.
    const parseGlb = (data: ArrayBuffer) =>
      new Promise<THREE.Group>((resolve, reject) => {
        new GLTFLoader().parse(
          data,
          '',
          (gltf) => resolve(gltf.scene),
          (error) => reject(error),
        );
      });
    const useLicensedSportsModel = vehicle.category === 'Spor otomobil' || vehicle.category === 'Performans';
    const cachedTexture = async (url: string, colorSpace: THREE.ColorSpace) => {
      const cached = await loadCachedAsset(url, assetAbort.signal);
      try {
        const texture = await new TextureLoader().loadAsync(cached.url);
        texture.colorSpace = colorSpace;
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
        return texture;
      } finally {
        cached.release();
      }
    };
    void (async () => {
      try {
        let glbData: ArrayBuffer | null = null;
        if (useLicensedSportsModel) {
          const glbAsset = await loadCachedAsset(REALISM_ASSETS.vehicle, assetAbort.signal);
          try {
            glbData = await (await fetch(glbAsset.url, { signal: assetAbort.signal })).arrayBuffer();
          } finally {
            glbAsset.release();
          }
        }
        if (!active) return;
        const [model, colorMap, normalMap, roughnessMap, hdrResult] = await Promise.all([
          glbData ? parseGlb(glbData) : Promise.resolve(null),
          cachedTexture(REALISM_ASSETS.asphaltColor, THREE.SRGBColorSpace).catch(() => null),
          cachedTexture(REALISM_ASSETS.asphaltNormal, THREE.NoColorSpace).catch(() => null),
          cachedTexture(REALISM_ASSETS.asphaltRoughness, THREE.NoColorSpace).catch(() => null),
          !isNight
            ? loadCachedAsset(REALISM_ASSETS.sky, assetAbort.signal).then(async (asset) => {
                try {
                  return await new HDRLoader().loadAsync(asset.url);
                } finally {
                  asset.release();
                }
              }).catch(() => null)
            : Promise.resolve(null),
        ]);
        if (!active) {
          colorMap?.dispose();
          normalMap?.dispose();
          roughnessMap?.dispose();
          hdrResult?.dispose();
          model?.traverse((object) => {
            if (object instanceof THREE.Mesh) {
              object.geometry.dispose();
              const mats = Array.isArray(object.material) ? object.material : [object.material];
              mats.forEach((mat) => mat.dispose());
            }
          });
          return;
        }
        if (!colorMap || !normalMap || !roughnessMap || (!isNight && !hdrResult)) {
          setSceneAssetWarning(true);
        }
        if (colorMap) {
          colorMap.repeat.set(1, 1);
          colorMap.needsUpdate = true;
          loadedSurfaceTextures.push(colorMap);
          asphaltMaterial.map = colorMap;
        }
        if (normalMap) {
          normalMap.repeat.set(1, 1);
          loadedSurfaceTextures.push(normalMap);
          asphaltMaterial.normalMap = normalMap;
          asphaltMaterial.normalScale.set(0.48, 0.48);
        }
        if (roughnessMap) {
          roughnessMap.repeat.set(1, 1);
          loadedSurfaceTextures.push(roughnessMap);
          asphaltMaterial.roughnessMap = roughnessMap;
        }
        asphaltMaterial.roughness = 0.92;
        asphaltMaterial.needsUpdate = true;
        if (hdrResult) {
          loadedHdr = hdrResult;
          hdrResult.mapping = THREE.EquirectangularReflectionMapping;
          hdrResult.colorSpace = THREE.LinearSRGBColorSpace;
          scene.background = hdrResult;
          scene.environment = hdrResult;
          scene.environmentIntensity = 0.72;
          renderer.toneMappingExposure = 0.92;
          scene.remove(skyDome.group);
        }

        if (!model) {
          setModelStatus('procedural');
          return;
        }

        const hiddenWords = ['license plate', 'licenseplate', 'interiorsteeringemblem', 'steering emblem'];
        const paintMaterials = new Set<THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial>();
        let brakeMaterial: THREE.Material | null = null;
        let headlightMaterial: THREE.Material | null = null;
        model.traverse((object) => {
          if (hiddenWords.some((word) => object.name.toLowerCase().replace(/[\s_-]/g, '').includes(word.replace(/[\s_-]/g, '')))) {
            object.visible = false;
          }
          if (!(object instanceof THREE.Mesh)) return;
          object.castShadow = true;
          object.receiveShadow = true;
          const source = Array.isArray(object.material) ? object.material : [object.material];
          const cloned = source.map((original) => {
            gltfOwnedMaterials.add(original);
            const material = original.clone();
            gltfOwnedMaterials.add(material);
            Object.values(material).forEach((value) => {
              if (value instanceof THREE.Texture) gltfOwnedTextures.add(value);
            });
            const name = original.name.toLowerCase();
            if (name.startsWith('paint')) {
              const typed = material as THREE.MeshPhysicalMaterial;
              typed.color.set(colorRef.current);
              typed.metalness = Math.max(typed.metalness, 0.35);
              typed.roughness = Math.min(typed.roughness, 0.28);
              typed.clearcoat = Math.max(typed.clearcoat, 0.7);
              paintMaterials.add(typed);
            }
            if (name === 'brakelight') {
              brakeMaterial = material;
              material.userData.originalEmissiveIntensity =
                (material as THREE.MeshStandardMaterial).emissiveIntensity ?? 0.3;
            }
            if (name === 'headlight') headlightMaterial = material;
            return material;
          });
          object.material = Array.isArray(object.material) ? cloned : cloned[0];
        });

        const visual = new THREE.Group();
        visual.add(model);
        model.updateMatrixWorld(true);
        const frontL = model.getObjectByName('WheelFrontL');
        const frontR = model.getObjectByName('WheelFrontR');
        const rearL = model.getObjectByName('WheelRearL');
        const rearR = model.getObjectByName('WheelRearR');
        const worldPos = (node: THREE.Object3D | undefined) => {
          const p = new THREE.Vector3();
          node?.getWorldPosition(p);
          return p;
        };
        const frontMid = worldPos(frontL).add(worldPos(frontR)).multiplyScalar(0.5);
        const rearMid = worldPos(rearL).add(worldPos(rearR)).multiplyScalar(0.5);
        const forwardAxis = frontMid.sub(rearMid).setY(0).normalize();
        if (forwardAxis.lengthSq() > 0.5) {
          visual.quaternion.setFromUnitVectors(forwardAxis, new THREE.Vector3(0, 0, -1));
        }
        visual.updateMatrixWorld(true);
        const initialBounds = new THREE.Box3().setFromObject(visual);
        const initialSize = initialBounds.getSize(new THREE.Vector3());
        const physicalLength = Math.max(initialSize.x, initialSize.z);
        const modelScale = 4.45 / Math.max(physicalLength, 0.001);
        visual.scale.setScalar(modelScale);
        visual.updateMatrixWorld(true);
        const bounds = new THREE.Box3().setFromObject(visual);
        const center = bounds.getCenter(new THREE.Vector3());
        visual.position.set(-center.x, -bounds.min.y + 0.04, -center.z);

        const modelMotion = new THREE.Group();
        modelMotion.add(visual);
        modelMotion.updateMatrixWorld(true);
        // The imported wheels have arbitrary authored local rotations. Separate
        // world-aligned steering/spin pivots preserve those original transforms.
        const spinPivots: THREE.Group[] = [];
        const steeringPivots: THREE.Group[] = [];
        [frontL, frontR, rearL, rearR].forEach((wheel, index) => {
          if (!wheel) return;
          const wheelPosition = wheel.getWorldPosition(new THREE.Vector3());
          const steeringPivot = new THREE.Group();
          steeringPivot.position.copy(modelMotion.worldToLocal(wheelPosition));
          modelMotion.add(steeringPivot);
          const spinPivot = new THREE.Group();
          steeringPivot.add(spinPivot);
          modelMotion.updateMatrixWorld(true);
          spinPivot.attach(wheel);
          spinPivots.push(spinPivot);
          if (index < 2) steeringPivots.push(steeringPivot);
        });
        const shadow = proceduralPlayer.children.find((child) => child instanceof THREE.Mesh) ?? null;
        if (shadow) {
          proceduralPlayer.remove(shadow);
          player.add(shadow);
        }
        disposeVehicleMaterials(proceduralPlayer);
        player.remove(proceduralPlayer);
        player.add(modelMotion);
        player.userData.wheels = spinPivots;
        player.userData.frontHubs = steeringPivots;
        player.userData.sway = modelMotion;
        player.userData.tail = undefined;
        player.userData.paintMaterials = paintMaterials;
        player.userData.brakeMaterial = brakeMaterial;
        player.userData.lamp = headlightMaterial;
        setModelStatus('ready');
      } catch (error) {
        if (assetAbort.signal.aborted || !active) return;
        console.error('Yüksek detaylı araç/yüzey dosyaları yüklenemedi.', error);
        setModelStatus('error');
      }
    })();
    const showroom = [
      { color: '#2f6676', x: -19.5, z: -9.5, cat: 'SUV' as const },
      { color: '#d9a93c', x: -12, z: -10, cat: 'Spor otomobil' as const },
    ];
    for (const s of showroom) {
      const display = buildVehicle(s.color, 1, 0, s.cat, 0, 0, 0, false);
      display.position.set(s.x, 0.2, s.z);
      display.rotation.y = Math.PI + (s.x < -15 ? 0.35 : -0.3);
      scene.add(display);
      display.updateMatrixWorld(true);
      obstacles.push(new THREE.Box3().setFromObject(display));
    }
    const parkedColors = ['#8a8e90', '#7a2e2a', '#d8d3c6', '#2f4254', '#a58a60', '#51604f'];
    const parkedCats = ['Sedan', 'Hatchback', 'SUV', 'Sedan', 'Hatchback', 'Pickup'] as const;
    parkedColors.forEach((color, i) => {
      const parked = buildVehicle(color, 0.84, 0, parkedCats[i], 0, 0, 0, false);
      const vertical = i % 2 === 0;
      const road = [-30, 30, 0][i % 3];
      const along = -52 + i * 21;
      if (vertical) {
        parked.position.set(road + 4.2, 0, along);
        parked.rotation.y = 0;
      } else {
        parked.position.set(along, 0, road - 4.2);
        parked.rotation.y = Math.PI / 2;
      }
      scene.add(parked);
      parked.updateMatrixWorld(true);
      obstacles.push(new THREE.Box3().setFromObject(parked).expandByScalar(0.1));
    });
    const trafficCars: Array<{ car: THREE.Group; lane: number; phase: number; dir: number }> = [];
    const trafficCats = ['Sedan', 'Hatchback', 'SUV', 'Hafif ticari', 'Sedan', 'Pickup'] as const;
    for (let i = 0; i < 9; i++) {
      const colors = ['#b57a43', '#477374', '#c0c3bb', '#788b9b', '#7a3d3a', '#d6d2c4'];
      const car = buildVehicle(colors[i % colors.length], 0.84, 0, trafficCats[i % trafficCats.length], 0, 0, 0, false);
      const lane = [-60, -30, 0, 30, 60][i % 5];
      scene.add(car);
      trafficCars.push({ car, lane, phase: i * 21, dir: i % 3 === 2 ? -1 : 1 });
    }
    const pedestrians: Array<{ group: THREE.Group; base: number; speed: number; phase: number }> = [];
    const pedZ = [6.3, -6.3, 23.7, 36.3, -23.7, -36.3];
    for (let i = 0; i < 12; i++) {
      const person = createPedestrian(i);
      person.position.set(-50 + i * 9, 0.2, pedZ[i % pedZ.length]);
      scene.add(person);
      pedestrians.push({ group: person, base: -50 + i * 9, speed: 0.7 + (i % 4) * 0.18, phase: i * 1.3 });
    }

    const keys = new Set<string>();
    const touch = touchControls.current;
    let velocity = 0;
    let steering = 0;
    let distance = 0;
    let lastFuelStep = 0;
    let lastCrashAt = 0;
    let lastTelemetryAt = 0;
    let cameraInterior = false;
    let lastVelocity = 0;
    let bodyPitch = 0;
    let bodyRoll = 0;
    let animationId = 0;
    let lastFrame = performance.now();
    const cameraOffset = new THREE.Vector3(0, 5.1, 10.5);
    const playerForward = new THREE.Vector3(0, 0, -1);

    const keyDown = (event: KeyboardEvent) => {
      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(
          event.key,
        )
      ) {
        event.preventDefault();
      }
      const key = event.key.toLowerCase();
      if (key === 'h' && !event.repeat) hornRef.current();
      keys.add(key);
      if (key === 'c' && !event.repeat) {
        cameraInterior = !cameraInterior;
        setCameraMode(cameraInterior ? 'interior' : 'follow');
      }
      if (key === 'r' && !event.repeat) {
        player.position.set(0, 0, -1);
        player.rotation.y = 0;
        velocity = 0;
      }
    };
    cameraControlRef.current = () => {
      cameraInterior = !cameraInterior;
      setCameraMode(cameraInterior ? 'interior' : 'follow');
    };
    const keyUp = (event: KeyboardEvent) => keys.delete(event.key.toLowerCase());
    window.addEventListener('keydown', keyDown, { passive: false });
    window.addEventListener('keyup', keyUp);

    const resizeObserver = new ResizeObserver(() => {
      const width = host.clientWidth;
      const height = Math.max(host.clientHeight, 1);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    });
    resizeObserver.observe(host);

    const tick = (now: number) => {
      animationId = requestAnimationFrame(tick);
      const dt = Math.min((now - lastFrame) / 1000, 0.05);
      lastFrame = now;

      if (activeRef.current && fuelRef.current > 0) {
        const throttle =
          keys.has('w') ||
          keys.has('arrowup') ||
          touch.has('throttle');
        const brake =
          keys.has('s') ||
          keys.has('arrowdown') ||
          touch.has('brake');
        const left = keys.has('a') || keys.has('arrowleft') || touch.has('left');
        const right =
          keys.has('d') || keys.has('arrowright') || touch.has('right');
        const handbrake = keys.has(' ');

        if (throttle) {
          velocity += clamp(30 / vehicle.acceleration, 1.5, 4.2) * dt;
        }
        const brakeStrength = 29 + (vehicle.brakesUpgrade ?? 0) * 4;
        if (brake) velocity -= (velocity > 0 ? brakeStrength : 14) * dt;
        if (!throttle && !brake) velocity *= Math.max(0, 1 - dt * 0.5);
        if (handbrake) velocity *= Math.max(0, 1 - dt * 1.4);
        velocity = clamp(velocity, -8, vehicle.topSpeed / 3.6);

        const steeringInput = Number(right) - Number(left);
        steering += (steeringInput - steering) * Math.min(dt * 5, 1);
        const steeringScale = Math.min(1, Math.abs(velocity) / 6);
        player.rotation.y -=
          steering *
          steeringScale *
          dt *
          (velocity < 0 ? -1 : 1) *
          (1.35 + (vehicle.tiresUpgrade ?? 0) * 0.09);

        const previous = player.position.clone();
        playerForward.set(0, 0, -1).applyAxisAngle(
          new THREE.Vector3(0, 1, 0),
          player.rotation.y,
        );
        player.position.addScaledVector(playerForward, velocity * dt);
        player.position.x = clamp(player.position.x, -114, 114);
        player.position.z = clamp(player.position.z, -114, 114);

        const hitBuilding = obstacles.some((obstacle) => {
          const point = new THREE.Vector3(
            player.position.x,
            0.8,
            player.position.z,
          );
          return obstacle.containsPoint(point);
        });
        const hitTraffic = trafficCars.some(({ car }) =>
          car.position.distanceTo(player.position) < 2.5,
        );
        if ((hitBuilding || hitTraffic) && now - lastCrashAt > 1800) {
          player.position.copy(previous);
          velocity *= -0.17;
          lastCrashAt = now;
          crashCallback.current();
        }

        distance += Math.abs(velocity) * dt;
        const wheels = player.userData.wheels as THREE.Object3D[];
        for (const wheel of wheels) {
          wheel.rotation.x -= velocity * dt * 2.7;
        }
        if (now - lastTelemetryAt > 220) {
          speedCallback.current(Math.round(Math.abs(velocity) * 3.6));
          lastTelemetryAt = now;
        }
        if (distance >= 350 && now - lastFuelStep > 4500) {
          fuelCallback.current(0.07);
          distance = 0;
          lastFuelStep = now;
        }
      } else {
        velocity *= Math.max(0, 1 - dt * 1.8);
      }

      trafficCars.forEach((t) => {
        const travel = (now / 1000) * 5 + t.phase;
        const span = travel % 224;
        t.car.position.set(t.dir > 0 ? span - 112 : 112 - span, 0, t.lane + t.dir * 2.6);
        t.car.rotation.y = t.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
        for (const wheel of t.car.userData.wheels as THREE.Object3D[]) wheel.rotation.x -= 5 * dt * 2.8;
      });
      pedestrians.forEach((p, index) => {
        const phase = now * 0.0004 * p.speed + p.phase;
        p.group.position.x = p.base + Math.sin(phase) * 9;
        p.group.rotation.y = Math.cos(phase) > 0 ? Math.PI / 2 : -Math.PI / 2;
        const swing = Math.sin(now * 0.0075 * p.speed + index) * 0.55;
        const legs = p.group.userData.legs as THREE.Object3D[];
        const armsList = p.group.userData.arms as THREE.Object3D[];
        legs[0].rotation.x = swing;
        legs[1].rotation.x = -swing;
        armsList[0].rotation.x = -swing * 0.8;
        armsList[1].rotation.x = swing * 0.8;
        p.group.position.y = 0.2 + Math.abs(Math.sin(now * 0.0075 * p.speed + index)) * 0.025;
      });
      trees.forEach((tree, index) => {
        tree.rotation.z = Math.sin(now * 0.0009 + index) * 0.012;
        tree.rotation.x = Math.cos(now * 0.0007 + index * 1.7) * 0.01;
      });

      const topMs = vehicle.topSpeed / 3.6;
      const speedRatio = clamp(Math.abs(velocity) / topMs, 0, 1);
      const accel = dt > 0 ? (velocity - lastVelocity) / dt : 0;
      lastVelocity = velocity;
      bodyPitch += (clamp(-accel * 0.004, -0.05, 0.05) - bodyPitch) * Math.min(dt * 5, 1);
      bodyRoll += (-steering * speedRatio * 0.05 - bodyRoll) * Math.min(dt * 4, 1);
      const swayGroup = player.userData.sway as THREE.Object3D;
      swayGroup.rotation.x = bodyPitch;
      swayGroup.rotation.z = bodyRoll;
      for (const hub of player.userData.frontHubs as THREE.Object3D[]) hub.rotation.y = -steering * 0.38;
      const proceduralTail = player.userData.tail as THREE.MeshStandardMaterial | undefined;
      if (proceduralTail) proceduralTail.emissiveIntensity = accel < -2 ? 2.4 : isNight ? 1.1 : 0.45;
      const brakeMaterial = player.userData.brakeMaterial as THREE.MeshStandardMaterial | null;
      if (brakeMaterial?.emissive) {
        brakeMaterial.emissiveIntensity =
          accel < -2.3 ? 3.2 : Number(brakeMaterial.userData.originalEmissiveIntensity ?? 0.3);
      }
      const headlightMaterial = player.userData.lamp as THREE.MeshStandardMaterial | null;
      if (headlightMaterial?.emissive) headlightMaterial.emissiveIntensity = isNight ? 2.4 : 0.2;

      sun.position.copy(player.position).add(sunOffset);
      sun.target.position.copy(player.position);
      sun.target.updateMatrixWorld();

      if (cameraInterior) {
        const insideOffset = new THREE.Vector3(0, 1.4, -0.1).applyAxisAngle(yAxis, player.rotation.y);
        camera.position.copy(player.position).add(insideOffset);
      } else {
        const rotatedOffset = cameraOffset
          .clone()
          .setZ(cameraOffset.z + speedRatio * 1.8)
          .applyAxisAngle(yAxis, player.rotation.y);
        camera.position.lerp(
          player.position.clone().add(rotatedOffset),
          Math.min(dt * (3.2 + speedRatio * 1.6), 1),
        );
        camera.position.y = Math.max(camera.position.y, 1.3);
      }
      const targetFov = (cameraInterior ? 66 : 56) + speedRatio * 12;
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov += (targetFov - camera.fov) * Math.min(dt * 3, 1);
        camera.updateProjectionMatrix();
      }
      const lookTarget = player.position
        .clone()
        .add(
          playerForward
            .clone()
            .multiplyScalar(cameraInterior ? 8 : 5)
            .add(new THREE.Vector3(0, cameraInterior ? 1.25 : 1.15, 0)),
        );
      if (speedRatio > 0.5 && !cameraInterior) {
        lookTarget.y += Math.sin(now * 0.05) * 0.012 * speedRatio;
      }
      camera.lookAt(lookTarget);
      skyDome.group.position.copy(camera.position);
      renderer.render(scene, camera);
    };
    animationId = requestAnimationFrame(tick);

    return () => {
      active = false;
      assetAbort.abort();
      cancelAnimationFrame(animationId);
      resizeObserver.disconnect();
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          if (!isSharedVehicleGeometry(object.geometry)) object.geometry.dispose();
          const materials = Array.isArray(object.material)
            ? object.material
            : [object.material];
          materials.forEach((material) => material.dispose());
        }
      });
      scene.environment?.dispose();
      loadedHdr?.dispose();
      loadedSurfaceTextures.forEach((texture) => texture.dispose());
      gltfOwnedMaterials.forEach((material) => material.dispose());
      gltfOwnedTextures.forEach((texture) => texture.dispose());
      renderer.dispose();
      renderer.domElement.remove();
      touch.clear();
      keys.clear();
    };
  }, [
    retryNonce,
    day,
    vehicle.color,
    vehicle.topSpeed,
    vehicle.acceleration,
    vehicle.category,
    vehicle.tiresUpgrade,
    vehicle.brakesUpgrade,
    vehicle.engineUpgrade,
    vehicle.suspensionUpgrade,
  ]);

  useEffect(() => {
    const canvas = fallbackCanvasRef.current;
    if (!canvas || !webGlFailed || !fallbackEnabled) return;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) return;

    const keys = new Set<string>();
    let velocity = 0;
    let steering = 0;
    let laneOffset = 0;
    let distance = 0;
    let lastFuelStep = 0;
    let lastTelemetryAt = 0;
    let animationId = 0;
    let lastFrame = performance.now();
    const keyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
        event.preventDefault();
      }
      if (key === 'h' && !event.repeat) hornRef.current();
      keys.add(key);
      if (key === 'r') velocity = 0;
    };
    const keyUp = (event: KeyboardEvent) => keys.delete(event.key.toLowerCase());
    window.addEventListener('keydown', keyDown, { passive: false });
    window.addEventListener('keyup', keyUp);

    const drawCar = (
      x: number,
      y: number,
      width: number,
      height: number,
      color: string,
      playerCar = false,
    ) => {
      context.save();
      context.translate(x, y);
      if (playerCar) context.rotate(steering * 0.055);
      const w = width;
      const h = height;
      context.fillStyle = '#172626';
      context.fillRect(-w * 0.52, -h * 0.27, w * 0.14, h * 0.36);
      context.fillRect(w * 0.38, -h * 0.27, w * 0.14, h * 0.36);
      context.fillRect(-w * 0.52, h * 0.42, w * 0.14, h * 0.35);
      context.fillRect(w * 0.38, h * 0.42, w * 0.14, h * 0.35);
      context.beginPath();
      context.moveTo(-w * 0.43, h * 0.72);
      context.lineTo(-w * 0.5, -h * 0.08);
      context.lineTo(-w * 0.32, -h * 0.55);
      context.lineTo(-w * 0.19, -h * 0.72);
      context.lineTo(w * 0.19, -h * 0.72);
      context.lineTo(w * 0.32, -h * 0.55);
      context.lineTo(w * 0.5, -h * 0.08);
      context.lineTo(w * 0.43, h * 0.72);
      context.closePath();
      context.fillStyle = color;
      context.fill();
      context.strokeStyle = '#f1ead46b';
      context.lineWidth = 1.2;
      context.stroke();
      context.beginPath();
      context.moveTo(-w * 0.31, -h * 0.39);
      context.lineTo(-w * 0.22, -h * 0.61);
      context.lineTo(w * 0.22, -h * 0.61);
      context.lineTo(w * 0.31, -h * 0.39);
      context.closePath();
      context.fillStyle = '#263f45';
      context.fill();
      context.fillStyle = playerCar ? '#f15c46' : '#f1ca81';
      context.fillRect(-w * 0.37, h * 0.47, w * 0.16, h * 0.1);
      context.fillRect(w * 0.21, h * 0.47, w * 0.16, h * 0.1);
      context.restore();
    };

    const tick = (now: number) => {
      animationId = requestAnimationFrame(tick);
      const dt = Math.min((now - lastFrame) / 1000, 0.05);
      lastFrame = now;
      const width = Math.max(1, canvas.clientWidth);
      const height = Math.max(1, canvas.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }
      context.setTransform(dpr, 0, 0, dpr, 0, 0);

      const throttle = keys.has('w') || keys.has('arrowup') || touchControls.current.has('throttle');
      const brake = keys.has('s') || keys.has('arrowdown') || touchControls.current.has('brake');
      const left = keys.has('a') || keys.has('arrowleft') || touchControls.current.has('left');
      const right = keys.has('d') || keys.has('arrowright') || touchControls.current.has('right');
      if (activeRef.current && fuelRef.current > 0) {
        if (throttle) velocity += clamp(30 / vehicle.acceleration, 1.5, 4.2) * dt;
        const brakeStrength = 22 + (vehicle.brakesUpgrade ?? 0) * 3;
        if (brake) velocity -= (velocity > 0 ? brakeStrength : 12) * dt;
        if (!throttle && !brake) velocity *= Math.max(0, 1 - dt * 0.42);
        velocity = clamp(velocity, -8, vehicle.topSpeed / 3.6);
        steering +=
          ((Number(right) - Number(left)) - steering) *
          Math.min(dt * (4 + (vehicle.tiresUpgrade ?? 0) * 0.25), 1);
        laneOffset += velocity * dt;
        distance += Math.abs(velocity) * dt;
        if (now - lastTelemetryAt > 220) {
          speedCallback.current(Math.round(Math.abs(velocity) * 3.6));
          lastTelemetryAt = now;
        }
        if (distance >= 350 && now - lastFuelStep > 4500) {
          fuelCallback.current(0.07);
          distance = 0;
          lastFuelStep = now;
        }
      } else {
        velocity *= Math.max(0, 1 - dt * 1.7);
      }

      const horizon = height * 0.4;
      const sky = context.createLinearGradient(0, 0, 0, horizon);
      const isNight = day % 5 === 0;
      sky.addColorStop(0, isNight ? '#172434' : '#92a99f');
      sky.addColorStop(1, isNight ? '#506273' : '#c4c7ae');
      context.fillStyle = sky;
      context.fillRect(0, 0, width, horizon + 3);
      context.fillStyle = isNight ? '#e3d8b0' : '#ecd7a6';
      context.beginPath();
      context.arc(width * 0.79, height * 0.14, Math.max(8, width * 0.026), 0, Math.PI * 2);
      context.fill();

      const skylineWidth = width / 15;
      for (let index = 0; index < 18; index++) {
        const buildingX = (index / 18) * width;
        const buildingHeight = height * (0.08 + ((index * 17) % 10) / 100);
        context.fillStyle = ['#66786c', '#586b61', '#758276'][index % 3];
        context.fillRect(
          buildingX,
          horizon - buildingHeight,
          skylineWidth * (0.65 + (index % 4) * 0.1),
          buildingHeight,
        );
        context.fillStyle = isNight ? '#e9c978' : '#a7b5a5';
        for (let row = 0; row < 3; row++) {
          context.fillRect(
            buildingX + 4 + (row % 2) * 9,
            horizon - buildingHeight + 8 + row * 12,
            3,
            4,
          );
        }
      }

      const ground = context.createLinearGradient(0, horizon, 0, height);
      ground.addColorStop(0, isNight ? '#526155' : '#87937a');
      ground.addColorStop(1, isNight ? '#182526' : '#394b42');
      context.fillStyle = ground;
      context.fillRect(0, horizon, width, height - horizon);

      const center = width / 2 + steering * width * 0.055;
      const roadTop = horizon + height * 0.07;
      context.beginPath();
      context.moveTo(center - width * 0.095, roadTop);
      context.lineTo(center + width * 0.095, roadTop);
      context.lineTo(center + width * 0.53, height);
      context.lineTo(center - width * 0.53, height);
      context.closePath();
      context.fillStyle = isNight ? '#293436' : '#343a3a';
      context.fill();

      const roadEdge = context.createLinearGradient(0, horizon, 0, height);
      roadEdge.addColorStop(0, '#c3bd9d');
      roadEdge.addColorStop(1, '#e4d9ae');
      context.strokeStyle = roadEdge;
      context.lineWidth = Math.max(1, width * 0.002);
      context.beginPath();
      context.moveTo(center - width * 0.095, roadTop);
      context.lineTo(center - width * 0.53, height);
      context.moveTo(center + width * 0.095, roadTop);
      context.lineTo(center + width * 0.53, height);
      context.stroke();

      const dashSize = Math.max(8, height * 0.037);
      const dashGap = dashSize * 1.8;
      const dashOffset = (laneOffset * 1.8) % dashGap;
      for (let y = roadTop + dashOffset - dashGap; y < height; y += dashGap) {
        const t = (y - roadTop) / (height - roadTop);
        const dashWidth = Math.max(2, width * (0.003 + t * 0.012));
        const dashHeight = dashSize * Math.max(0.3, t + 0.3);
        context.fillStyle = '#e4dec5cc';
        context.fillRect(center - dashWidth / 2, y, dashWidth, dashHeight);
      }

      for (let index = 0; index < 3; index++) {
        const t = ((now / 6500 + index * 0.34) % 1);
        const y = roadTop + t * t * (height - roadTop);
        const x = center + (index % 2 === 0 ? -1 : 1) * width * (0.19 + t * 0.2);
        drawCar(x, y, width * (0.025 + t * 0.055), height * (0.035 + t * 0.08), ['#bd724a', '#728899', '#9f9f93'][index]);
      }

      drawCar(
        center + steering * width * 0.09,
        height * 0.81,
        Math.min(width * 0.2, 142),
        Math.min(height * 0.21, 126),
        vehicle.color,
        true,
      );
      if (isNight) {
        context.fillStyle = '#ffe0a21c';
        context.beginPath();
        context.moveTo(center - width * 0.18, height * 0.7);
        context.lineTo(center + width * 0.18, height * 0.7);
        context.lineTo(center + width * 0.48, horizon + height * 0.06);
        context.lineTo(center - width * 0.48, horizon + height * 0.06);
        context.fill();
      }
    };
    animationId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(animationId);
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      keys.clear();
    };
  }, [
    webGlFailed,
    fallbackEnabled,
    active,
    day,
    vehicle.color,
    vehicle.topSpeed,
    vehicle.acceleration,
    vehicle.tiresUpgrade,
    vehicle.brakesUpgrade,
  ]);

  const setControl = (control: TouchControl, pressed: boolean) => {
    if (pressed) touchControls.current.add(control);
    else touchControls.current.delete(control);
  };

  return (
    <div
      className={`world-frame ${active ? 'world-active' : ''} ${
        rendererMode === 'webgl' || rendererMode === 'fallback' ? 'world-driving-active' : ''
      }`}
      data-renderer={webGlFailed ? (fallbackEnabled ? 'fallback' : 'unavailable') : rendererMode}
      data-model-status={modelStatus}
      data-testid="game-world-renderer"
    >
      <div className="game-world-host" ref={hostRef} />
      {webGlFailed && fallbackEnabled && (
        <canvas
          className="world-fallback-canvas"
          ref={fallbackCanvasRef}
          aria-label="WebGL kullanılamıyor; sürüş yedek görünümü"
        />
      )}
      {!webGlFailed && modelStatus !== 'ready' && (
        <div className={`hd-model-status hd-model-${modelStatus}`} role="status" aria-live="polite">
          <span className="hd-model-status-light" />
          {modelStatus === 'loading' ? (
            <span>{vehicle.category} gövdesi ve çevre görselleri hazırlanıyor</span>
          ) : modelStatus === 'error' ? (
            <>
              <span>Konsept araç alınamadı · özgün {vehicle.category.toLocaleLowerCase('tr-TR')} gövde kullanılıyor</span>
              <button type="button" onClick={() => {
                setModelStatus('loading');
                setRetryNonce((value) => value + 1);
              }} data-testid="button-retry-model">Yeniden dene</button>
            </>
          ) : (
            <span>Özgün {vehicle.category.toLocaleLowerCase('tr-TR')} gövde</span>
          )}
        </div>
      )}
      {!webGlFailed && modelStatus === 'ready' && sceneAssetWarning && (
        <div className="hd-model-status hd-model-error" role="status">
          <span className="hd-model-status-light" />
          <span>Çevre dosyalarından biri alınamadı; yerel yol yüzeyi korundu.</span>
          <button type="button" onClick={() => {
            setModelStatus('loading');
            setRetryNonce((value) => value + 1);
          }} data-testid="button-retry-scene-assets">Yeniden dene</button>
        </div>
      )}
      <div className="world-action-bar" aria-label="Sahne seçenekleri">
        {!webGlFailed && (
          <>
            <button type="button" onClick={() => cameraControlRef.current()} aria-label="Kamera görünümünü değiştir" title="Kamera · C" data-testid="button-camera-mode">
              {cameraMode === 'follow' ? 'KOKPİT' : 'TAKİP'}
            </button>
            <button
              type="button"
              onClick={() => {
                const target = hostRef.current?.closest<HTMLElement>('.drive-scene') ??
                  hostRef.current?.parentElement;
                if (target?.requestFullscreen) void target.requestFullscreen().catch(() => undefined);
              }}
              aria-label="Tam ekran"
              title="Tam ekran"
              data-testid="button-world-fullscreen"
            >
              TAM EKRAN
            </button>
          </>
        )}
        <button type="button" onClick={() => setCreditsOpen(true)} aria-label="Görsel kaynaklar ve lisanslar" data-testid="button-world-credits">
          KAYNAKLAR
        </button>
      </div>
      {webGlFailed && !fallbackEnabled && (
        <section className="graphics-diagnostic" role="alert" data-testid="graphics-diagnostic">
          <span className="graphics-diagnostic-kicker">3D GRAFİK BAŞLATILAMADI</span>
          <h2>3D grafik desteği kullanılamıyor.</h2>
          <p>
            Gerçek zamanlı 3D sürüş için WebGL 2 ve donanım hızlandırması gerekir. Tarayıcı
            ayarlarından donanım hızlandırmayı açıp yeniden deneyin.
          </p>
          {modelStatus === 'error' && (
            <p className="graphics-asset-warning">Araç veya çevre dosyası indirilemedi. Bağlantıyı kontrol edip yeniden deneyin.</p>
          )}
          <div className="graphics-diagnostic-actions">
            <button type="button" className="diagnostic-primary" onClick={() => {
              setFallbackEnabled(false);
              setWebGlFailed(false);
              setRendererMode('unavailable');
              setModelStatus('loading');
              setRetryNonce((value) => value + 1);
            }} data-testid="button-retry-webgl">3D’yi yeniden dene</button>
            <a href={window.location.href} target="_blank" rel="noreferrer" data-testid="link-open-new-tab">Yeni sekmede aç</a>
            {!fallbackEnabled ? (
              <button type="button" onClick={() => {
                setFallbackEnabled(true);
                setRendererMode('fallback');
              }} data-testid="button-enable-2d">Basit 2D demo kullan</button>
            ) : (
              <button type="button" onClick={() => {
                setFallbackEnabled(false);
                setRendererMode('unavailable');
              }} data-testid="button-disable-2d">2D demoyu kapat</button>
            )}
          </div>
        </section>
      )}
      {webGlFailed && fallbackEnabled && (
        <div className="fallback-mode-banner" role="status">
          <strong>2D DEMO · GERÇEK 3D DEĞİL</strong>
          <span>WebGL 2 veya donanım hızlandırması bulunamadı.</span>
          <button type="button" onClick={() => {
            setFallbackEnabled(false);
            setRendererMode('unavailable');
          }} data-testid="button-disable-2d">2D demoyu kapat</button>
        </div>
      )}
      <div className="world-location" aria-hidden="true">
        <span className="location-pulse" />
        İstanbul · Galata çevresi
      </div>
      <div className="world-car-tag">
        <span className="car-tag-dot" style={{ backgroundColor: vehicle.color }} />
        <span><strong>{vehicle.name}</strong><small>{modelStatus === 'ready' ? 'Lisanslı spor konsept · performans: seçili araç' : `Özgün ${vehicle.category.toLocaleLowerCase('tr-TR')} gövde · performans: seçili araç`}</small></span>
      </div>
      <div className="touch-controls" aria-label="Dokunmatik sürüş kontrolleri">
        <div className="touch-steering">
          <button
            aria-label="Sola dön"
            data-testid="drive-left"
            onPointerDown={() => setControl('left', true)}
            onPointerUp={() => setControl('left', false)}
            onPointerCancel={() => setControl('left', false)}
            onPointerLeave={() => setControl('left', false)}
          >
            ←
          </button>
          <button
            aria-label="Sağa dön"
            data-testid="drive-right"
            onPointerDown={() => setControl('right', true)}
            onPointerUp={() => setControl('right', false)}
            onPointerCancel={() => setControl('right', false)}
            onPointerLeave={() => setControl('right', false)}
          >
            →
          </button>
        </div>
        <button
          className="horn-control"
          aria-label="Korna çal"
          data-testid="drive-horn"
          onPointerDown={(event) => {
            event.preventDefault();
            hornRef.current();
          }}
        >
          KORNA
        </button>
        <div className="touch-pedals">
          <button
            aria-label="Fren"
            data-testid="drive-brake"
            className="pedal-brake"
            onPointerDown={() => setControl('brake', true)}
            onPointerUp={() => setControl('brake', false)}
            onPointerCancel={() => setControl('brake', false)}
            onPointerLeave={() => setControl('brake', false)}
          >
            FREN
          </button>
          <button
            aria-label="Gaz"
            data-testid="drive-throttle"
            className="pedal-gas"
            onPointerDown={() => setControl('throttle', true)}
            onPointerUp={() => setControl('throttle', false)}
            onPointerCancel={() => setControl('throttle', false)}
            onPointerLeave={() => setControl('throttle', false)}
          >
            GAZ
          </button>
        </div>
      </div>
      <div className="world-key-hint" aria-hidden="true">
        {webGlFailed
          ? 'WASD sürüş · H korna · R kurtarma'
          : 'WASD sürüş · C kamera · H korna · R kurtarma'}
      </div>
      {creditsOpen && (
        <div className="asset-credits-backdrop" role="presentation" onClick={() => setCreditsOpen(false)}>
          <section className="asset-credits-dialog" role="dialog" aria-modal="true" aria-labelledby="asset-credits-title" onClick={(event) => event.stopPropagation()} data-testid="asset-credits-dialog">
            <button type="button" className="asset-credits-close" onClick={() => setCreditsOpen(false)} aria-label="Kaynakları kapat">×</button>
            <span className="graphics-diagnostic-kicker">GÖRSEL KAYNAKLAR</span>
            <h2 id="asset-credits-title">Sahnenin kaynakları</h2>
            <p>Bu varlıklar uzaktaki kaynaklardan alınır ve ilk indirmeden sonra bu tarayıcıda önbelleğe alınır.</p>
            {ASSET_CREDITS.map((credit) => (
              <article className="asset-credit-item" key={credit.title}>
                <strong>{credit.title}</strong>
                <span>{credit.author} · {credit.license}</span>
                <small>{credit.changes}</small>
                <a href={credit.url} target="_blank" rel="noreferrer">Kaynak ve lisans bilgisi</a>
              </article>
            ))}
            <a className="asset-credit-file-link" href={`${import.meta.env.BASE_URL}asset-credits.txt`} target="_blank" rel="noreferrer">Tam atıf dosyasını aç</a>
            <small className="asset-concept-note">Araç, yüksek detaylı bir konsept gövde görselleştirmesidir; oyun performans değerleri seçili galeri aracına aittir.</small>
          </section>
        </div>
      )}
    </div>
  );
}
