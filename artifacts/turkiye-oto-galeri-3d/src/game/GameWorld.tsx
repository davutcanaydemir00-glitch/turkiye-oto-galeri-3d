import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { TextureLoader } from 'three';
import { DEFAULT_VISUAL_PROFILE } from './types';
import type { Vehicle, VehicleVisualProfile } from './types';
import { ASSET_CREDITS, REALISM_ASSETS, loadCachedAsset } from './realismAssets';
import { buildVehicle, createCity, createEnvironment, createPedestrian, createSky } from './sceneKit';
import { disposeVehicleMaterials, isSharedVehicleGeometry } from './vehicleGeometry';
import { initialTrafficPosition, isImpactEligible, trafficPositionAt } from './driveSafety';
import {
  clearFleetLoadError,
  createFleetVehicle,
  disposeFleetVehicle,
  FLEET_ASSET_IDS,
  getFleetAssetIdForProfile,
  getFleetProfileLabel,
  loadFleetTemplate,
  type FleetAssetId,
} from './fleetAssets';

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
type FleetLoadStatus = 'loading' | 'ready' | 'error';
type FleetLoadProgress = { status: FleetLoadStatus; loaded: number; total: number; failed: FleetAssetId[] };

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
  const [graphicsLost, setGraphicsLost] = useState(false);
  const [rendererMode, setRendererMode] = useState<RendererMode>('unavailable');
  const [modelStatus, setModelStatus] = useState<ModelStatus>('loading');
  const [sceneAssetWarning, setSceneAssetWarning] = useState(false);
  const [fleetProgress, setFleetProgress] = useState<FleetLoadProgress>({
    status: 'loading',
    loaded: 0,
    total: FLEET_ASSET_IDS.length,
    failed: [],
  });
  const [fallbackEnabled, setFallbackEnabled] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [fleetRetryNonce, setFleetRetryNonce] = useState(0);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [cameraMode, setCameraMode] = useState<'follow' | 'interior'>('follow');
  const speedCallback = useRef(onSpeed);
  const fuelCallback = useRef(onFuelUse);
  const crashCallback = useRef(onCrash);
  const activeRef = useRef(active);
  const graphicsLostRef = useRef(false);
  const vehicleDynamicsRef = useRef(vehicle);
  const colorRef = useRef(vehicle.color);
  const fuelRef = useRef(vehicle.fuel);
  const touchControls = useRef(new Set<TouchControl>());
  const audioContextRef = useRef<AudioContext | null>(null);
  const hornRef = useRef<() => void>(() => {});
  const cameraControlRef = useRef<() => void>(() => {});
  vehicleDynamicsRef.current = vehicle;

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

  const retryFleetModels = () => {
    const retryIds = new Set(fleetProgress.failed);
    const selectedAsset = getFleetAssetIdForProfile(vehicle.visualProfile ?? DEFAULT_VISUAL_PROFILE[vehicle.category]);
    if (modelStatus === 'error') retryIds.add(selectedAsset);
    if (!retryIds.size) retryIds.add(selectedAsset);
    retryIds.forEach(clearFleetLoadError);
    setModelStatus('loading');
    setFleetRetryNonce((value) => value + 1);
    setRetryNonce((value) => value + 1);
  };

  useEffect(() => {
    let mounted = true;
    const succeeded = new Set<FleetAssetId>();
    const failed = new Set<FleetAssetId>();
    const publish = () => {
      const status: FleetLoadStatus = failed.size > 0
        ? 'error'
        : succeeded.size === FLEET_ASSET_IDS.length
          ? 'ready'
          : 'loading';
      setFleetProgress({
        status,
        loaded: succeeded.size,
        total: FLEET_ASSET_IDS.length,
        failed: Array.from(failed),
      });
    };
    setFleetProgress({ status: 'loading', loaded: 0, total: FLEET_ASSET_IDS.length, failed: [] });
    const selectedAssetId = getFleetAssetIdForProfile(vehicle.visualProfile ?? DEFAULT_VISUAL_PROFILE[vehicle.category]);
    const orderedAssets = [
      selectedAssetId,
      ...FLEET_ASSET_IDS.filter((id) => id !== selectedAssetId),
    ];
    orderedAssets.forEach((id) => {
      void loadFleetTemplate(id).then(() => {
        if (!mounted) return;
        succeeded.add(id);
        failed.delete(id);
        publish();
      }).catch(() => {
        if (!mounted) return;
        if (!succeeded.has(id)) failed.add(id);
        publish();
      });
    });
    return () => { mounted = false; };
  }, [fleetRetryNonce, vehicle.category, vehicle.visualProfile]);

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
    setGraphicsLost(false);
    graphicsLostRef.current = false;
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
    let contextLost = false;
    const assetAbort = new AbortController();
    const loadedSurfaceTextures: THREE.Texture[] = [];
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
    proceduralPlayer.userData.proceduralPlaceholder = true;
    const player = new THREE.Group();
    const contactShadow = proceduralPlayer.children.find((child) => child instanceof THREE.Mesh && child.userData.contactShadow);
    if (contactShadow) {
      proceduralPlayer.remove(contactShadow);
      player.add(contactShadow);
    }
    player.add(proceduralPlayer);
    player.userData.wheels = proceduralPlayer.userData.wheels;
    player.userData.frontHubs = proceduralPlayer.userData.frontHubs;
    player.userData.sway = proceduralPlayer.userData.sway;
    player.userData.tail = proceduralPlayer.userData.tail;
    player.userData.lamp = proceduralPlayer.userData.lamp;
    player.userData.paintMaterials = proceduralPlayer.userData.paintMaterials;
    player.userData.proceduralModel = proceduralPlayer;
    player.position.set(0, 0, -1);
    scene.add(player);
    let followCameraOffset = new THREE.Vector3(1, 2.8, 7.2);
    let interiorOffset = new THREE.Vector3(0, 1.25, -0.25);
    camera.position.copy(player.position).add(followCameraOffset);
    camera.lookAt(player.position.clone().add(new THREE.Vector3(0, 1, -2.1)));
    let headlightSpot: THREE.SpotLight | null = null;
    if (isNight) {
      headlightSpot = new THREE.SpotLight('#ffe7bd', 120, 60, 0.5, 0.7, 1.2);
      headlightSpot.position.set(0, 0.8, -1.9);
      headlightSpot.target.position.set(0, 0.35, -18);
      player.add(headlightSpot, headlightSpot.target);
    }
    const fleetInstances = new Set<THREE.Group>();
    const parkedColliderMap = new Map<THREE.Group, THREE.Box3>();
    const reportedFleetErrors = new Set<FleetAssetId>();
    const installFleetModel = (container: THREE.Group, instance: THREE.Group, isPlayer: boolean) => {
      if (!active || contextLost) {
        disposeFleetVehicle(instance);
        return;
      }
      const bounds = new THREE.Box3().setFromObject(instance);
      const size = bounds.getSize(new THREE.Vector3());
      const placeholder = container.children.find((child) => child.userData.proceduralPlaceholder) as THREE.Group | undefined;
      container.add(instance);
      if (placeholder) {
        container.remove(placeholder);
        disposeVehicleMaterials(placeholder);
      }
      Object.assign(container.userData, {
        wheels: instance.userData.wheels,
        frontHubs: instance.userData.frontHubs,
        sway: instance.userData.sway,
        tail: instance.userData.tail,
        lamp: instance.userData.lamp,
        paintMaterials: instance.userData.paintMaterials,
        brakeMaterial: instance.userData.brakeMaterial,
        fleetAssetId: instance.userData.fleetAssetId,
        fleetModel: instance,
        fleetOwnedMaterials: instance.userData.fleetOwnedMaterials,
      });
      fleetInstances.add(instance);
      if (isPlayer) {
        followCameraOffset.set(
          clamp(size.x * 0.5, 0.9, 1.15),
          clamp(size.y * 1.35, 2.6, 3.2),
          clamp(size.z * 1.55, 6.8, 8),
        );
        const isHypercarHoodView = getFleetAssetIdForProfile(
          vehicle.visualProfile ?? DEFAULT_VISUAL_PROFILE[vehicle.category],
        ) === 'hypercar';
        const cockpitForwardRatio = isHypercarHoodView
          ? 0.27
          : vehicle.category === 'Hafif ticari' ? 0.32 : 0.13;
        interiorOffset.set(
          0,
          isHypercarHoodView
            ? clamp(size.y * 0.95, 0.95, 1.15)
            : clamp(size.y * 0.62, 0.82, 1.7),
          -size.z * cockpitForwardRatio,
        );
        camera.position.copy(player.position).add(
          followCameraOffset.clone().applyAxisAngle(yAxis, player.rotation.y),
        );
        camera.lookAt(player.position.clone().add(new THREE.Vector3(0, 1.05, -2.1)));
        if (headlightSpot) {
          headlightSpot.position.set(0, clamp(size.y * 0.48, 0.68, 1.45), bounds.min.z + 0.25);
          headlightSpot.target.position.set(0, 0.28, bounds.min.z - 18);
        }
        const lamp = instance.userData.lamp as THREE.MeshStandardMaterial | null;
        if (lamp?.emissive) lamp.emissiveIntensity = isNight ? 2.4 : 0.2;
        setModelStatus('ready');
      }
      const collider = parkedColliderMap.get(container);
      if (collider) collider.setFromObject(container).expandByScalar(0.1);
    };
    const scheduleFleetModel = (
      container: THREE.Group,
      category: Vehicle['category'],
      color: string,
      upgrades: { tiresUpgrade?: number; brakesUpgrade?: number; suspensionUpgrade?: number },
      isPlayer = false,
      visualProfile?: VehicleVisualProfile,
    ) => {
      const resolvedProfile = visualProfile ?? DEFAULT_VISUAL_PROFILE[category];
      const assetId = getFleetAssetIdForProfile(resolvedProfile);
      void loadFleetTemplate(assetId)
        .then(() => createFleetVehicle(assetId, color, {
          tiresUpgrade: upgrades.tiresUpgrade,
          brakeUpgrade: upgrades.brakesUpgrade,
          suspensionUpgrade: upgrades.suspensionUpgrade,
          visualProfile: resolvedProfile,
        }))
        .then((instance) => installFleetModel(container, instance, isPlayer))
        .catch((error: unknown) => {
          if (!active) return;
          console.error(`Yetkili ${assetId} araç modeli yüklenemedi.`, error);
          if (!reportedFleetErrors.has(assetId)) {
            reportedFleetErrors.add(assetId);
          }
          if (isPlayer) setModelStatus('error');
        });
    };
    scheduleFleetModel(
      player,
      vehicle.category,
      colorRef.current,
      vehicle,
      true,
      vehicle.visualProfile ?? DEFAULT_VISUAL_PROFILE[vehicle.category],
    );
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
    void Promise.all([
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
    ]).then(([colorMap, normalMap, roughnessMap, hdrResult]) => {
      if (!active || contextLost) {
        colorMap?.dispose();
        normalMap?.dispose();
        roughnessMap?.dispose();
        hdrResult?.dispose();
        return;
      }
      if (!colorMap || !normalMap || !roughnessMap || (!isNight && !hdrResult)) setSceneAssetWarning(true);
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
    }).catch(() => {
      if (active && !contextLost) setSceneAssetWarning(true);
    });
    const makeVehicleContainer = (category: Vehicle['category'], color: string, worldScale: number) => {
      const placeholder = buildVehicle(
        color,
        1,
        0,
        category,
        0,
        0,
        0,
        false,
      );
      placeholder.userData.proceduralPlaceholder = true;
      const container = new THREE.Group();
      container.scale.setScalar(worldScale);
      container.add(placeholder);
      Object.assign(container.userData, {
        wheels: placeholder.userData.wheels,
        frontHubs: placeholder.userData.frontHubs,
        sway: placeholder.userData.sway,
        tail: placeholder.userData.tail,
        lamp: placeholder.userData.lamp,
        paintMaterials: placeholder.userData.paintMaterials,
        proceduralModel: placeholder,
      });
      return container;
    };
    const showroom = [
      { color: '#2f6676', x: -19.5, z: -9.5, cat: 'SUV' as const, profile: 'suv-adventure' as const },
      { color: '#e8ecea', x: -12, z: -10, cat: 'Spor otomobil' as const, profile: 'hypercar-track' as const },
    ];
    for (const s of showroom) {
      const display = makeVehicleContainer(s.cat, s.color, 1);
      display.position.set(s.x, 0, s.z);
      display.rotation.y = Math.PI + (s.x < -15 ? 0.35 : -0.3);
      scene.add(display);
      display.updateMatrixWorld(true);
      const displayObstacle = new THREE.Box3().setFromObject(display);
      obstacles.push(displayObstacle);
      parkedColliderMap.set(display, displayObstacle);
      scheduleFleetModel(display, s.cat, s.color, {}, false, s.profile);
    }
    const parkedColors = ['#8a8e90', '#7a2e2a', '#d8d3c6', '#2f4254', '#a58a60', '#51604f'];
    const parkedCats = ['Sedan', 'Hatchback', 'SUV', 'Sedan', 'Hatchback', 'Pickup'] as const;
    parkedColors.forEach((color, i) => {
      const parked = makeVehicleContainer(parkedCats[i], color, 0.84);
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
      const parkedObstacle = new THREE.Box3().setFromObject(parked).expandByScalar(0.1);
      obstacles.push(parkedObstacle);
      parkedColliderMap.set(parked, parkedObstacle);
      scheduleFleetModel(parked, parkedCats[i], color, {});
    });
    const trafficCars: Array<{ car: THREE.Group; lane: number; phase: number; dir: number; yieldedX: number | null }> = [];
    const trafficCats = ['Sedan', 'Hatchback', 'SUV', 'Hafif ticari', 'Sedan', 'Pickup'] as const;
    for (let i = 0; i < 9; i++) {
      const colors = ['#b57a43', '#477374', '#c0c3bb', '#788b9b', '#7a3d3a', '#d6d2c4'];
      const category = trafficCats[i % trafficCats.length];
      const color = colors[i % colors.length];
      const car = makeVehicleContainer(category, color, 0.84);
      const lane = [-60, -30, 0, 30, 60][i % 5];
      scene.add(car);
      const dir = i % 3 === 2 ? -1 : 1;
      const initialPosition = initialTrafficPosition(i, lane, dir);
      car.position.set(initialPosition.x, 0, initialPosition.z);
      trafficCars.push({ car, lane, phase: i * 21, dir, yieldedX: null });
      scheduleFleetModel(car, category, color, {});
    }
    const trafficEpoch = performance.now();
    for (const assetId of FLEET_ASSET_IDS) {
      void loadFleetTemplate(assetId).catch((error: unknown) => {
        if (!active || reportedFleetErrors.has(assetId)) return;
        reportedFleetErrors.add(assetId);
        console.error(`Yetkili ${assetId} araç modeli ön yüklenemedi.`, error);
      });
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
    let collisionLatched = false;
    let lastTelemetryAt = 0;
    let cameraInterior = false;
    let lastVelocity = 0;
    let bodyPitch = 0;
    let bodyRoll = 0;
    let animationId = 0;
    let lastFrame = performance.now();
    const playerForward = new THREE.Vector3(0, 0, -1);

    const keyDown = (event: KeyboardEvent) => {
      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(
          event.key,
        )
      ) {
        event.preventDefault();
      }
      if (contextLost) return;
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
    const handleContextLost = (event: Event) => {
      event.preventDefault();
      if (contextLost) return;
      contextLost = true;
      graphicsLostRef.current = true;
      cancelAnimationFrame(animationId);
      keys.clear();
      touch.clear();
      speedCallback.current(0);
      setGraphicsLost(true);
      setWebGlFailed(true);
      setRendererMode('unavailable');
      setModelStatus('procedural');
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);

    const resizeObserver = new ResizeObserver(() => {
      if (contextLost) return;
      const width = host.clientWidth;
      const height = Math.max(host.clientHeight, 1);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    });
    resizeObserver.observe(host);

    const tick = (now: number) => {
      if (contextLost) return;
      animationId = requestAnimationFrame(tick);
      const dt = Math.min((now - lastFrame) / 1000, 0.05);
      lastFrame = now;
      trafficCars.forEach((t) => {
        const nominal = trafficPositionAt(now - trafficEpoch, t.phase, t.dir, t.lane);
        const nominalX = nominal.x;
        const trafficZ = nominal.z;
        const nearCrossing = Math.abs(player.position.z - trafficZ) < 7.5;
        if (nearCrossing && Math.abs(nominalX - player.position.x) < 6) {
          if (t.yieldedX === null) {
            t.yieldedX = player.position.x + (nominalX < player.position.x ? -4.2 : 4.2);
          }
        } else if (!nearCrossing || Math.abs(nominalX - player.position.x) > 8) {
          t.yieldedX = null;
        }
        t.car.position.set(t.yieldedX ?? nominalX, 0, trafficZ);
        t.car.rotation.y = t.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
        for (const wheel of t.car.userData.wheels as THREE.Object3D[]) wheel.rotation.x -= 5 * dt * 2.8;
      });

      if (activeRef.current && fuelRef.current > 0) {
        const dynamics = vehicleDynamicsRef.current;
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
          velocity += clamp(30 / dynamics.acceleration, 1.5, 4.2) * dt;
        }
        const brakeStrength = 29 + (dynamics.brakesUpgrade ?? 0) * 4;
        if (brake) velocity -= (velocity > 0 ? brakeStrength : 14) * dt;
        if (!throttle && !brake) velocity *= Math.max(0, 1 - dt * 0.5);
        if (handbrake) velocity *= Math.max(0, 1 - dt * 1.4);
        velocity = clamp(velocity, -8, dynamics.topSpeed / 3.6);

        const steeringInput = Number(right) - Number(left);
        steering += (steeringInput - steering) * Math.min(dt * 5, 1);
        const steeringScale = Math.min(1, Math.abs(velocity) / 6);
        player.rotation.y -=
          steering *
          steeringScale *
          dt *
          (velocity < 0 ? -1 : 1) *
          (1.35 + (dynamics.tiresUpgrade ?? 0) * 0.09);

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
        const collided = hitBuilding || hitTraffic;
        const movedThisFrame = previous.distanceToSquared(player.position) > 0.0004;
        const impactSpeed = Math.abs(velocity);
        if (collided && movedThisFrame) {
          player.position.copy(previous);
          velocity *= -0.17;
          if (isImpactEligible(impactSpeed, collisionLatched, now - lastCrashAt)) {
            lastCrashAt = now;
            collisionLatched = true;
            crashCallback.current();
          }
        } else if (!collided && !throttle && !brake && !left && !right) {
          collisionLatched = false;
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

      const topMs = vehicleDynamicsRef.current.topSpeed / 3.6;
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
        const insideOffset = interiorOffset.clone().applyAxisAngle(yAxis, player.rotation.y);
        camera.position.copy(player.position).add(insideOffset);
      } else {
        const rotatedOffset = followCameraOffset
          .clone()
          .setZ(followCameraOffset.z + speedRatio * 0.8)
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
            .multiplyScalar(cameraInterior ? 8 : 2.2)
            .add(new THREE.Vector3(0, cameraInterior ? 1.25 : 1.15, 0)),
        );
      if (speedRatio > 0.5 && !cameraInterior) {
        lookTarget.y += Math.sin(now * 0.05) * 0.012 * speedRatio;
      }
      camera.lookAt(lookTarget);
      skyDome.group.position.copy(camera.position);
      try {
        renderer.render(scene, camera);
      } catch (error) {
        console.warn('3D çizimi durdu; grafik oturumu yeniden başlatılmalı.', error);
        handleContextLost(new Event('webglcontextlost', { cancelable: true }));
      }
    };
    animationId = requestAnimationFrame(tick);

    return () => {
      active = false;
      assetAbort.abort();
      cancelAnimationFrame(animationId);
      resizeObserver.disconnect();
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost, false);
      fleetInstances.forEach((instance) => disposeFleetVehicle(instance));
      fleetInstances.clear();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          if (!object.userData.fleetSharedGeometry && !isSharedVehicleGeometry(object.geometry)) object.geometry.dispose();
          const materials = Array.isArray(object.material)
            ? object.material
            : [object.material];
          if (!object.userData.fleetSharedMaterial) materials.forEach((material) => material.dispose());
        }
      });
      scene.environment?.dispose();
      loadedHdr?.dispose();
      loadedSurfaceTextures.forEach((texture) => texture.dispose());
      renderer.forceContextLoss();
      renderer.dispose();
      renderer.domElement.remove();
      touch.clear();
      keys.clear();
    };
  }, [
    retryNonce,
    day,
    vehicle.color,
    vehicle.id,
    vehicle.category,
    vehicle.visualProfile,
    vehicle.tiresUpgrade,
    vehicle.brakesUpgrade,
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
    if (graphicsLostRef.current && !fallbackEnabled) return;
    if (pressed) touchControls.current.add(control);
    else touchControls.current.delete(control);
  };

  return (
    <div
      className={`world-frame ${active ? 'world-active' : ''} ${
        rendererMode === 'webgl' || rendererMode === 'fallback' ? 'world-driving-active' : ''
      }`}
      data-renderer={graphicsLost ? 'lost' : webGlFailed ? (fallbackEnabled ? 'fallback' : 'unavailable') : rendererMode}
      data-model-status={modelStatus}
      data-fleet-status={fleetProgress.status}
      data-fleet-loaded={fleetProgress.loaded}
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
      {(modelStatus !== 'ready' || fleetProgress.status !== 'ready') && (
        <div className={`hd-model-status hd-model-${modelStatus === 'error' || fleetProgress.status === 'error' ? 'error' : 'loading'}`} role="status" aria-live="polite">
          <span className="hd-model-status-light" />
          {modelStatus === 'loading' ? (
            <span>{getFleetProfileLabel(vehicle.visualProfile ?? DEFAULT_VISUAL_PROFILE[vehicle.category])} yükleniyor · geçici araç gövdesi gösteriliyor</span>
          ) : modelStatus === 'error' ? (
            <span>{getFleetProfileLabel(vehicle.visualProfile ?? DEFAULT_VISUAL_PROFILE[vehicle.category])} alınamadı · geçici gövde gösteriliyor</span>
          ) : modelStatus === 'procedural' ? (
            <span>{graphicsLost ? '3D grafik oturumu kesildi · sürüş duraklatıldı' : 'WebGL yok · geçici sürüş görünümü kullanılıyor'}</span>
          ) : (
            null
          )}
          {fleetProgress.status === 'loading' && (
            <span className="fleet-load-meta">{fleetProgress.loaded}/{fleetProgress.total} temel 3D gövde hazırlanıyor</span>
          )}
          {fleetProgress.status === 'error' && (
            <span className="fleet-load-meta">{fleetProgress.loaded}/{fleetProgress.total} temel gövde hazır · {fleetProgress.failed.length} yükleme hatası</span>
          )}
          {(modelStatus === 'error' || fleetProgress.status === 'error') && (
            <button type="button" onClick={retryFleetModels} data-testid={modelStatus === 'error' ? 'button-retry-model' : 'button-retry-fleet-model'}>
              Yeniden dene
            </button>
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
              {cameraMode === 'follow'
                ? getFleetAssetIdForProfile(vehicle.visualProfile ?? DEFAULT_VISUAL_PROFILE[vehicle.category]) === 'hypercar'
                  ? 'KAPUT'
                  : 'KOKPİT'
                : 'TAKİP'}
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
          <h2>{graphicsLost ? '3D grafik oturumu kesildi.' : '3D grafik desteği kullanılamıyor.'}</h2>
          <p>
            {graphicsLost
              ? 'Grafik oturumu beklenmedik biçimde kapandı. Sürüş ve ekonomi durduruldu; yeni bir 3D oturumu başlatmayı deneyin.'
              : 'Gerçek zamanlı 3D sürüş için WebGL 2 ve donanım hızlandırması gerekir. Tarayıcı ayarlarından donanım hızlandırmayı açıp yeniden deneyin.'}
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
              setGraphicsLost(false);
              graphicsLostRef.current = false;
            }} data-testid="button-retry-webgl">{graphicsLost ? '3D oturumunu yeniden başlat' : '3D’yi yeniden dene'}</button>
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
        <span><strong>{vehicle.name}</strong><small>{modelStatus === 'ready' ? `${getFleetProfileLabel(vehicle.visualProfile ?? DEFAULT_VISUAL_PROFILE[vehicle.category])} · performans: seçili araç` : `${vehicle.category} geçici gövde · performans: seçili araç`}</small></span>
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
            <small className="asset-concept-note">50 model ve donanım seçeneği, 10 lisanslı temel 3D gövdeyle sunulur. Bazı seçenekler gövdeyi fiziksel trim geometrileriyle paylaşır; performans değerleri seçili galeri aracına aittir.</small>
          </section>
        </div>
      )}
    </div>
  );
}
