import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import CityMap from './CityMap';
import DealerComputer from './DealerComputer';
import { createDealership, DEALER_COMPUTER, DEALER_COMPUTER_REACH } from './dealership';
import {
  attendantServicePoint, FUEL_FLOW_PERCENT_PER_SECOND, FUEL_ORDER_AMOUNTS, FUEL_PRICE_PER_PERCENT, FUEL_SHOP_ITEMS,
  FUEL_SHOP_REACH, fuelOrderRoom, insideWashBay, litresFromPercent, nearestPumpStop, nearPump, PUMP_ATTENDANT_HOMES,
  WASH_DURATION_SECONDS, WASH_PRICE, type FuelOrder, type FuelShopItemId,
} from './serviceStations';
import { createStaffActor, type StaffActor } from './fuelStaff';
import * as THREE from 'three';
import { CITY_ASPHALT_Y, cityGroundHeight } from './cityLayout';
import { sweepVehicle, vehicleHitsWorld, vehicleIntersectsObstacle } from './worldCollisions';
import { createMarketPerson, type MarketPerson } from './marketPeople';
import type { WorldParking, WorldParkingPose } from './worldTrading';
import type { NegotiationResult } from './types';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { TextureLoader } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { DEFAULT_VISUAL_PROFILE } from './types';
import type { Vehicle, VehicleVisualProfile } from './types';
import type { MultiplayerBridge, MultiplayerPlayer } from './multiplayerTypes';
import { MULTIPLAYER_RACE_CHECKPOINTS } from './multiplayerTypes';
import {
  createRemoteActor, disposeRemoteActor, loadRemoteHuman, loadRemoteVehicle,
  updateRemoteActor, type RemoteActor,
} from './multiplayerActors';
import { ASSET_CREDITS, getOwnedGameAssetUrl, loadCachedAsset, REALISM_ASSETS } from './realismAssets';
import { buildVehicle, createCity, createEnvironment, createPedestrian, createSky } from './sceneKit';
import { disposeVehicleMaterials, isSharedVehicleGeometry } from './vehicleGeometry';
import { initialTrafficPosition, isImpactEligible, trafficPositionAt } from './driveSafety';
import { advanceCityTraffic, advanceTrafficClock, cityTrafficPhaseForPosition, trafficWheelRollRadians, wrapTrafficZ } from './trafficMotion';
import { getEngineTelemetry, getVehicleHandling, stepVehicleMotion, type DriveGear } from './vehicleDynamics';
import { SteeringWheel } from './SteeringWheel';
import { VehicleEngineAudio } from './engineAudio';
import { addCityTrafficSignals, createNonCityRegion, getRegionLabel, getRoadCenter } from './worldRegions';
import { resolveGraphicsQuality } from './worldPreferences';
import type { WorldPreferences } from './worldPreferences';
import { createSupplementalCabin } from './vehicleCabin';
import { CITY_AUTHORED_BUILDING_SITES, createCityAssetController } from './cityAssets';
import { createVehicleContactShadows } from './vehicleContactShadows';
import { controlsForPointers, releasePointer, resetWorldControls } from './touchControls';
import type { TouchControl } from './touchControls';
import {
  createIstanbulDistrict,
  ISTANBUL_START_POSITION,
  ISTANBUL_START_YAW,
  ISTANBUL_ROAD_SPACING,
  ISTANBUL_TRAFFIC_HALF_SPAN,
  ISTANBUL_WORLD_BOUNDS,
} from './istanbulDistrict';
import {
  canEnterVehicle,
  canWalkTo,
  findSafeExitPosition,
  snapshotParkedVehiclePose,
  WALKER_MODEL_FORWARD_OFFSET,
} from './journeyRules';
import { createFrameRateGovernor, effectiveRenderPixelRatio, MAX_RENDER_PIXELS } from './renderBudget';
import {
  clearFleetLoadError,
  createFleetVehicle,
  disposeFleetVehicle,
  setFleetDetailForDistance,
  getFleetAssetIdForProfile,
  getFleetProfileLabel,
  loadFleetTemplate,
  type FleetAssetId,
} from './fleetAssets';

type GameWorldProps = {
  characterId?: string;
  multiplayer: MultiplayerBridge;
  vehicle: Vehicle;
  marketCars: Vehicle[];
  ownedCars: Vehicle[];
  playerListedVehicleIds: string[];
  onPlayerListingIds: (ids: string[]) => void;
  listings: Record<string, number>;
  worldParking: WorldParking;
  buyerOffers: Record<string, number>;
  onPark: (id: string, pose: WorldParkingPose) => void;
  onSelect: (id: string) => void;
  onList: (id: string, price: number) => void;
  onCancelListing: (id: string) => void;
  onAcceptBuyer: (id: string, price: number) => void;
  onNegotiate: (id: string, price: number) => NegotiationResult;
  onBuy: (id: string, price?: number, pose?: WorldParkingPose) => void;
  onPreparePlayerMarket: () => Promise<number | null>;
  onApplyPlayerMarketSave: (save: import('./types').GameSave, revision: number) => boolean;
  onOpenMarket: () => void;
  active: boolean;
  day: number;
  preferences: WorldPreferences;
  onSpeed: (speed: number, throttle?: boolean) => void;
  onFuelUse: (amount: number) => void;
  onCrash: () => void;
  money: number;
  onBuyFuel: (percent: number) => void;
  onWash: () => void;
  onBuyShopItem: (id: FuelShopItemId) => void;
};

/** What the pump attendant is doing for the player's car. */
type FuelStage = 'idle' | 'coming' | 'filling' | 'done';
type FuelSession = { percent: number; cost: number; paid: number; tank: number };

type RendererMode = 'webgl' | 'fallback' | 'unavailable';
type ModelStatus = 'loading' | 'ready' | 'error' | 'procedural';
type FleetLoadStatus = 'loading' | 'ready' | 'error';
type FleetLoadProgress = { status: FleetLoadStatus; loaded: number; total: number; failed: FleetAssetId[] };
type WorldPose = {
  region: WorldPreferences['region'];
  carX: number;
  carZ: number;
  carYaw: number;
  onFoot: boolean;
  footX: number;
  footZ: number;
  footYaw: number;
  camera: 'follow' | 'exterior' | 'cockpit';
};
type TrafficActor = {
  car: THREE.Group;
  category: Vehicle['category'];
  visualProfile?: Vehicle['visualProfile'];
  color: string;
  modelRequested: boolean;
  lane: number;
  phase: number;
  dir: number;
  elapsedMs: number;
  startZ: number;
  stoppedAt: number | null;
};
type ParkedActor = {
  car: THREE.Group;
  category: Vehicle['category'];
  color: string;
  modelRequested: boolean;
  vehicleId?: string;
  owned?: boolean;
  asking?: number;
  person?: MarketPerson;
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export default function GameWorld({
  characterId = 'm08',
  multiplayer,
  vehicle,
  marketCars,
  ownedCars,
  playerListedVehicleIds,
  onPlayerListingIds,
  listings,
  worldParking,
  buyerOffers,
  onPark,
  onSelect,
  onList,
  onCancelListing,
  onAcceptBuyer,
  onNegotiate,
  onBuy,
  onPreparePlayerMarket,
  onApplyPlayerMarketSave,
  onOpenMarket,
  active,
  preferences,
  onSpeed,
  onFuelUse,
  onCrash,
  money,
  onBuyFuel,
  onWash,
  onBuyShopItem,
}: GameWorldProps) {
  const [nearComputer, setNearComputer] = useState(false);
  const [computerOpen, setComputerOpen] = useState(false);
  const [atPump, setAtPump] = useState(false);
  const [fuelSession, setFuelSession] = useState<FuelSession | null>(null);
  const [washProgress, setWashProgress] = useState<number | null>(null);
  const [washHint, setWashHint] = useState('');
  const nearComputerRef = useRef(false);
  const computerOpenRef = useRef(false);
  computerOpenRef.current = computerOpen;
  const fuelOrderRef = useRef<{ order: FuelOrder; serial: number } | null>(null);
  const [fuelStage, setFuelStage] = useState<FuelStage>('idle');
  const [nearShop, setNearShop] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const nearShopRef = useRef(false);
  const shopOpenRef = useRef(false);
  shopOpenRef.current = shopOpen;
  const placeFuelOrder = (order: FuelOrder | null) => {
    fuelOrderRef.current = order === null ? null : { order, serial: (fuelOrderRef.current?.serial ?? 0) + 1 + Math.random() };
  };
  const serviceRef = useRef({ money, onBuyFuel, onWash, cleanliness: vehicle.cleanliness ?? 100 });
  serviceRef.current = { money, onBuyFuel, onWash, cleanliness: vehicle.cleanliness ?? 100 };
  const hostRef = useRef<HTMLDivElement>(null);
  const fallbackCanvasRef = useRef<HTMLCanvasElement>(null);
  const [webGlFailed, setWebGlFailed] = useState(false);
  const [graphicsLost, setGraphicsLost] = useState(false);
  const [rendererMode, setRendererMode] = useState<RendererMode>('unavailable');
  const [modelStatus, setModelStatus] = useState<ModelStatus>('loading');
  const [sceneAssetWarning, setSceneAssetWarning] = useState(false);
  const [sceneAssetsLoading, setSceneAssetsLoading] = useState(false);
  const [fleetProgress, setFleetProgress] = useState<FleetLoadProgress>({
    status: 'loading',
    loaded: 0,
    total: 1,
    failed: [],
  });
  const [fallbackEnabled, setFallbackEnabled] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [fleetRetryNonce, setFleetRetryNonce] = useState(0);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [cityMapOpen, setCityMapOpen] = useState(false);
  const [cameraMode, setCameraMode] = useState<'follow' | 'exterior' | 'cockpit'>('follow');
  const [onFoot, setOnFoot] = useState(false);
  const [vehicleNearby, setVehicleNearby] = useState(false);
  const [nearbyMarketCar, setNearbyMarketCar] = useState<Vehicle | null>(null);
  const [nearbyOwnedCar, setNearbyOwnedCar] = useState<Vehicle | null>(null);
  const [atMarketBay, setAtMarketBay] = useState(false);
  const [offerValue, setOfferValue] = useState('');
  const [offerResult, setOfferResult] = useState<NegotiationResult | null>(null);
  const [askingValue, setAskingValue] = useState('');
  const [journeyNotice, setJourneyNotice] = useState('');
  const [worldPosition, setWorldPosition] = useState({ x: 0, z: 0 });
  const [walkRun, setWalkRun] = useState(false);
  const [walkStickPosition, setWalkStickPosition] = useState({ x: 0, y: 0 });
  const [characterStatus, setCharacterStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const cameraModeRef = useRef(cameraMode);
  const speedCallback = useRef(onSpeed);
  const fuelCallback = useRef(onFuelUse);
  const crashCallback = useRef(onCrash);
  const activeRef = useRef(active);
  const graphicsLostRef = useRef(false);
  const vehicleDynamicsRef = useRef(vehicle);
  const marketCarsRef = useRef(marketCars);
  const buyCallbackRef = useRef(onBuy);
  const tradingRef = useRef({ ownedCars, listings, worldParking, onPark, onSelect, buyerOffers, onList, onAcceptBuyer });
  tradingRef.current = { ownedCars, listings, worldParking, onPark, onSelect, buyerOffers, onList, onAcceptBuyer };
  const nearbyOwnedIdRef = useRef('');
  const nearbySalePoseRef = useRef<WorldParkingPose | undefined>(undefined);
  const teleportMarketRef = useRef<() => void>(() => {});
  const inspectRef = useRef<(id: string, inside: boolean) => void>(() => {});
  const [inspection, setInspection] = useState(false);
  const marketSlotsRef = useRef(new Map<string, number>());
  const sceneVehicleIdRef = useRef(vehicle.id);
  const onFootRef = useRef(false);
  const walkStickRef = useRef({ x: 0, y: 0, run: false });
  const enterExitRef = useRef<() => void>(() => {});
  const characterRetryRef = useRef<() => void>(() => {});
  const syncMarketDisplaysRef = useRef<() => void>(() => {});
  const positionElementRef = useRef({ x: 0, z: 0, yaw: 0 });
  const worldPoseRef = useRef<WorldPose | null>(null);
  const stickPointerRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const journeyNoticeTimerRef = useRef<number | null>(null);
  const colorRef = useRef(vehicle.color);
  const fuelRef = useRef(vehicle.fuel);
  const touchControls = useRef(new Set<TouchControl>());
  const touchPointers = useRef(new Map<number, TouchControl>());
  const analogSteerRef = useRef(0);
  const [driveGear, setDriveGearState] = useState<DriveGear>('D');
  const driveGearRef = useRef<DriveGear>('D');
  const setDriveGear = useCallback((gear: DriveGear) => {
    driveGearRef.current = gear;
    setDriveGearState(gear);
  }, []);
  const audioContextRef = useRef<AudioContext | null>(null);
  const hornGainsRef = useRef(new Set<GainNode>());
  const engineAudioRef = useRef<VehicleEngineAudio | null>(null);
  const preferencesRef = useRef(preferences);
  const hornRef = useRef<() => void>(() => {});
  const cameraControlRef = useRef<() => void>(() => {});
  const stopInputRef = useRef<() => void>(() => {});
  const setCityMapExpanded = useCallback((expanded: boolean) => {
    if (expanded) {
      activeRef.current = false;
      stopInputRef.current();
    } else {
      activeRef.current = active && !creditsOpen;
    }
    setCityMapOpen(expanded);
  }, [active, creditsOpen]);
  vehicleDynamicsRef.current = vehicle;
  marketCarsRef.current = marketCars;
  buyCallbackRef.current = onBuy;
  preferencesRef.current = preferences;
  walkStickRef.current = { ...walkStickRef.current, run: walkRun };
  const resetWalkStick = () => {
    walkStickRef.current = { x: 0, y: 0, run: false };
    setWalkStickPosition({ x: 0, y: 0 });
  };
  const unlockAudio = () => {
    engineAudioRef.current ??= new VehicleEngineAudio();
    return engineAudioRef.current.unlock();
  };

  hornRef.current = () => {
    try {
      if (!preferencesRef.current.soundEnabled || preferencesRef.current.volume <= 0 || typeof window.AudioContext !== 'function') return;
      const context =
        audioContextRef.current ?? new window.AudioContext({ latencyHint: 'interactive' });
      audioContextRef.current = context;
      if (context.state === 'suspended') void context.resume();
      const gain = context.createGain();
      hornGainsRef.current.add(gain);
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.12 * preferencesRef.current.volume, context.currentTime + 0.025);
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
      window.setTimeout(() => hornGainsRef.current.delete(gain), 350);
    } catch {
      // Ses desteklenmese de sürüş kontrolleri çalışmaya devam eder.
    }
  };

  useEffect(() => {
    const context = audioContextRef.current;
    hornGainsRef.current.forEach((gain) => {
      if (!context || context.state === 'closed') return;
      const target = preferences.soundEnabled ? Math.max(0.0001, 0.12 * preferences.volume) : 0.0001;
      gain.gain.cancelScheduledValues(context.currentTime);
      gain.gain.setTargetAtTime(target, context.currentTime, 0.015);
    });
  }, [preferences.soundEnabled, preferences.volume]);

  useEffect(
    () => () => {
      engineAudioRef.current?.dispose();
      engineAudioRef.current = null;
      if (audioContextRef.current) void audioContextRef.current.close();
      audioContextRef.current = null;
      hornGainsRef.current.clear();
    },
    [],
  );

  useEffect(() => {
    speedCallback.current = onSpeed;
    fuelCallback.current = onFuelUse;
    crashCallback.current = onCrash;
    activeRef.current = active && !creditsOpen && !cityMapOpen && !inspection;
    if (!activeRef.current) {
      stopInputRef.current();
      engineAudioRef.current?.update(vehicleDynamicsRef.current, {
        speedKmh: 0,
        throttle: false,
        brake: false,
        active: false,
        enabled: false,
        volume: preferencesRef.current.volume,
      });
      if (audioContextRef.current?.state === 'running') void audioContextRef.current.suspend();
    }
    colorRef.current = vehicle.color;
    fuelRef.current = vehicle.fuel;
  }, [onSpeed, onFuelUse, onCrash, active, creditsOpen, cityMapOpen, inspection, vehicle.color, vehicle.fuel]);

  useEffect(() => {
    syncMarketDisplaysRef.current();
  }, [marketCars, ownedCars, worldParking, listings]);

  useEffect(() => { setOfferValue(''); setOfferResult(null); }, [nearbyMarketCar?.id]);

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
    const selectedAssetId = getFleetAssetIdForProfile(vehicle.visualProfile ?? DEFAULT_VISUAL_PROFILE[vehicle.category]);
    setFleetProgress({ status: 'loading', loaded: 0, total: 1, failed: [] });
    void loadFleetTemplate(selectedAssetId).then(() => {
      if (!mounted) return;
      setFleetProgress({ status: 'ready', loaded: 1, total: 1, failed: [] });
    }).catch(() => {
      if (!mounted) return;
      setFleetProgress({ status: 'error', loaded: 0, total: 1, failed: [selectedAssetId] });
    });
    return () => { mounted = false; };
  }, [fleetRetryNonce, vehicle.category, vehicle.visualProfile]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const scene = new THREE.Scene();
    const isNight = false;
    const isCityEnvironment = preferences.region === 'city';
    const dayTint = isCityEnvironment ? '#b3d2e1' : '#d9d5c4';
    const quality = resolveGraphicsQuality(preferences.quality, host.clientWidth);
    const qualityConfig = {
      low: {
        pixelRatio: 0.85, maxRenderPixels: MAX_RENDER_PIXELS.low, shadows: false, shadowSize: 512, marketCullRadius: 42, far: isCityEnvironment ? 1350 : 420, npc: 0.45,
        trafficCap: 2, parkedCap: 1, pedestrianCap: 2,
        trafficLoadRadius: 62, trafficCullRadius: 72, parkedCullRadius: 58, pedestrianCullRadius: 54,
      },
      medium: {
        pixelRatio: 1.05, maxRenderPixels: MAX_RENDER_PIXELS.medium, shadows: true, shadowSize: 768, marketCullRadius: 58, far: isCityEnvironment ? 1500 : 660, npc: 0.72,
        trafficCap: 3, parkedCap: 2, pedestrianCap: 4,
        trafficLoadRadius: 78, trafficCullRadius: 92, parkedCullRadius: 72, pedestrianCullRadius: 68,
      },
      high: {
        pixelRatio: 1.5, maxRenderPixels: MAX_RENDER_PIXELS.high, shadows: true, shadowSize: 2048, marketCullRadius: 80, far: isCityEnvironment ? 1650 : 850, npc: 1,
        trafficCap: 9, parkedCap: 6, pedestrianCap: 12,
        trafficLoadRadius: 150, trafficCullRadius: 175, parkedCullRadius: 155, pedestrianCullRadius: 135,
      },
    }[quality];
    scene.background = new THREE.Color(dayTint);
    scene.fog = isCityEnvironment
      ? new THREE.Fog(
          preferences.weather === 'fog' ? '#acbbc0' : '#b9d0d9',
          preferences.weather === 'fog' ? 135 : 340,
          preferences.weather === 'fog' ? 690 : 1260,
        )
      : new THREE.Fog(dayTint, preferences.weather === 'fog' ? 18 : 75, preferences.weather === 'fog' ? 100 : 240);
    const yAxis = new THREE.Vector3(0, 1, 0);
    const camera = new THREE.PerspectiveCamera(
      58,
      host.clientWidth / Math.max(host.clientHeight, 1),
      0.3,
      qualityConfig.far,
    );
    let renderer: THREE.WebGLRenderer;
    try {
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('webgl2', {
      antialias: quality !== 'low',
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
        antialias: quality !== 'low',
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
    setSceneAssetsLoading(false);
    // Dynamic resolution: drops when frames are slow so phones stay responsive.
    let adaptiveScale = 1;
    const pixelRatioForHost = (width: number, height: number) =>
      effectiveRenderPixelRatio(
        width,
        height,
        window.devicePixelRatio || 1,
        qualityConfig.pixelRatio,
        qualityConfig.maxRenderPixels,
      ) * adaptiveScale;
    const frameSampler = createFrameRateGovernor();
    let shadowFrame = 0;
    let renderWidth = Math.max(host.clientWidth, 1);
    let renderHeight = Math.max(host.clientHeight, 1);
    let currentRenderPixelRatio = pixelRatioForHost(renderWidth, renderHeight);
    renderer.setPixelRatio(currentRenderPixelRatio);
    renderer.setSize(renderWidth, renderHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = qualityConfig.shadows;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.className = 'game-world-canvas';
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.setAttribute('aria-label', 'Türkiye şehir sürüş sahnesi');
    host.appendChild(renderer.domElement);

    const skyDome = createSky(isNight);
    scene.add(skyDome.group);
    let loadedHdr: THREE.DataTexture | null = null;
    let loadedSkyHdr: THREE.DataTexture | null = null;
    const vehicleContactShadows = createVehicleContactShadows();
    let active = true;
    let contextLost = false;
    const assetAbort = new AbortController();
    const loadedSurfaceTextures: THREE.Texture[] = [];
    const walkerTextures = new Set<THREE.Texture>();
    const hemisphere = new THREE.HemisphereLight(
      isNight ? '#7f96bd' : '#cfe0ec',
      isNight ? '#2a2a30' : '#8a7f6c',
      isNight ? 0.5 : 1.15,
    );
    scene.add(hemisphere);
    const nightAmbientColor = new THREE.Color('#8396ac');
    const dayAmbientColor = new THREE.Color('#cfe0ec');
    const nightGroundColor = new THREE.Color('#303640');
    const dayGroundColor = new THREE.Color('#8a7f6c');
    const nightSunColor = new THREE.Color('#9fb4e0');
    const daySunColor = new THREE.Color('#ffe9c4');
    const nightSkyColor = new THREE.Color('#344454');
    const daySkyColor = new THREE.Color(
      isCityEnvironment
        ? preferences.weather === 'cloudy' ? '#a7bac2' : '#b3d2e1'
        : preferences.weather === 'cloudy' ? '#a4a99f' : '#d9d5c4',
    );
    const nightFogColor = new THREE.Color(preferences.weather === 'fog' ? '#737d7d' : '#3c4b59');
    const dayFogColor = new THREE.Color(
      preferences.weather === 'fog'
        ? isCityEnvironment ? '#acbbc0' : '#a9b1ad'
        : isCityEnvironment ? '#b9d0d9' : '#d9d5c4',
    );
    const liveSkyColor = new THREE.Color();
    const liveFogColor = new THREE.Color();
    const sun = new THREE.DirectionalLight(isNight ? '#9fb4e0' : '#ffe9c4', isNight ? 0.45 : 3.1);
    sun.castShadow = qualityConfig.shadows;
    sun.shadow.mapSize.set(qualityConfig.shadowSize, qualityConfig.shadowSize);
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
    const activeRegion = preferences.region;
    const regionData = activeRegion === 'city'
      ? null
      : createNonCityRegion(scene, activeRegion, preferences.weather);
    const cityData = activeRegion === 'city'
      ? createCity(scene, isNight, {
          proceduralBuildings: false,
          proceduralTrees: false,
          proceduralLandmarks: false,
          proceduralFacilities: true,
          serviceFixtures: true,
          streetGrid: false,
        })
      : null;
    const expandedDistrict = activeRegion === 'city'
      ? createIstanbulDistrict(scene, CITY_AUTHORED_BUILDING_SITES, cityData?.asphaltMaterial)
      : null;
    const obstacles = regionData?.obstacles ?? cityData!.obstacles;
    expandedDistrict?.obstacles.forEach((obstacle) => obstacles.push(obstacle));
    const dealership = activeRegion === 'city' ? createDealership(scene, obstacles, isNight) : null;
    const serviceFixtures = cityData?.serviceFixtures;
    const trees = regionData?.trees ?? cityData!.trees;
    const asphaltMaterial = regionData?.asphaltMaterial ?? cityData!.asphaltMaterial;
    const pavementMaterial = cityData?.pavementMaterial;
    const concreteMaterial = cityData?.concreteMaterial;
    const brickMaterial = cityData?.brickMaterial;
    const elevationAt = regionData?.elevationAt ?? cityGroundHeight;
    const worldBounds = regionData?.bounds ?? ISTANBUL_WORLD_BOUNDS;
    const spawn = regionData?.spawn ?? ISTANBUL_START_POSITION.clone();
    const parkedSpawn = activeRegion === 'city' ? tradingRef.current.worldParking[vehicle.id] : undefined;
    const lastPose = worldPoseRef.current?.region === activeRegion ? worldPoseRef.current : null;
    const resumePose = lastPose && sceneVehicleIdRef.current !== vehicle.id && parkedSpawn
      ? { ...lastPose, carX: parkedSpawn.x, carZ: parkedSpawn.z, carYaw: parkedSpawn.yaw }
      : lastPose;
    sceneVehicleIdRef.current = vehicle.id;
    const cityAssetController = activeRegion === 'city'
      ? createCityAssetController(scene, obstacles, quality, (id, error) => {
          console.error(`Şehir modeli yüklenemedi (${id}).`, error);
          setSceneAssetWarning(true);
        }, setSceneAssetsLoading)
      : null;
    const trafficSignals = activeRegion === 'city' ? addCityTrafficSignals(scene, obstacles) : [];
    if (preferences.weather === 'rain') {
      asphaltMaterial.roughness = Math.min(asphaltMaterial.roughness, 0.38);
      asphaltMaterial.metalness = Math.max(asphaltMaterial.metalness, 0.12);
    }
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
    proceduralPlayer.visible = false;
    player.add(proceduralPlayer);
    const playerLocalCollider = new THREE.Box3().setFromObject(proceduralPlayer).expandByScalar(0.08);
    const parkedHeroInverse = new THREE.Matrix4();
    const parkedHeroObstacles = [playerLocalCollider];
    player.userData.wheels = proceduralPlayer.userData.wheels;
    player.userData.frontHubs = proceduralPlayer.userData.frontHubs;
    player.userData.sway = proceduralPlayer.userData.sway;
    player.userData.tail = proceduralPlayer.userData.tail;
    player.userData.lamp = proceduralPlayer.userData.lamp;
    player.userData.paintMaterials = proceduralPlayer.userData.paintMaterials;
    player.userData.proceduralModel = proceduralPlayer;
    player.position.set(
      resumePose ? clamp(resumePose.carX, -worldBounds + 2, worldBounds - 2) : parkedSpawn?.x ?? spawn.x,
      spawn.y,
      resumePose ? clamp(resumePose.carZ, -worldBounds + 2, worldBounds - 2) : parkedSpawn?.z ?? spawn.z,
    );
    player.position.y = elevationAt(player.position.x, player.position.z);
    player.rotation.y = resumePose?.carYaw ?? parkedSpawn?.yaw ?? (isCityEnvironment ? ISTANBUL_START_YAW : 0);
    if (resumePose) cameraModeRef.current = resumePose.camera;
    scene.add(player);
    let followCameraOffset = new THREE.Vector3(0.62, 2.45, 5.75);
    let cockpitAnchor: THREE.Vector3 | null = null;
    let exteriorOrbit = 0.3;
    let exteriorRenderedOrbit = exteriorOrbit;
    camera.position.copy(player.position).add(followCameraOffset.clone().applyAxisAngle(yAxis, player.rotation.y));
    camera.lookAt(player.position.clone().add(
      new THREE.Vector3(0, 1.65, -2.2).applyAxisAngle(yAxis, player.rotation.y),
    ));
    let headlightSpot: THREE.SpotLight | null = null;
    {
      headlightSpot = new THREE.SpotLight('#ffe7bd', 0, 60, 0.5, 0.7, 1.2);
      headlightSpot.position.set(0, 0.8, -1.9);
      headlightSpot.target.position.set(0, 0.35, -18);
      player.add(headlightSpot, headlightSpot.target);
    }
    const fleetInstances = new Set<THREE.Group>();
    const remoteActors = new Map<string, RemoteActor>();
    let lastMultiplayerSendAt = 0;
    const raceCheckpointMarkers = activeRegion === 'city'
      ? MULTIPLAYER_RACE_CHECKPOINTS.map((point, index) => {
          const marker = new THREE.Group();
          marker.visible = false;
          marker.position.set(point.x, elevationAt(point.x, point.z) + 1.75, point.z);
          marker.rotation.y = index === 1 || index === 3 ? Math.PI / 2 : 0;
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(3.25, .22, 10, 36),
            new THREE.MeshStandardMaterial({
              color: '#e7c36d', emissive: '#d09b35', emissiveIntensity: 1.25,
              roughness: .3, metalness: .15,
            }),
          );
          ring.castShadow = true;
          marker.add(ring);
          scene.add(marker);
          return marker;
        })
      : [];
    const parkedColliderMap = new Map<THREE.Group, THREE.Box3>();
    const reportedFleetErrors = new Set<FleetAssetId>();
    let playerModelReady = false;
    const installFleetModel = (container: THREE.Group, instance: THREE.Group, isPlayer: boolean) => {
      if (!active || contextLost || container.userData.retired) {
        disposeFleetVehicle(instance);
        return;
      }
      const bounds = new THREE.Box3().setFromObject(instance);
      const size = bounds.getSize(new THREE.Vector3());
      container.userData.localCollider = bounds.clone();
      if (isPlayer) playerLocalCollider.copy(bounds).expandByScalar(0.08);
      const placeholder = container.children.find((child) => child.userData.proceduralPlaceholder) as THREE.Group | undefined;
      container.add(instance);
      vehicleContactShadows.add(container, bounds);
      instance.traverse(object => {
        if (object instanceof THREE.Mesh) object.userData.vehicleSunShadowEligible = object.castShadow;
      });
      if (placeholder) {
        container.remove(placeholder);
        disposeVehicleMaterials(placeholder);
      }
      if (isPlayer) playerModelReady = true;
      Object.assign(container.userData, {
        wheels: instance.userData.wheels,
        wheelRadius: instance.userData.wheelRadius,
        frontHubs: instance.userData.frontHubs,
        sway: instance.userData.sway,
        tail: instance.userData.tail,
        lamp: instance.userData.lamp,
        paintMaterials: instance.userData.paintMaterials,
        brakeMaterial: instance.userData.brakeMaterial,
        cabinProfile: instance.userData.cabinProfile,
        fleetAssetId: instance.userData.fleetAssetId,
        fleetModel: instance,
        fleetOwnedMaterials: instance.userData.fleetOwnedMaterials,
      });
      fleetInstances.add(instance);
      if (isPlayer) {
        followCameraOffset.set(
          clamp(size.x * 0.31, 0.48, 0.8),
          clamp(size.y * 1.18, 2.15, 2.8),
          clamp(size.z * 1.22, 5.45, 6.45),
        );
        const cabinProfile = instance.userData.cabinProfile;
        cockpitAnchor = new THREE.Vector3(...cabinProfile.eyeAnchor);
        if (!instance.userData.interiorPresent) {
          const cockpit = createSupplementalCabin(cabinProfile);
          player.add(cockpit);
          player.userData.cockpit = cockpit;
        }
        camera.position.copy(player.position).add(
          followCameraOffset.clone().applyAxisAngle(yAxis, player.rotation.y),
        );
        camera.lookAt(player.position.clone().add(
          new THREE.Vector3(0, 1.65, -2.2).applyAxisAngle(yAxis, player.rotation.y),
        ));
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
          cosmetics: isPlayer ? vehicle.cosmetics : undefined,
          withFarLod: !isPlayer,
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
    const cityTexture = (url: string, colorSpace: THREE.ColorSpace) =>
      activeRegion === 'city'
        ? cachedTexture(url, colorSpace).catch(() => null)
        : Promise.resolve(null);
    void Promise.all([
      cachedTexture(REALISM_ASSETS.asphaltColor, THREE.SRGBColorSpace).catch(() => null),
      cachedTexture(REALISM_ASSETS.asphaltNormal, THREE.NoColorSpace).catch(() => null),
      cachedTexture(REALISM_ASSETS.asphaltRoughness, THREE.NoColorSpace).catch(() => null),
      cityTexture(REALISM_ASSETS.pavementColor, THREE.SRGBColorSpace),
      cityTexture(REALISM_ASSETS.pavementNormal, THREE.NoColorSpace),
      cityTexture(REALISM_ASSETS.pavementRoughness, THREE.NoColorSpace),
      cityTexture(REALISM_ASSETS.concreteColor, THREE.SRGBColorSpace),
      cityTexture(REALISM_ASSETS.concreteNormal, THREE.NoColorSpace),
      cityTexture(REALISM_ASSETS.concreteRoughness, THREE.NoColorSpace),
      cityTexture(REALISM_ASSETS.brickColor, THREE.SRGBColorSpace),
      cityTexture(REALISM_ASSETS.brickNormal, THREE.NoColorSpace),
      cityTexture(REALISM_ASSETS.brickRoughness, THREE.NoColorSpace),
      activeRegion === 'city'
        ? loadCachedAsset(REALISM_ASSETS.cityReflections, assetAbort.signal).then(async (asset) => {
            try {
              return await new RGBELoader().loadAsync(asset.url);
            } finally {
              asset.release();
            }
          }).catch(() => null)
        : Promise.resolve(null),
      activeRegion === 'mountain'
        ? cachedTexture(REALISM_ASSETS.mountainRockColor, THREE.SRGBColorSpace).catch(() => null)
        : Promise.resolve(null),
      activeRegion === 'mountain'
        ? cachedTexture(REALISM_ASSETS.mountainRockNormal, THREE.NoColorSpace).catch(() => null)
        : Promise.resolve(null),
      !isNight
        ? loadCachedAsset(REALISM_ASSETS.sky, assetAbort.signal).then(async (asset) => {
            try {
              return await new HDRLoader().loadAsync(asset.url);
            } finally {
              asset.release();
            }
          }).catch(() => null)
        : Promise.resolve(null),
    ]).then(([
      colorMap,
      normalMap,
      roughnessMap,
      pavementColorMap,
      pavementNormalMap,
      pavementRoughnessMap,
      concreteColorMap,
      concreteNormalMap,
      concreteRoughnessMap,
      brickColorMap,
      brickNormalMap,
      brickRoughnessMap,
      cityReflectionResult,
      rockColorMap,
      rockNormalMap,
      hdrResult,
    ]) => {
      if (!active || contextLost) {
        colorMap?.dispose();
        normalMap?.dispose();
        roughnessMap?.dispose();
        pavementColorMap?.dispose();
        pavementNormalMap?.dispose();
        pavementRoughnessMap?.dispose();
        concreteColorMap?.dispose();
        concreteNormalMap?.dispose();
        concreteRoughnessMap?.dispose();
        brickColorMap?.dispose();
        brickNormalMap?.dispose();
        brickRoughnessMap?.dispose();
        cityReflectionResult?.dispose();
        rockColorMap?.dispose();
        rockNormalMap?.dispose();
        hdrResult?.dispose();
        return;
      }
      if (!colorMap || !normalMap || !roughnessMap || (!isNight && !hdrResult)) setSceneAssetWarning(true);
      if (activeRegion === 'city' && [
        pavementColorMap,
        pavementNormalMap,
        pavementRoughnessMap,
        concreteColorMap,
        concreteNormalMap,
        concreteRoughnessMap,
        brickColorMap,
        brickNormalMap,
        brickRoughnessMap,
      ].some((texture) => !texture)) setSceneAssetWarning(true);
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
      const attachSurfaceMaps = (
        material: THREE.MeshStandardMaterial | undefined,
        color: THREE.Texture | null,
        normal: THREE.Texture | null,
        roughness: THREE.Texture | null,
        repeatX: number,
        repeatY: number,
      ) => {
        if (!material) return;
        if (color) {
          color.repeat.set(repeatX, repeatY);
          material.map = color;
          loadedSurfaceTextures.push(color);
        }
        if (normal) {
          normal.repeat.set(repeatX, repeatY);
          material.normalMap = normal;
          material.normalScale.set(0.42, 0.42);
          loadedSurfaceTextures.push(normal);
        }
        if (roughness) {
          roughness.repeat.set(repeatX, repeatY);
          material.roughnessMap = roughness;
          loadedSurfaceTextures.push(roughness);
        }
        material.needsUpdate = true;
      };
      attachSurfaceMaps(pavementMaterial, pavementColorMap, pavementNormalMap, pavementRoughnessMap, 1, 1);
      attachSurfaceMaps(concreteMaterial, concreteColorMap, concreteNormalMap, concreteRoughnessMap, 120, 120);
      attachSurfaceMaps(brickMaterial, brickColorMap, brickNormalMap, brickRoughnessMap, 1, 1);
      if (activeRegion === 'city') {
        // Photographic CC0 plaster and clay tiles on every procedural city building.
        void Promise.all([
          cityTexture(REALISM_ASSETS.facadePlasterColor, THREE.SRGBColorSpace),
          cityTexture(REALISM_ASSETS.facadePlasterNormal, THREE.NoColorSpace),
          cityTexture(REALISM_ASSETS.facadePlasterRoughness, THREE.NoColorSpace),
          cityTexture(REALISM_ASSETS.roofTilesColor, THREE.SRGBColorSpace),
          cityTexture(REALISM_ASSETS.roofTilesNormal, THREE.NoColorSpace),
        ]).then(([plasterColor, plasterNormal, plasterRoughness, tileColor, tileNormal]) => {
          if (!active || contextLost) {
            [plasterColor, plasterNormal, plasterRoughness, tileColor, tileNormal].forEach((texture) => texture?.dispose());
            return;
          }
          const facade = (scene.getObjectByName('istanbul-parcel-building-shells') as THREE.Mesh | undefined)?.material;
          if (facade instanceof THREE.MeshStandardMaterial && plasterColor) facade.map?.dispose();
          attachSurfaceMaps(facade instanceof THREE.MeshStandardMaterial ? facade : undefined,
            plasterColor, plasterNormal, plasterRoughness, 1, 1);
          const tiles = (scene.getObjectByName('istanbul-parcel-tile-roofs') as THREE.Mesh | undefined)?.material;
          attachSurfaceMaps(tiles instanceof THREE.MeshStandardMaterial ? tiles : undefined, tileColor, tileNormal, null, 1, 1);
          if (tiles instanceof THREE.MeshStandardMaterial) tiles.normalScale.set(0.9, 0.9);
        });
      }
      if (regionData?.rockMaterial && rockColorMap) {
        rockColorMap.repeat.set(1, 1);
        loadedSurfaceTextures.push(rockColorMap);
        regionData.rockMaterial.map = rockColorMap;
      }
      if (regionData?.rockMaterial && rockNormalMap) {
        rockNormalMap.repeat.set(1, 1);
        loadedSurfaceTextures.push(rockNormalMap);
        regionData.rockMaterial.normalMap = rockNormalMap;
        regionData.rockMaterial.normalScale.set(0.48, 0.48);
      }
      if (regionData?.rockMaterial && (rockColorMap || rockNormalMap)) regionData.rockMaterial.needsUpdate = true;
      asphaltMaterial.roughness = preferences.weather === 'rain' ? 0.34 : 0.92;
      asphaltMaterial.metalness = preferences.weather === 'rain' ? 0.14 : 0.02;
      asphaltMaterial.needsUpdate = true;
      if (hdrResult) {
        loadedSkyHdr = hdrResult;
        hdrResult.mapping = THREE.EquirectangularReflectionMapping;
        hdrResult.colorSpace = THREE.LinearSRGBColorSpace;
      }
      if (cityReflectionResult) {
        loadedHdr = cityReflectionResult;
        cityReflectionResult.mapping = THREE.EquirectangularReflectionMapping;
        cityReflectionResult.colorSpace = THREE.LinearSRGBColorSpace;
        scene.environment = cityReflectionResult;
        scene.environmentIntensity = nightNow ? 0.22 : 0.52;
      } else if (hdrResult) {
        scene.environment = hdrResult;
        scene.environmentIntensity = nightNow ? 0.22 : 0.48;
        renderer.toneMappingExposure = 0.92;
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
      placeholder.visible = false;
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
    const marketActors: ParkedActor[] = [];
    let activeBuyer: ReturnType<typeof createMarketPerson> | undefined;
    const marketBays = expandedDistrict?.marketBays ?? [];
    let velocity = 0;
    let steering = 0;
    const syncMarketDisplays = () => {
      if (!marketBays.length) return;
      const { ownedCars: owned, worldParking: parking, listings: currentListings } = tradingRef.current;
      activeBuyer?.dispose();
      activeBuyer = currentListings[vehicle.id] ? createMarketPerson(vehicleDynamicsRef.current, 9, true, currentListings[vehicle.id]) : undefined;
      if (activeBuyer) {
        activeBuyer.group.position.copy(player.position).add(new THREE.Vector3(-3.1, 0, 7));
        scene.add(activeBuyer.group);
      }
      const occupied = new Set<number>();
      owned.forEach((car) => {
        const pose = parking[car.id];
        if (pose) marketBays.forEach((bay, i) => { if (Math.hypot(pose.x - bay.position.x, pose.z - bay.position.z) < 6) occupied.add(i); });
      });
      const slots = marketSlotsRef.current;
      for (const [id, slot] of slots) {
        if (!marketCarsRef.current.some((car) => car.id === id) || occupied.has(slot)) slots.delete(id);
      }
      // Show the newly imported bodies in the physical market too, not only
      // at the end of the management catalogue. Existing bay assignments stay
      // stable until a car is purchased or a bay becomes occupied.
      const showcaseIds = ['m-05', 'm-50', 'm-52', 'm-54', 'm-56', 'm-58'];
      const showcase = showcaseIds.flatMap((id) => marketCarsRef.current.filter((car) => car.id === id));
      const marketDisplayOrder = [...showcase, ...marketCarsRef.current.filter((car) => !showcaseIds.includes(car.id))];
      for (const car of marketDisplayOrder) {
        if (slots.has(car.id)) continue;
        const free = marketBays.findIndex((_, i) => i < 8 && !occupied.has(i) && ![...slots.values()].includes(i));
        if (free < 0) break;
        slots.set(car.id, free);
      }
      const desired: { listing: Vehicle; pose: WorldParkingPose; owned: boolean }[] = [];
      marketCarsRef.current.forEach((listing) => {
        const slot = slots.get(listing.id);
        if (slot === undefined) return;
        const bay = marketBays[slot];
        desired.push({ listing, pose: { x: bay.position.x, z: bay.position.z, yaw: bay.rotation }, owned: false });
      });
      owned.forEach((listing, i) => {
        if (listing.id === vehicle.id) return;
        desired.push({ listing, pose: parking[listing.id] ?? { x: -40, z: -14 - i * 3, yaw: Math.PI / 2 }, owned: true });
      });
      const removeActor = (actor: ParkedActor) => {
          const old = actor.car;
          old.userData.retired = true;
          const collider = parkedColliderMap.get(old);
          if (collider) {
            const obstacleIndex = obstacles.indexOf(collider);
            if (obstacleIndex >= 0) obstacles.splice(obstacleIndex, 1);
            parkedColliderMap.delete(old);
          }
          old.children.filter((child) => child.userData.isFleetInstance).forEach((child) => {
            fleetInstances.delete(child as THREE.Group);
            disposeFleetVehicle(child as THREE.Group);
            old.remove(child);
          });
          actor.person?.dispose();
          scene.remove(old);
      };
      for (let i = marketActors.length - 1; i >= 0; i--) {
        const actor = marketActors[i];
        const target = desired.find((item) => item.listing.id === actor.vehicleId);
        if (!target || target.owned !== actor.owned || target.pose.x !== actor.car.position.x ||
          target.pose.z !== actor.car.position.z || actor.asking !== currentListings[actor.vehicleId!]) {
          removeActor(actor);
          marketActors.splice(i, 1);
        }
      }
      desired.forEach(({ listing, pose, owned: isOwned }, index) => {
        if (marketActors.some((actor) => actor.vehicleId === listing.id)) return;
        const display = makeVehicleContainer(listing.category, listing.color, 1);
        display.position.set(pose.x, elevationAt(pose.x, pose.z), pose.z);
        display.rotation.y = pose.yaw;
        display.updateMatrixWorld(true);
        const collider = new THREE.Box3().setFromObject(display).expandByScalar(0.15);
        parkedColliderMap.set(display, collider);
        obstacles.push(collider);
        scene.add(display);
        const asking = currentListings[listing.id];
        const person = !isOwned || asking ? createMarketPerson(listing, index, isOwned, asking) : undefined;
        if (person) {
          person.group.position.copy(display.position).add(new THREE.Vector3(-3.1, 0, asking ? 7 : .5));
          scene.add(person.group);
        }
        const actor: ParkedActor = {
          car: display,
          category: listing.category,
          color: listing.color,
          modelRequested: false,
          vehicleId: listing.id,
          owned: isOwned,
          asking,
          person,
        };
        marketActors.push(actor);
        if (display.position.distanceToSquared(player.position) <= qualityConfig.parkedCullRadius ** 2) {
          actor.modelRequested = true;
          scheduleFleetModel(display, listing.category, listing.color, {}, false, listing.visualProfile);
        }
      });
    };
    syncMarketDisplaysRef.current = syncMarketDisplays;
    syncMarketDisplays();
    const parkedColors = ['#8a8e90', '#7a2e2a', '#d8d3c6', '#2f4254', '#a58a60', '#51604f'];
    const parkedCats = ['Sedan', 'Hatchback', 'SUV', 'Sedan', 'Hatchback', 'Pickup'] as const;
    const parkedOrder = activeRegion === 'city' ? [2, 3, 1, 4, 0, 5] : [0, 1];
    const selectedParked = new Set(parkedOrder.slice(0, qualityConfig.parkedCap));
    const parkedActors: ParkedActor[] = [];
    (activeRegion === 'city' ? parkedColors : parkedColors.slice(0, 2)).forEach((color, i) => {
      if (!selectedParked.has(i)) return;
      const parked = makeVehicleContainer(parkedCats[i], color, 0.84);
      if (activeRegion === 'city') {
        const vertical = i % 2 === 0;
        const road = [-60, 60, 0][i % 3];
        const along = -150 + i * 60;
        if (vertical) {
          parked.position.set(road + 4.45, CITY_ASPHALT_Y, along);
          parked.rotation.y = 0;
        } else {
          parked.position.set(along, CITY_ASPHALT_Y, road - 4.45);
          parked.rotation.y = Math.PI / 2;
        }
      } else {
        const z = -42 + i * 58;
        const roadWidth = activeRegion === 'highway' ? 17 : activeRegion === 'mountain' ? 8.5 : 7.5;
        const side = i % 2 === 0 ? -1 : 1;
        parked.position.set(getRoadCenter(activeRegion, z) + side * (roadWidth / 2 + 1.8), elevationAt(getRoadCenter(activeRegion, z), z), z);
        parked.rotation.y = 0;
      }
      scene.add(parked);
      parked.updateMatrixWorld(true);
      const parkedObstacle = new THREE.Box3().setFromObject(parked).expandByScalar(0.1);
      obstacles.push(parkedObstacle);
      parkedColliderMap.set(parked, parkedObstacle);
      const actor = { car: parked, category: parkedCats[i], color, modelRequested: false };
      parkedActors.push(actor);
      if (parked.position.distanceToSquared(spawn) <= qualityConfig.parkedCullRadius ** 2) {
        actor.modelRequested = true;
        scheduleFleetModel(parked, actor.category, color, {});
      }
    });
    const trafficCars: TrafficActor[] = [];
    const trafficSpecs: Array<{ category: Vehicle['category']; visualProfile: Vehicle['visualProfile'] }> = [
      { category: 'Sedan', visualProfile: 'estate-stock' },
      { category: 'Hatchback', visualProfile: 'hatch-city' },
      { category: 'SUV', visualProfile: 'compact-suv-stock' },
      { category: 'Hafif ticari', visualProfile: 'van-passenger' },
      { category: 'Spor otomobil', visualProfile: 'coupe-stock' },
      { category: 'Pickup', visualProfile: 'pickup-open' },
    ];
    const trafficCount = Math.min(
      qualityConfig.trafficCap,
      Math.round((regionData?.trafficCount ?? 9) * qualityConfig.npc),
    );
    for (let i = 0; i < trafficCount; i++) {
      const colors = ['#b57a43', '#477374', '#c0c3bb', '#788b9b', '#7a3d3a', '#d6d2c4'];
      const { category, visualProfile } = trafficSpecs[i % trafficSpecs.length];
      const color = colors[i % colors.length];
      const car = makeVehicleContainer(category, color, 1);
      const lane = activeRegion === 'city'
        ? [-180, -120, 60, 120, 240][i % 5]
        : (i % 2 ? 1 : -1) * (activeRegion === 'highway' ? 2.8 + (i % 3) * 2.8 : 1.5);
      scene.add(car);
      const dir = i % 3 === 2 ? -1 : 1;
      const initialPosition = activeRegion === 'city'
        ? initialTrafficPosition(i, lane, dir)
        : { x: getRoadCenter(activeRegion, -95 + i * (190 / Math.max(trafficCount, 1))) + lane, z: -95 + i * (190 / Math.max(trafficCount, 1)) };
      const pathLane = lane;
      const pathPhase = activeRegion === 'city'
        ? cityTrafficPhaseForPosition(initialPosition.x, dir, ISTANBUL_TRAFFIC_HALF_SPAN)
        : i * 21;
      car.position.set(initialPosition.x, elevationAt(initialPosition.x, initialPosition.z), initialPosition.z);
      car.rotation.y = activeRegion === 'city' ? (dir > 0 ? -Math.PI / 2 : Math.PI / 2) : (dir > 0 ? Math.PI : 0);
      car.updateMatrixWorld(true);
      trafficCars.push({
        car,
        category,
        visualProfile,
        color,
        modelRequested: false,
        lane: pathLane,
        phase: pathPhase,
        dir,
        elapsedMs: 0,
        startZ: initialPosition.z,
        stoppedAt: null,
      });
    }
    const pedestrians: Array<{
      group: THREE.Group;
      primitive: THREE.Group;
      detailIndex?: number;
      /** Realistic low-detail body shown beyond close-up range. */
      far?: { model: THREE.Group; mixer: THREE.AnimationMixer; clock: number };
      base: number;
      speed: number;
      phase: number;
    }> = [];
    const pedZ = [6.7, -6.7, 66.7, 53.3, -53.3, -66.7];
    const pedestrianCount = activeRegion === 'city'
      ? Math.min(qualityConfig.pedestrianCap, Math.round(12 * qualityConfig.npc))
      : 0;
    for (let i = 0; i < pedestrianCount; i++) {
      const person = new THREE.Group();
      person.name = `street-pedestrian-${i}`;
      const primitive = createPedestrian(i);
      primitive.rotation.y = WALKER_MODEL_FORWARD_OFFSET;
      primitive.position.y = -0.14;
      person.add(primitive);
      const pedPositionX = activeRegion === 'city' ? -50 + i * 9 : spawn.x + (i % 2 ? -6 : 6);
      const pedPositionZ = activeRegion === 'city' ? pedZ[i % pedZ.length] : -70 + i * 12;
      person.position.set(pedPositionX, elevationAt(pedPositionX, pedPositionZ), pedPositionZ);
      scene.add(person);
      pedestrians.push({ group: person, primitive, base: -50 + i * 9, speed: 0.7 + (i % 4) * 0.18, phase: i * 1.3 });
    }
    let walker: THREE.Group | null = null;
    const crowdFocus = () => inspectionTarget?.car.position ?? (onFootRef.current && walker ? walker.position : player.position);
    const streetHumanPool: Array<{
      model: THREE.Group;
      mixer: THREE.AnimationMixer;
      action: THREE.AnimationAction | null;
      pedestrianIndex?: number;
    }> = [];
    const marketFarAssignments = new Map<MarketPerson, THREE.Group>();
    let farHumanTemplates: THREE.Group[] = [];
    /** Same person near and far: templates are matched by identity, e.g. "maya". */
    const humanIdentity = (model?: THREE.Object3D) => model?.name.split('-')[1] ?? '';
    const marketHumanPool: THREE.Group[] = [];
    const marketHumanAssignments = new Map<MarketPerson, THREE.Group>();
    let sharedPedestrianAnimations: THREE.AnimationClip[] = [];
    let lastPedestrianDetailSync = -Infinity;
    let lastMarketDetailSync = -Infinity;
    const syncStreetPedestrianPool = () => {
      const desired = new Set(pedestrians
        .map((pedestrian, index) => ({ pedestrian, index, distanceSq: pedestrian.group.position.distanceToSquared(crowdFocus()) }))
        .filter(({ distanceSq }) => distanceSq <= 48 ** 2)
        .sort((a, b) => a.distanceSq - b.distanceSq)
        .slice(0, streetHumanPool.length)
        .map(({ index }) => index));
      streetHumanPool.forEach((slot) => {
        if (slot.pedestrianIndex === undefined || desired.has(slot.pedestrianIndex)) return;
        const previous = pedestrians[slot.pedestrianIndex];
        if (previous) {
          delete previous.detailIndex;
          previous.primitive.visible = true;
          previous.group.remove(slot.model);
        }
        slot.model.visible = false;
        delete slot.pedestrianIndex;
      });
      desired.forEach((index) => {
        const pedestrian = pedestrians[index];
        if (pedestrian.detailIndex !== undefined) return;
        const identity = humanIdentity(pedestrian.far?.model);
        let slotIndex = streetHumanPool.findIndex((slot) => slot.pedestrianIndex === undefined && humanIdentity(slot.model) === identity);
        if (slotIndex < 0) slotIndex = streetHumanPool.findIndex((slot) => slot.pedestrianIndex === undefined);
        if (slotIndex < 0) return;
        const slot = streetHumanPool[slotIndex];
        slot.pedestrianIndex = index;
        pedestrian.detailIndex = slotIndex;
        slot.model.visible = false;
        pedestrian.group.add(slot.model);
      });
      lastPedestrianDetailSync = performance.now();
    };
    const syncMarketHumanPool = () => {
      const people = [
        ...marketActors.map((actor) => actor.person).filter((person): person is MarketPerson => !!person),
        ...(activeBuyer ? [activeBuyer] : []),
      ];
      if (farHumanTemplates.length) {
        const present = new Set(people);
        marketFarAssignments.forEach((model, person) => {
          if (present.has(person)) return;
          disposeCrowdClone(model);
          marketFarAssignments.delete(person);
        });
        people.forEach((person) => {
          if (marketFarAssignments.has(person)) return;
          const order = marketFarAssignments.size + 1;
          const template = farHumanTemplates[order % farHumanTemplates.length];
          const model = cloneHumanVisual(template, order, true);
          person.setFarCharacter(model, template.userData.crowdAnimations ?? []);
          marketFarAssignments.set(person, model);
        });
      }
      if (!marketHumanPool.length) return;
      const desired = new Set(people
        .map((person) => ({ person, distanceSq: person.group.position.distanceToSquared(crowdFocus()) }))
        .filter(({ distanceSq }) => distanceSq <= 48 ** 2)
        .sort((a, b) => a.distanceSq - b.distanceSq)
        .slice(0, marketHumanPool.length)
        .map(({ person }) => person));
      marketHumanAssignments.forEach((character, person) => {
        if (desired.has(person)) return;
        person.clearDetailedCharacter(character);
        marketHumanAssignments.delete(person);
      });
      const available = marketHumanPool.filter((character) =>
        ![...marketHumanAssignments.values()].includes(character),
      );
      desired.forEach((person) => {
        if (marketHumanAssignments.has(person)) return;
        const identity = humanIdentity(marketFarAssignments.get(person));
        const matchIndex = available.findIndex((candidate) => humanIdentity(candidate) === identity);
        const character = matchIndex >= 0 ? available.splice(matchIndex, 1)[0] : available.pop();
        if (!character) return;
        person.setDetailedCharacter(character, character.userData.crowdAnimations ?? sharedPedestrianAnimations);
        marketHumanAssignments.set(person, character);
      });
      lastMarketDetailSync = performance.now();
    };

    let walkerMixer: THREE.AnimationMixer | null = null;
    let walkerActions: { idle?: THREE.AnimationAction; walk?: THREE.AnimationAction; brisk?: THREE.AnimationAction; jog?: THREE.AnimationAction; run?: THREE.AnimationAction } = {};
    let activeWalkerAction: THREE.AnimationAction | null = null;
    let walkerLoad: Promise<void> | null = null;
    let exitPending = false;
    let walkerHeading = player.rotation.y;
    let footOrbit = player.rotation.y;
    let inspectionOrbit = Math.PI * .72;
    let inspectionTarget: { car: THREE.Group; inside: boolean } | null = null;
    inspectRef.current = (id, inside) => {
      if (!id) { finishInspection(); return; }
      const actor = marketActors.find((item) => item.vehicleId === id);
      if (!actor) return;
      if (inspectionTarget?.car !== actor.car) inspectionOrbit = actor.car.rotation.y + Math.PI * .72;
      inspectionTarget = { car: actor.car, inside };
      activeRef.current = false;
      stopInputRef.current();
      setInspection(true);
    };
    const finishInspection = () => {
      inspectionTarget = null;
      activeRef.current = true;
      setInspection(false);
    };
    let savedCameraMode: 'follow' | 'exterior' | 'cockpit' = cameraModeRef.current;
    let lastFootUiAt = 0;
    let knownNearbyCar = false;
    let knownMarketCarId = '';
    const showJourneyNotice = (message: string) => {
      setJourneyNotice(message);
      if (journeyNoticeTimerRef.current !== null) window.clearTimeout(journeyNoticeTimerRef.current);
      journeyNoticeTimerRef.current = window.setTimeout(() => {
        setJourneyNotice('');
        journeyNoticeTimerRef.current = null;
      }, 2800);
    };
    const cloneHumanVisual = (template: THREE.Group, variation: number, distant = false) => {
      const human = SkeletonUtils.clone(template) as THREE.Group;
      human.name = `${template.name.replace('-skinned-visual', '')}-crowd-${variation}`;
      human.userData.crowdAnimations = template.userData.crowdAnimations;
      const shirts = ['#466779', '#794b40', '#b4a17c', '#4c6753', '#5f5670', '#8f875e'];
      const trousers = ['#283b50', '#413f38', '#303b35'];
      human.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.castShadow = !distant && quality !== 'low';
        object.receiveShadow = false;
        if (distant) object.frustumCulled = true;
        const sourceMaterials = Array.isArray(object.material) ? object.material : [object.material];
        const clonedMaterials = sourceMaterials.map((source) => {
          const material = source.clone();
          if (material instanceof THREE.MeshStandardMaterial) {
            // Vary clothing, not skin/hair or the shared source material.
            if (/original top/i.test(material.name)) material.color.set(shirts[variation % shirts.length]);
            else if (/original bottom/i.test(material.name)) material.color.set(trousers[variation % trousers.length]);
          }
          return material;
        });
        // A one-item material array on a mesh without geometry groups draws nothing.
        object.material = Array.isArray(object.material) ? clonedMaterials : clonedMaterials[0];
      });
      return human;
    };
    const disposeCrowdClone = (human: THREE.Group, mixer?: THREE.AnimationMixer) => {
      mixer?.stopAllAction();
      mixer?.uncacheRoot(human);
      const materials = new Set<THREE.Material>();
      const skeletons = new Set<THREE.Skeleton>();
      human.traverse((object) => {
        if (object instanceof THREE.SkinnedMesh) skeletons.add(object.skeleton);
        if (!(object instanceof THREE.Mesh)) return;
        (Array.isArray(object.material) ? object.material : [object.material]).forEach((material) => materials.add(material));
      });
      skeletons.forEach((skeleton) => skeleton.dispose());
      materials.forEach((material) => material.dispose());
      // SkeletonUtils clones share the template's immutable geometry and maps.
      human.removeFromParent();
    };

    const crowdTemplateGeometries = new Set<THREE.BufferGeometry>();
    /** Scales a skinned human to a real height, feet on the ground, facing the actor's -Z. */
    const normalizeHumanTemplate = (gltf: { scene: THREE.Group }, name: string, height: number) => {
      const visualRoot = SkeletonUtils.clone(gltf.scene) as THREE.Group;
      visualRoot.name = name;
      visualRoot.updateMatrixWorld(true);
      const originalBounds = new THREE.Box3().setFromObject(visualRoot);
      const originalSize = originalBounds.getSize(new THREE.Vector3());
      const modelScale = height / Math.max(originalSize.y, 0.001);
      visualRoot.scale.setScalar(modelScale);
      visualRoot.position.y = -originalBounds.min.y * modelScale;
      // Rocketbox people face +Z; the movement actor advances along local -Z.
      visualRoot.rotation.y = WALKER_MODEL_FORWARD_OFFSET;
      visualRoot.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.castShadow = true;
        object.receiveShadow = true;
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => {
          const textures = new Set(Object.values(material).filter((value): value is THREE.Texture => value instanceof THREE.Texture));
          textures.forEach((texture) => {
            walkerTextures.add(texture);
            if (!texture.image) return;
            const image = texture.image as HTMLImageElement;
            const width = Number(image.width ?? 0);
            const height = Number(image.height ?? 0);
            if (!width || !height || Math.max(width, height) <= 1024) return;
            const ratio = 1024 / Math.max(width, height);
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(width * ratio));
            canvas.height = Math.max(1, Math.round(height * ratio));
            const context = canvas.getContext('2d');
            if (!context) return;
            context.drawImage(image, 0, 0, canvas.width, canvas.height);
            texture.image = canvas;
            texture.needsUpdate = true;
          });
        });
      });
      return visualRoot;
    };
    // Microsoft Rocketbox (MIT) photo-textured people. All share one 81-bone rig
    // and the clip names idle/walk/run, so crowd clones can mix them freely.
    // Names are "rb-<identity>-..." so near and far copies of one person match.
    const CROWD_TEMPLATES: Array<[string, string, number]> = [
      ['person-rb-f04', 'rb-f04-skinned-visual', 1.68],
      ['person-rb-m02', 'rb-m02-skinned-visual', 1.79],
      ['person-rb-f05', 'rb-f05-skinned-visual', 1.65],
      ['person-rb-m05', 'rb-m05-skinned-visual', 1.76],
      ['person-rb-f14', 'rb-f14-skinned-visual', 1.70],
      ['person-rb-m14', 'rb-m14-skinned-visual', 1.81],
    ];
    const FAR_CROWD_TEMPLATES: Array<[string, string, number]> = [
      ['person-rb-f04-far', 'rb-f04-far-visual', 1.68],
      ['person-rb-m02-far', 'rb-m02-far-visual', 1.79],
      ['person-rb-f05-far', 'rb-f05-far-visual', 1.65],
      ['person-rb-m05-far', 'rb-m05-far-visual', 1.76],
      ['person-rb-f14-far', 'rb-f14-far-visual', 1.70],
      ['person-rb-m14-far', 'rb-m14-far-visual', 1.81],
      ['person-rb-m08-far', 'rb-m08-far-visual', 1.78],
    ];
    const loadCrowdTemplates = async (list = CROWD_TEMPLATES) => {
      const results = await Promise.allSettled(list.map(async ([id, name, height]) => {
        const asset = await loadCachedAsset(getOwnedGameAssetUrl(id), assetAbort.signal);
        try {
          const gltf = await new GLTFLoader().loadAsync(asset.url);
          gltf.scene.traverse((object) => {
            if (object instanceof THREE.Mesh) crowdTemplateGeometries.add(object.geometry);
          });
          const visual = normalizeHumanTemplate(gltf, name, height);
          visual.userData.crowdAnimations = gltf.animations;
          return visual;
        } finally {
          asset.release();
        }
      }));
      return results.flatMap((result) => {
        if (result.status === 'fulfilled') return [result.value];
        if (!assetAbort.signal.aborted) console.warn('Ek yaya karakteri yüklenemedi.', result.reason);
        return [];
      });
    };

    const loadWalker = () => {
      if (walker) return Promise.resolve();
      if (walkerLoad) return walkerLoad;
      setCharacterStatus('loading');
      walkerLoad = (async () => {
        const identity = ['m08', 'm02', 'm05', 'm14', 'f04', 'f05', 'f14'].includes(characterId) ? characterId : 'm08';
        const height = { m08: 1.78, m02: 1.79, m05: 1.76, m14: 1.81, f04: 1.68, f05: 1.65, f14: 1.70 }[identity] ?? 1.78;
        const asset = await loadCachedAsset(getOwnedGameAssetUrl(`person-rb-${identity}`), assetAbort.signal);
        try {
          const gltf = await new GLTFLoader().loadAsync(asset.url);
          if (!active || contextLost) {
            gltf.scene.traverse((object) => {
              if (!(object instanceof THREE.Mesh)) return;
              object.geometry.dispose();
              const materials = Array.isArray(object.material) ? object.material : [object.material];
              materials.forEach((material) => {
                Object.values(material).forEach((value) => {
                  if (value instanceof THREE.Texture) value.dispose();
                });
                material.dispose();
              });
            });
            return;
          }
          const visualRoot = normalizeHumanTemplate(gltf, `rb-${identity}-skinned-visual`, height);
          // Start the extra realistic people now; the crowd pool waits for them.
          const crowdTemplatesLoad = loadCrowdTemplates();
          const farTemplatesLoad = loadCrowdTemplates(FAR_CROWD_TEMPLATES);
          walker = new THREE.Group();
          walker.name = `rb-${identity}-walkable-driver`;
          walker.add(visualRoot);
          walker.visible = false;
          scene.add(walker);
          walkerMixer = new THREE.AnimationMixer(walker);
          const actions: typeof walkerActions = {};
          gltf.animations.forEach((clip) => {
            const name = clip.name.toLocaleLowerCase('en-US').replace(/[^a-z]/g, '');
            const action = walkerMixer!.clipAction(clip);
            if (/idle/.test(name)) actions.idle ??= action;
            else if (/relaxedwalk|walk/.test(name)) actions.walk ??= action;
            if (/briskwalk/.test(name)) actions.brisk = action;
            if (/jog/.test(name)) actions.jog = action;
            if (/run/.test(name)) actions.run = action;
          });
          walkerActions = actions;
          sharedPedestrianAnimations = gltf.animations;
          const initialAction = actions.idle ?? actions.walk ?? (gltf.animations[0] ? walkerMixer.clipAction(gltf.animations[0]) : undefined);
          initialAction?.play();
          activeWalkerAction = initialAction ?? null;
          // Clone the already-normalized player visual: preserve its one-time
          // 1.78 m scale and forward offset, never rescale or mutate the source.
          visualRoot.userData.crowdAnimations = gltf.animations;
          void crowdTemplatesLoad.then((extraTemplates) => {
            if (!active || contextLost) return;
            const templates = [...extraTemplates, visualRoot];
            const detailedCrowdBudget = quality === 'high' ? 6 : quality === 'medium' ? 4 : 2;
            for (let index = 0; index < detailedCrowdBudget && index < pedestrians.length; index++) {
              const template = templates[index % templates.length];
              const clips = template.userData.crowdAnimations as THREE.AnimationClip[];
              const crowdWalk = clips.find((clip) => /walk/i.test(clip.name)) ?? clips[0];
              const model = cloneHumanVisual(template, index);
              const mixer = new THREE.AnimationMixer(model);
              const action = crowdWalk ? mixer.clipAction(crowdWalk) : null;
              action?.play();
              streetHumanPool.push({ model, mixer, action });
            }
            const marketDetailBudget = quality === 'high' ? 9 : quality === 'medium' ? 8 : 4;
            for (let index = 0; index < marketDetailBudget; index++) {
              marketHumanPool.push(cloneHumanVisual(templates[(index + 1) % templates.length], detailedCrowdBudget + index));
            }
            return farTemplatesLoad;
          }).then((farTemplates) => {
            if (!farTemplates || !active || contextLost) return;
            farHumanTemplates = farTemplates;
            pedestrians.forEach((pedestrian, index) => {
              const template = farTemplates[index % farTemplates.length];
              const model = cloneHumanVisual(template, index, true);
              const mixer = new THREE.AnimationMixer(model);
              const clips = (template.userData.crowdAnimations ?? []) as THREE.AnimationClip[];
              const walk = clips.find((clip) => /walk_relaxed|walk/i.test(clip.name)) ?? clips[0];
              if (walk) mixer.clipAction(walk).play();
              model.visible = false;
              pedestrian.group.add(model);
              pedestrian.far = { model, mixer, clock: index * 0.31 };
            });
            // Near pool slots follow the same identity order as the far bodies.
            syncStreetPedestrianPool();
            syncMarketHumanPool();
          });
          if (resumePose?.onFoot) {
            walker.position.set(
              clamp(resumePose.footX, -worldBounds + 2, worldBounds - 2),
              elevationAt(resumePose.footX, resumePose.footZ),
              clamp(resumePose.footZ, -worldBounds + 2, worldBounds - 2),
            );
            walker.rotation.y = resumePose.footYaw;
            walkerHeading = resumePose.footYaw;
            walker.visible = true;
            // Restoring a pedestrian session must retain the parked car.
            player.visible = true;
            savedCameraMode = resumePose.camera;
            onFootRef.current = true;
            setOnFoot(true);
            setWalkRun(false);
          }
          setCharacterStatus('ready');
        } finally {
          asset.release();
        }
      })().catch((error: unknown) => {
        if (assetAbort.signal.aborted) return;
        console.warn('Yaya karakter modeli yüklenemedi.', error);
        setCharacterStatus('error');
        walkerLoad = null;
        throw error;
      });
      return walkerLoad;
    };
    const syncRemotePlayers = (now: number, dt: number) => {
      const checkpoint = multiplayer.connectedRef.current && multiplayer.roomModeRef.current === 'race'
        ? multiplayer.checkpointRef.current : null;
      raceCheckpointMarkers.forEach((marker, index) => {
        marker.visible = checkpoint === index;
        const ring = marker.children[0] as THREE.Mesh | undefined;
        if (ring?.material instanceof THREE.MeshStandardMaterial) {
          ring.material.emissiveIntensity = .95 + Math.sin(now * .004) * .18;
        }
      });
      if (activeRegion !== 'city' || !multiplayer.connectedRef.current) {
        remoteActors.forEach(disposeRemoteActor);
        remoteActors.clear();
        return;
      }
      const focus = crowdFocus();
      const limit = quality === 'low' ? 2 : quality === 'medium' ? 4 : 7;
      const peers = multiplayer.remotePlayersRef.current
        .filter((peer) => peer.playerId !== multiplayer.selfPlayerIdRef.current)
        .sort((a, b) => Math.hypot(a.motion.x - focus.x, a.motion.z - focus.z) -
          Math.hypot(b.motion.x - focus.x, b.motion.z - focus.z))
        .slice(0, limit);
      const present = new Set(peers.map((peer) => peer.playerId));
      for (const peer of peers) {
        let actor = remoteActors.get(peer.playerId);
        if (!actor) {
          actor = createRemoteActor(peer, now);
          remoteActors.set(peer.playerId, actor);
          scene.add(actor.group);
          void loadRemoteVehicle(actor, peer);
          void loadRemoteHuman(actor, peer.characterId);
        } else {
          void loadRemoteVehicle(actor, peer);
        }
        updateRemoteActor(actor, peer, now, dt, focus);
        actor.group.position.y = elevationAt(actor.group.position.x, actor.group.position.z);
      }
      for (const [playerId, actor] of remoteActors) {
        if (present.has(playerId)) continue;
        disposeRemoteActor(actor);
        remoteActors.delete(playerId);
      }
    };
    if (activeRegion === 'city') void loadWalker().catch(() => undefined);
    const setWalkerAnimation = (moving: boolean, running: boolean) => {
      const next = !moving
        ? walkerActions.idle
        : running
          ? walkerActions.run ?? walkerActions.jog ?? walkerActions.brisk ?? walkerActions.walk
          : walkerActions.walk ?? walkerActions.brisk;
      if (!next || next === activeWalkerAction) return;
      next.reset().fadeIn(0.2).play();
      activeWalkerAction?.fadeOut(0.2);
      activeWalkerAction = next;
    };
    const togglePlayerMode = () => {
      if (!activeRef.current || contextLost || exitPending) return;
      if (onFootRef.current) {
        const targetId = nearbyOwnedIdRef.current || vehicle.id;
        const target = targetId === vehicle.id ? player : marketActors.find((actor) => actor.owned && actor.vehicleId === targetId)?.car;
        if (!walker || !target || !canEnterVehicle(walker.position.distanceTo(target.position), velocity)) return;
        if (tradingRef.current.listings[targetId]) {
          showJourneyNotice('Bu araç satışta. Binmek için önce ilanını geri çek.');
          return;
        }
        if (targetId !== vehicle.id) {
          worldPoseRef.current = { region: activeRegion, carX: target.position.x, carZ: target.position.z,
            carYaw: target.rotation.y, onFoot: false, footX: walker.position.x, footZ: walker.position.z,
            footYaw: walkerHeading, camera: savedCameraMode };
          tradingRef.current.onSelect(targetId);
          return;
        }
        const parkedPose = snapshotParkedVehiclePose(player.position, player.rotation.y);
        walker.visible = false;
        player.visible = true;
        player.position.copy(parkedPose.position);
        player.rotation.y = parkedPose.yaw;
        velocity = 0;
        steering = 0;
        onFootRef.current = false;
        setOnFoot(false);
        setVehicleNearby(false);
        setNearbyMarketCar(null);
        setWalkRun(false);
        resetWalkStick();
        stopInputRef.current();
        worldPoseRef.current = {
          region: activeRegion,
          carX: parkedPose.position.x,
          carZ: parkedPose.position.z,
          carYaw: parkedPose.yaw,
          onFoot: false,
          footX: walker.position.x,
          footZ: walker.position.z,
          footYaw: walkerHeading,
          camera: savedCameraMode,
        };
        speedCallback.current(0);
        setJourneyNotice('');
        currentCamera = savedCameraMode;
        cameraModeRef.current = savedCameraMode;
        setCameraMode(savedCameraMode);
        return;
      }
      if (Math.abs(velocity) > 0.35) {
        showJourneyNotice('Aracı tamamen durdurmadan inemezsin.');
        return;
      }
      const exitPosition = findSafeExitPosition(
        player.position,
        player.rotation.y,
        velocity,
        worldBounds,
        obstacles,
        trafficCars.map(({ car }) => car.position),
      );
      if (!exitPosition) {
        showJourneyNotice('Her iki kapının yanında da engel var. Biraz yer açıp tekrar dene.');
        return;
      }
      exitPending = true;
      void loadWalker().then(() => {
        if (!walker || !activeRef.current || onFootRef.current) {
          exitPending = false;
          return;
        }
        const safePosition = findSafeExitPosition(
          player.position,
          player.rotation.y,
          velocity,
          worldBounds,
          obstacles,
          trafficCars.map(({ car }) => car.position),
        );
        if (!safePosition) {
          exitPending = false;
          showJourneyNotice('Kapı çevresi artık güvenli değil. Tekrar deneyebilirsin.');
          return;
        }
        walker.position.copy(safePosition);
        walker.position.y = elevationAt(safePosition.x, safePosition.z);
        walker.rotation.y = player.rotation.y;
        walkerHeading = player.rotation.y;
        footOrbit = walkerHeading;
        if (activeRegion === 'city') tradingRef.current.onPark(vehicle.id, {
          x: player.position.x, z: player.position.z, yaw: player.rotation.y,
        });
        walker.visible = true;
        savedCameraMode = currentCamera;
        currentCamera = 'follow';
        cameraModeRef.current = 'follow';
        setCameraMode('follow');
        onFootRef.current = true;
        setOnFoot(true);
        setWalkRun(false);
        resetWalkStick();
        stopInputRef.current();
        worldPoseRef.current = {
          region: activeRegion,
          carX: player.position.x,
          carZ: player.position.z,
          carYaw: player.rotation.y,
          onFoot: true,
          footX: walker.position.x,
          footZ: walker.position.z,
          footYaw: walkerHeading,
          camera: savedCameraMode,
        };
        speedCallback.current(0);
        exitPending = false;
        setJourneyNotice('');
      }).catch(() => { exitPending = false; });
    };
    enterExitRef.current = togglePlayerMode;
    teleportMarketRef.current = () => {
      if (activeRegion !== 'city') { showJourneyNotice('Pazara gitmek için önce İstanbul bölgesine geç.'); return; }
      if (Math.abs(velocity) > .35) { showJourneyNotice('Pazara geçmek için önce aracı durdur.'); return; }
      if (inspectionTarget) finishInspection();
      // The ninth bay stays available for the player's car; do not overwrite an occupied bay.
      const freeBay = [...marketBays].reverse().find((bay) =>
        !marketActors.some((actor) => actor.car.position.distanceTo(bay.position) < 6));
      if (!freeBay) { showJourneyNotice('Pazarda boş park yeri yok.'); return; }
      player.position.copy(freeBay.position);
      player.position.y = elevationAt(player.position.x, player.position.z);
      player.rotation.y = freeBay.rotation;
      velocity = 0; steering = 0;
      tradingRef.current.onPark(vehicle.id, { x: player.position.x, z: player.position.z, yaw: player.rotation.y });
      if (walker && onFootRef.current) {
        walker.position.copy(player.position).add(new THREE.Vector3(-2.3, 0, 0));
        walkerHeading = footOrbit = player.rotation.y;
      }
      camera.position.copy(player.position).add(new THREE.Vector3(1, 3.2, 6.5));
      setAtMarketBay(true);
      showJourneyNotice('Açık oto pazarındasın. F ile inip satıcılarla görüşebilirsin.');
    };
    characterRetryRef.current = () => {
      walkerLoad = null;
      setCharacterStatus('idle');
      togglePlayerMode();
    };

    let rainPoints: THREE.Points | null = null;
    let rainPositions: THREE.BufferAttribute | null = null;
    if (preferences.weather === 'rain') {
      const rainCount = quality === 'low' ? 180 : quality === 'medium' ? 430 : 760;
      const geometry = new THREE.BufferGeometry();
      const positions = new Float32Array(rainCount * 3);
      for (let i = 0; i < rainCount; i++) {
        positions[i * 3] = (Math.random() - 0.5) * 64;
        positions[i * 3 + 1] = Math.random() * 28;
        positions[i * 3 + 2] = (Math.random() - 0.5) * 64;
      }
      rainPositions = new THREE.BufferAttribute(positions, 3);
      geometry.setAttribute('position', rainPositions);
      rainPoints = new THREE.Points(
        geometry,
        new THREE.PointsMaterial({ color: '#d8e5e5', size: 0.055, transparent: true, opacity: 0.55, depthWrite: false }),
      );
      rainPoints.frustumCulled = false;
      scene.add(rainPoints);
    }

    const keys = new Set<string>();
    const touch = touchControls.current;
    stopInputRef.current = () => {
      resetWorldControls(keys, touchPointers.current, touch);
      resetWalkStick();
    };
    let distance = 0;
    let lastFuelStep = 0;
    let lastCrashAt = 0;
    let collisionLatched = false;
    let lastTelemetryAt = 0;
    let currentCamera: 'follow' | 'exterior' | 'cockpit' = cameraModeRef.current;
    let lastVelocity = 0;
    let bodyPitch = 0;
    let bodyRoll = 0;
    let animationId = 0;
    let lastFrame = performance.now();
    let visualCycleElapsedMs = 0;
    let lastRendererStatsAt = 0;
    let previousNight = false;
    let nightNow = false;
    let lastSkyUpdate = 0;
    let lastCityAssetFocus = 0;
    let lastVehicleShadowBudgetAt = -Infinity;
    const vehicleShadowPosition = new THREE.Vector3();
    const playerForward = new THREE.Vector3(0, 0, -1);

    /* ---------- live fuel pumps, drive-in wash and paint dirt ---------- */
    let washElapsed = -1;
    let washDoneHere = false;
    let lastServiceUiAt = 0;
    let pumpWasActive = false;
    let fuelPending = 0;
    let fuelLastSentAt = 0;
    let session: FuelSession | null = null;
    let orderSerial = 0;
    let stage: FuelStage = 'idle';
    let servingAttendant: { actor: StaffActor; leg: 0 | 1; home: (typeof PUMP_ATTENDANT_HOMES)[number] } | null = null;
    const setStage = (next: FuelStage) => {
      if (next === stage) return;
      stage = next;
      setFuelStage(next);
    };
    // Pump attendants (one per island) and the market cashier: Rocketbox (MIT) people.
    const staff: Array<{ actor: StaffActor; templateIndex: number; uniform: boolean }> = [];
    const attendants = serviceFixtures ? PUMP_ATTENDANT_HOMES.map((home, index) => {
      const actor = createStaffActor(`fuel-attendant-${index}`, home.x, home.z, home.yaw, elevationAt(home.x, home.z));
      scene.add(actor.group);
      staff.push({ actor, templateIndex: index, uniform: true });
      return { actor, home };
    }) : [];
    if (serviceFixtures) {
      const { cashier } = serviceFixtures.shop;
      const actor = createStaffActor('fuel-shop-cashier', cashier.x, cashier.z, cashier.yaw, elevationAt(cashier.x, cashier.z));
      scene.add(actor.group);
      staff.push({ actor, templateIndex: 2, uniform: false });
      void loadCrowdTemplates([
        ['person-rb-m11', 'rb-m11-staff-visual', 1.76],
        ['person-rb-m07', 'rb-m07-staff-visual', 1.8],
        ['person-rb-f13', 'rb-f13-staff-visual', 1.68],
      ]).then((templates) => {
        if (!active || contextLost || templates.length === 0) return;
        staff.forEach(({ actor: person, templateIndex, uniform }, index) => {
          const template = templates.find((item) => item.name.includes(['m11', 'm07', 'f13'][templateIndex])) ?? templates[index % templates.length];
          const model = SkeletonUtils.clone(template) as THREE.Group;
          model.traverse((object) => {
            if (!(object instanceof THREE.Mesh)) return;
            object.castShadow = quality !== 'low';
            const materials = (Array.isArray(object.material) ? object.material : [object.material]).map((source) => {
              const material = source.clone();
              // Station uniform: tint the shirt in the forecourt teal.
              if (uniform && material instanceof THREE.MeshStandardMaterial && /original top/i.test(material.name)) material.color.set('#4f8f88');
              return material;
            });
            object.material = Array.isArray(object.material) ? materials : materials[0];
          });
          person.setCharacter(model, (template.userData.crowdAnimations ?? []) as THREE.AnimationClip[]);
        });
      });
    }
    type ServingAttendant = { actor: StaffActor; leg: 0 | 1; home: (typeof PUMP_ATTENDANT_HOMES)[number] };
    const returningAttendants = new Set<ServingAttendant>();
    const sendAttendantHome = () => {
      if (!servingAttendant) return;
      const { actor, home } = servingAttendant;
      // Back round the island end first, so the body never passes through the pump.
      actor.walkTo(home.x, actor.group.position.z, home.yaw);
      returningAttendants.add(servingAttendant);
      servingAttendant = null;
    };
    const updateStaff = (dt: number) => {
      const focus = crowdFocus();
      returningAttendants.forEach((entry) => {
        if (!entry.actor.arrived()) return;
        const { home } = entry;
        if (Math.hypot(entry.actor.group.position.x - home.x, entry.actor.group.position.z - home.z) > 0.2) entry.actor.walkTo(home.x, home.z, home.yaw);
        else returningAttendants.delete(entry);
      });
      if (servingAttendant && servingAttendant.leg === 0 && servingAttendant.actor.arrived()) {
        const point = attendantServicePoint(nearestPumpStop(player.position));
        servingAttendant.leg = 1;
        servingAttendant.actor.walkTo(point.x, point.z, point.yaw);
      }
      staff.forEach(({ actor }) => actor.update(dt, elevationAt, focus, 70));
    };
    let lastDirtAt = 0;
    const dirtColor = new THREE.Color('#6f604a');
    const pumpCanvas = document.createElement('canvas');
    pumpCanvas.width = 256;
    pumpCanvas.height = 128;
    const pumpTexture = new THREE.CanvasTexture(pumpCanvas);
    pumpTexture.colorSpace = THREE.SRGBColorSpace;
    const drawPump = (litres: number, cost: number) => {
      const g = pumpCanvas.getContext('2d');
      if (!g) return;
      g.fillStyle = '#0d1f1c';
      g.fillRect(0, 0, 256, 128);
      g.fillStyle = '#7dffcf';
      g.font = '700 44px monospace';
      g.textAlign = 'right';
      g.fillText(`${litres.toFixed(2)} L`, 244, 54);
      g.fillStyle = '#ffd27a';
      g.fillText(`${Math.round(cost)} ₺`, 244, 112);
      pumpTexture.needsUpdate = true;
    };
    const flushFuel = (now: number) => {
      if (fuelPending <= 0) return;
      // The save charges whole lira per chunk; mirror that so the pump never disagrees with the balance.
      if (session) session.cost = session.paid + Math.round(fuelPending * FUEL_PRICE_PER_PERCENT);
      if (session) session.paid = session.cost;
      serviceRef.current.onBuyFuel(fuelPending);
      fuelPending = 0;
      fuelLastSentAt = now;
    };
    const applyDirt = () => {
      const paints = player.userData.paintMaterials as Set<THREE.Material> | undefined;
      if (!paints) return;
      const dirt = Math.max(0, Math.min(1, 1 - serviceRef.current.cleanliness / 100));
      const base = new THREE.Color(colorRef.current);
      paints.forEach((material) => {
        if (!(material instanceof THREE.MeshStandardMaterial)) return;
        if (material.userData.cleanRoughness === undefined) material.userData.cleanRoughness = material.roughness;
        material.color.copy(base).lerp(dirtColor, dirt * 0.55);
        material.roughness = Math.min(1, material.userData.cleanRoughness + dirt * 0.45);
        if (material instanceof THREE.MeshPhysicalMaterial) {
          if (material.userData.cleanClearcoat === undefined) material.userData.cleanClearcoat = material.clearcoat;
          material.clearcoat = material.userData.cleanClearcoat * (1 - dirt * 0.8);
        }
      });
    };
    const updateServices = (now: number, dt: number) => {
      const fixtures = serviceFixtures!;
      if (now - lastDirtAt > 600) {
        lastDirtAt = now;
        applyDirt();
      }
      const driving = !onFootRef.current && activeRef.current;
      const stopped = Math.abs(velocity) < 0.6;
      // Fuel: the attendant walks to the car, then pumps; every chunk is paid as it flows.
      updateStaff(dt);
      const atStop = driving && stopped && nearPump(player.position);
      if (atStop !== pumpWasActive) {
        pumpWasActive = atStop;
        setAtPump(atStop);
        if (!atStop) {
          flushFuel(now);
          fuelOrderRef.current = null;
          orderSerial = 0;
          sendAttendantHome();
          session = null;
          setFuelSession(null);
          setStage('idle');
        }
      }
      const order = atStop ? fuelOrderRef.current : null;
      if (atStop && order && order.serial !== orderSerial) {
        // A new order starts a new receipt on the pump.
        flushFuel(now);
        orderSerial = order.serial;
        session = { percent: 0, cost: 0, paid: 0, tank: fuelRef.current };
        setFuelSession({ ...session });
        if (!servingAttendant) {
          const stop = nearestPumpStop(player.position);
          const attendant = attendants.find((item) => item.home.islandX === stop.x) ?? attendants[0];
          if (attendant) {
            for (const entry of returningAttendants) if (entry.actor === attendant.actor) returningAttendants.delete(entry);
            const point = attendantServicePoint(stop);
            servingAttendant = { actor: attendant.actor, home: attendant.home, leg: 0 };
            attendant.actor.walkTo(attendant.home.x, point.z, point.yaw);
          }
        }
        setStage(servingAttendant ? 'coming' : 'filling');
      }
      if (atStop && !order && (stage === 'coming' || stage === 'filling')) {
        flushFuel(now);
        sendAttendantHome();
        setStage(session && session.percent > 0 ? 'done' : 'idle');
      }
      if (stage === 'coming' && servingAttendant?.leg === 1 && servingAttendant.actor.arrived()) setStage('filling');
      if (atStop && order && stage === 'filling') {
        const tankRoom = fuelOrderRoom(order.order, session?.cost ?? 0, fuelRef.current + fuelPending);
        const moneyRoom = serviceRef.current.money / FUEL_PRICE_PER_PERCENT - fuelPending;
        const step = Math.max(0, Math.min(FUEL_FLOW_PERCENT_PER_SECOND * dt, tankRoom, moneyRoom));
        if (step > 1e-4) {
          session ??= { percent: 0, cost: 0, paid: 0, tank: fuelRef.current };
          session.percent += step;
          session.cost = session.paid + (fuelPending + step) * FUEL_PRICE_PER_PERCENT;
          session.tank = Math.min(100, fuelRef.current + fuelPending + step);
          fuelPending += step;
        } else {
          flushFuel(now);
          fuelOrderRef.current = null;
          sendAttendantHome();
          setStage('done');
          if (session) setFuelSession({ ...session });
        }
        if (now - fuelLastSentAt > 400) flushFuel(now);
      } else if (fuelPending > 0) {
        flushFuel(now);
      }
      if (session && now - lastServiceUiAt > 150) {
        lastServiceUiAt = now;
        setFuelSession({ ...session });
        const pump = fixtures.pumps.reduce((best, item) =>
          Math.abs(item.x - player.position.x) < Math.abs(best.x - player.position.x) ? item : best);
        const screenMaterial = pump.screen.material as THREE.MeshStandardMaterial;
        if (screenMaterial.map !== pumpTexture) {
          fixtures.pumps.forEach((item) => {
            const material = item.screen.material as THREE.MeshStandardMaterial;
            if (material.map === pumpTexture) { material.map = null; material.emissiveMap = null; material.needsUpdate = true; }
          });
          screenMaterial.map = pumpTexture;
          screenMaterial.emissiveMap = pumpTexture;
          screenMaterial.emissive.set('#ffffff');
          screenMaterial.emissiveIntensity = 0.9;
          screenMaterial.color.set('#ffffff');
          screenMaterial.needsUpdate = true;
        }
        drawPump(litresFromPercent(session.percent), session.cost);
      }
      // Wash
      const inBay = driving && insideWashBay(player.position);
      if (!inBay) washDoneHere = false;
      if (washElapsed < 0) {
        if (inBay && stopped && !washDoneHere) {
          if (serviceRef.current.money >= WASH_PRICE) {
            washElapsed = 0;
            setWashHint('');
          } else if (now - lastServiceUiAt > 1000) {
            lastServiceUiAt = now;
            setWashHint(`Yıkama için ${WASH_PRICE} ₺ gerekiyor.`);
          }
        }
      } else if (!inBay) {
        washElapsed = -1;
        fixtures.wash.spray.visible = false;
        setWashProgress(null);
        setWashHint('Yıkama yarıda kaldı, ücret alınmadı.');
        window.setTimeout(() => setWashHint(''), 2600);
      } else {
        washElapsed += dt;
        const t = washElapsed / WASH_DURATION_SECONDS;
        fixtures.wash.sideBrushes.forEach((brush, index) => {
          brush.rotation.y += dt * 14 * (index ? -1 : 1);
          brush.position.z = 15 + Math.sin(t * Math.PI * 2) * 2.1;
        });
        fixtures.wash.overheadBrush.rotation.x += dt * 12;
        fixtures.wash.overheadBrush.position.z = 15 + Math.cos(t * Math.PI * 2) * 2.2;
        fixtures.wash.overheadBrush.position.y = 2.2 + Math.abs(Math.sin(t * Math.PI * 4)) * 0.5;
        const spray = fixtures.wash.spray;
        spray.visible = true;
        const positions = spray.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < positions.count; i++) {
          const side = i % 3;
          const phase = (now * 0.004 + i * 0.37) % 1;
          const x = side === 2 ? 43 + (i * 0.618 % 1) * 4 : side === 0 ? 42.7 + phase * 1.4 : 47.3 - phase * 1.4;
          const y = side === 2 ? 3.5 - phase * 3.2 : 0.4 + (i * 0.41 % 1) * 2.6;
          positions.setXYZ(i, x, y, fixtures.wash.overheadBrush.position.z + ((i * 0.73) % 1 - 0.5) * 1.6);
        }
        positions.needsUpdate = true;
        if (now - lastServiceUiAt > 150) {
          lastServiceUiAt = now;
          setWashProgress(Math.min(1, t));
        }
        if (t >= 1) {
          washElapsed = -1;
          washDoneHere = true;
          spray.visible = false;
          fixtures.wash.sideBrushes.forEach((brush) => { brush.position.z = 14.2; });
          fixtures.wash.overheadBrush.position.set(45, 3.15, 15.3);
          setWashProgress(null);
          setWashHint('');
          serviceRef.current.onWash();
        }
      }
    };

    const keyDown = (event: KeyboardEvent) => {
      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(
          event.key,
        )
      ) {
        event.preventDefault();
      }
      if (contextLost) return;
      if ((event.target as HTMLElement)?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      if (computerOpenRef.current) {
        if (event.key === 'Escape') setComputerOpen(false);
        return;
      }
      if (event.key === 'Escape' && inspectionTarget) { finishInspection(); return; }
      if (!activeRef.current || document.hidden) return;
      const key = event.key.toLowerCase();
      if (key === 'h' && !event.repeat) hornRef.current();
      if (key === 'e' && !event.repeat && onFootRef.current && nearComputerRef.current) {
        setComputerOpen(true);
        return;
      }
      if (key === 'e' && !event.repeat && onFootRef.current && nearShopRef.current) {
        setShopOpen((open) => !open);
        return;
      }
      if (event.key === 'Escape' && shopOpenRef.current) { setShopOpen(false); return; }
      if ((key === 'e' || key === 'f') && !event.repeat) {
        togglePlayerMode();
        return;
      }
      if (!event.repeat) void unlockAudio();
      keys.add(key);
      if (key === 'c' && !event.repeat) {
        cycleCamera();
      }
      if ((key === 'q' || key === 'e') && !event.repeat && !onFootRef.current) {
        const order: DriveGear[] = ['R', 'N', 'D'];
        const index = order.indexOf(driveGearRef.current) + (key === 'e' ? 1 : -1);
        setDriveGear(order[Math.max(0, Math.min(order.length - 1, index))]);
      }
      if (key === 'r' && !event.repeat && !onFootRef.current) {
        player.position.copy(spawn);
        player.rotation.y = 0;
        velocity = 0;
      }
    };
    cameraControlRef.current = () => {
      cycleCamera();
    };
    const cycleCamera = () => {
      currentCamera = currentCamera === 'follow' ? 'exterior' : currentCamera === 'exterior' ? 'cockpit' : 'follow';
      cameraModeRef.current = currentCamera;
      setCameraMode(currentCamera);
    };
    const keyUp = (event: KeyboardEvent) => keys.delete(event.key.toLowerCase());
    let dragPointer: number | null = null;
    let previousPointerX = 0;
    const pointerDown = (event: PointerEvent) => {
      if (currentCamera !== 'exterior' && !onFootRef.current && !inspectionTarget) return;
      dragPointer = event.pointerId;
      previousPointerX = event.clientX;
      renderer.domElement.setPointerCapture(event.pointerId);
    };
    const pointerMove = (event: PointerEvent) => {
      if (dragPointer !== event.pointerId) return;
      const delta = (event.clientX - previousPointerX) * .008;
      if (inspectionTarget) inspectionOrbit -= delta;
      else if (onFootRef.current) footOrbit -= delta;
      else exteriorOrbit -= delta;
      previousPointerX = event.clientX;
    };
    const pointerUp = (event: PointerEvent) => {
      if (dragPointer !== event.pointerId) return;
      dragPointer = null;
      if (renderer.domElement.hasPointerCapture(event.pointerId)) renderer.domElement.releasePointerCapture(event.pointerId);
    };
    window.addEventListener('keydown', keyDown, { passive: false });
    window.addEventListener('keyup', keyUp);
    renderer.domElement.addEventListener('pointerdown', pointerDown);
    renderer.domElement.addEventListener('pointermove', pointerMove);
    renderer.domElement.addEventListener('pointerup', pointerUp);
    renderer.domElement.addEventListener('pointercancel', pointerUp);
    renderer.domElement.addEventListener('lostpointercapture', pointerUp);
    const handleContextLost = (event: Event) => {
      event.preventDefault();
      if (contextLost) return;
      contextLost = true;
      graphicsLostRef.current = true;
      cancelAnimationFrame(animationId);
      resetWorldControls(keys, touchPointers.current, touch);
      resetWalkStick();
      engineAudioRef.current?.update(vehicleDynamicsRef.current, {
        speedKmh: 0, throttle: false, brake: false, active: false,
        enabled: false, volume: preferencesRef.current.volume,
      });
      if (audioContextRef.current?.state === 'running') void audioContextRef.current.suspend();
      speedCallback.current(0);
      setGraphicsLost(true);
      setWebGlFailed(true);
      setRendererMode('unavailable');
      setModelStatus('procedural');
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);
    const pauseWorld = () => {
      resetWorldControls(keys, touchPointers.current, touch);
      resetWalkStick();
      speedCallback.current(0);
      engineAudioRef.current?.update(vehicleDynamicsRef.current, {
        speedKmh: 0, throttle: false, brake: false, active: false,
        enabled: false, volume: preferencesRef.current.volume,
      });
      if (audioContextRef.current?.state === 'running') void audioContextRef.current.suspend();
      lastFrame = performance.now();
    };
    const resumeWorld = () => { lastFrame = performance.now(); };
    const handleVisibility = () => document.hidden ? pauseWorld() : resumeWorld();
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', pauseWorld);
    window.addEventListener('focus', resumeWorld);

    const resizeScene = () => {
      if (contextLost) return;
      const width = Math.max(host.clientWidth, 1);
      const height = Math.max(host.clientHeight, 1);
      const nextPixelRatio = pixelRatioForHost(width, height);
      const largestBufferArea = Math.max(renderWidth * renderHeight, width * height);
      const safeTransitionRatio = Math.min(
        currentRenderPixelRatio,
        nextPixelRatio,
        Math.sqrt(qualityConfig.maxRenderPixels / largestBufferArea),
      );
      if (safeTransitionRatio !== currentRenderPixelRatio) {
        renderer.setPixelRatio(safeTransitionRatio);
        currentRenderPixelRatio = safeTransitionRatio;
      }
      renderer.setSize(width, height);
      if (nextPixelRatio !== currentRenderPixelRatio) {
        renderer.setPixelRatio(nextPixelRatio);
        currentRenderPixelRatio = nextPixelRatio;
      }
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderWidth = width;
      renderHeight = height;
    };
    const resizeObserver = new ResizeObserver(resizeScene);
    resizeObserver.observe(host);
    window.addEventListener('resize', resizeScene);

    const tick = (now: number) => {
      if (contextLost) return;
      animationId = requestAnimationFrame(tick);
      const rawFrameMs = now - lastFrame;
      const dt = Math.min(rawFrameMs / 1000, 0.05);
      lastFrame = now;
      visualCycleElapsedMs += dt * 1000;
      const governor = frameSampler.sample(rawFrameMs, now);
      if (governor) {
        adaptiveScale = governor.scale;
        // Under sustained load, refresh shadows every third frame instead of every frame.
        renderer.shadowMap.autoUpdate = !governor.throttleShadows;
        const ratio = pixelRatioForHost(renderWidth, renderHeight);
        if (Math.abs(ratio - currentRenderPixelRatio) > 0.01) {
          renderer.setPixelRatio(ratio);
          renderer.setSize(renderWidth, renderHeight);
          currentRenderPixelRatio = ratio;
        }
        const statsElement = host.closest<HTMLElement>('.world-frame') ?? host;
        statsElement.dataset.renderScale = adaptiveScale.toFixed(2);
        statsElement.dataset.frameMs = governor.averageMs.toFixed(1);
      }
      shadowFrame += 1;
      if (!renderer.shadowMap.autoUpdate && shadowFrame % 3 === 0) renderer.shadowMap.needsUpdate = true;
      if (cityAssetController && now - lastCityAssetFocus >= 400) {
        cityAssetController.updateFocus(player.position);
        lastCityAssetFocus = now;
      }
      const signalPhase = ((now / 1000) % 18 + 18) % 18;
      const signalGreen = signalPhase >= 8 && signalPhase < 16;
      trafficCars.forEach((t) => {
        const currentPosition = activeRegion === 'city'
          ? trafficPositionAt(t.elapsedMs, t.phase, t.dir, t.lane, ISTANBUL_TRAFFIC_HALF_SPAN)
          : {
              x: getRoadCenter(activeRegion, wrapTrafficZ(t.startZ, t.elapsedMs, t.dir, 8)) + t.lane,
              z: wrapTrafficZ(t.startZ, t.elapsedMs, t.dir, 8),
            };
        const alongGap = activeRegion === 'city'
          ? t.dir * (player.position.x - currentPosition.x)
          : t.dir * (player.position.z - currentPosition.z);
        const acrossGap = activeRegion === 'city'
          ? Math.abs(player.position.z - currentPosition.z)
          : Math.abs(player.position.x - currentPosition.x);
        const playerBlocking = alongGap > 0.2 && alongGap < 8 && acrossGap < 3.8;
        const motion = activeRegion === 'city'
          ? advanceCityTraffic(
              t.elapsedMs,
              t.stoppedAt,
              dt,
              t.phase,
              t.dir,
              t.lane,
              signalGreen,
              playerBlocking,
              ISTANBUL_TRAFFIC_HALF_SPAN,
              ISTANBUL_ROAD_SPACING,
            )
          : advanceTrafficClock(t.elapsedMs, dt, 8, playerBlocking);
        const position = activeRegion === 'city'
          ? trafficPositionAt(motion.elapsedMs, t.phase, t.dir, t.lane, ISTANBUL_TRAFFIC_HALF_SPAN)
          : {
              x: getRoadCenter(activeRegion, wrapTrafficZ(t.startZ, motion.elapsedMs, t.dir, 8)) + t.lane,
              z: wrapTrafficZ(t.startZ, motion.elapsedMs, t.dir, 8),
            };
        const trafficCandidate = new THREE.Vector3(
          position.x,
          elevationAt(position.x, position.z),
          position.z,
        );
        const trafficYaw = activeRegion === 'city'
          ? (t.dir > 0 ? -Math.PI / 2 : Math.PI / 2)
          : (t.dir > 0 ? Math.PI : 0);
        const trafficBounds = (t.car.userData.localCollider as THREE.Box3 | undefined) ??
          new THREE.Box3(new THREE.Vector3(-.95, 0, -2.1), new THREE.Vector3(.95, 1.6, 2.1));
        const trafficBlocked = trafficCars.some((other) => other !== t &&
          Math.abs(other.car.position.y - trafficCandidate.y) < 2 &&
          Math.hypot(other.car.position.x - trafficCandidate.x, other.car.position.z - trafficCandidate.z) < 5);
        if (trafficBlocked || vehicleHitsWorld(trafficCandidate, trafficYaw, trafficBounds, obstacles)) {
          motion.movedMeters = 0;
          motion.stopped = true;
        } else {
          t.elapsedMs = motion.elapsedMs;
          t.stoppedAt = motion.stoppedAt;
          t.car.position.copy(trafficCandidate);
        }
        t.car.rotation.y = activeRegion === 'city'
          ? (t.dir > 0 ? -Math.PI / 2 : Math.PI / 2)
          : (t.dir > 0 ? Math.PI : 0);
        const trafficDistanceSquared = t.car.position.distanceToSquared(player.position);
        t.car.visible = trafficDistanceSquared <= qualityConfig.trafficCullRadius ** 2;
        if (!t.modelRequested && trafficDistanceSquared <= qualityConfig.trafficLoadRadius ** 2) {
          t.modelRequested = true;
          scheduleFleetModel(t.car, t.category, t.color, {}, false, t.visualProfile);
        }
        const wheels = t.car.userData.wheels as THREE.Object3D[] | undefined;
        const wheelRadius = Number(t.car.userData.wheelRadius ?? 0.35);
        const wheelRoll = trafficWheelRollRadians(motion.movedMeters, wheelRadius, t.dir);
        wheels?.forEach((wheel) => { wheel.rotation.x += wheelRoll; });
        const brakeMaterial = t.car.userData.brakeMaterial as THREE.MeshStandardMaterial | null;
        if (brakeMaterial && 'emissiveIntensity' in brakeMaterial) {
          const baseline = Number(brakeMaterial.userData.originalEmissiveIntensity ?? 0.3);
          brakeMaterial.emissiveIntensity = motion.stopped ? Math.max(2.2, baseline) : baseline;
        }
      });
      parkedActors.forEach((actor) => {
        const distanceSquared = actor.car.position.distanceToSquared(player.position);
        actor.car.visible = distanceSquared <= qualityConfig.parkedCullRadius ** 2;
        if (!actor.modelRequested && actor.car.visible) {
          actor.modelRequested = true;
          scheduleFleetModel(actor.car, actor.category, actor.color, {});
        }
      });
      for (const actor of marketActors) {
        const target = actor.car.position.clone().add(new THREE.Vector3(-3.1, 0, .5));
        actor.person?.update(dt, target, crowdFocus(), now / 1000, !inspectionTarget && onFootRef.current, qualityConfig.marketCullRadius);
      }
      activeBuyer?.update(dt, player.position.clone().add(new THREE.Vector3(-3.1, 0, .5)),
        crowdFocus(), now / 1000, !inspectionTarget && onFootRef.current, qualityConfig.marketCullRadius);
      syncRemotePlayers(now, dt);
      marketActors.forEach((actor) => {
        if (!actor) return;
        const focus = crowdFocus();
        const distanceSquared = actor.car.position.distanceToSquared(focus);
        actor.car.visible = distanceSquared <= qualityConfig.parkedCullRadius ** 2;
        if (!actor.modelRequested && actor.car.visible) {
          actor.modelRequested = true;
          const vehicleData = [...marketCarsRef.current, ...tradingRef.current.ownedCars].find((car) => car.id === actor.vehicleId);
          scheduleFleetModel(actor.car, actor.category, actor.color, {}, false, vehicleData?.visualProfile);
        }
      });

      if (activeRef.current && !document.hidden && onFootRef.current && walker) {
        player.updateMatrixWorld(true);
        // Test in the car's own frame: a rotated world AABB traps the driver beside the door.
        parkedHeroInverse.copy(player.matrixWorld).invert();
        const stick = walkStickRef.current;
        const forwardInput =
          (keys.has('w') || keys.has('arrowup') || touch.has('throttle') ? 1 : 0) -
          (keys.has('s') || keys.has('arrowdown') || touch.has('brake') ? 1 : 0) -
          stick.y;
        const turnInput =
          (keys.has('d') || keys.has('arrowright') || touch.has('right') ? 1 : 0) -
          (keys.has('a') || keys.has('arrowleft') || touch.has('left') ? 1 : 0) +
          stick.x;
        const running = stick.run || keys.has('shift');
        const walkerForward = new THREE.Vector3(turnInput, 0, -forwardInput);
        const moving = walkerForward.lengthSq() > .0025;
        if (walkerForward.lengthSq() > 1) walkerForward.normalize();
        walkerForward.applyAxisAngle(yAxis, footOrbit);
        if (moving) {
          walkerHeading = Math.atan2(-walkerForward.x, -walkerForward.z);
          walker.rotation.y = walkerHeading;
        }
        const walkingSpeed = running ? 4.15 : 2.15;
        const candidate = walker.position.clone().addScaledVector(walkerForward, walkingSpeed * dt);
        candidate.y = elevationAt(candidate.x, candidate.z);
        const clearOfTraffic = trafficCars.every(({ car }) => car.position.distanceTo(candidate) > 1.8);
        if (moving && clearOfTraffic &&
          canWalkTo(candidate, worldBounds, obstacles) &&
          canWalkTo(candidate.clone().applyMatrix4(parkedHeroInverse), Infinity, parkedHeroObstacles)) {
          walker.position.copy(candidate);
        }
        walkerMixer?.update(dt);
        setWalkerAnimation(moving, running);
        velocity = 0;
        steering = 0;
        if (now - lastFootUiAt > 250) {
          const nearbyOwn = [
            { id: vehicle.id, car: player },
            ...marketActors.filter((actor) => actor.owned).map((actor) => ({ id: actor.vehicleId!, car: actor.car })),
          ].filter((item) => canEnterVehicle(walker!.position.distanceTo(item.car.position), velocity))
            .sort((a, b) => a.car.position.distanceToSquared(walker!.position) - b.car.position.distanceToSquared(walker!.position))[0];
          nearbyOwnedIdRef.current = nearbyOwn?.id ?? '';
          setNearbyOwnedCar(nearbyOwn ? tradingRef.current.ownedCars.find((car) => car.id === nearbyOwn.id) ?? null : null);
          const closeToCar = !!nearbyOwn;
          if (knownNearbyCar !== closeToCar) {
            knownNearbyCar = closeToCar;
            setVehicleNearby(closeToCar);
          }
          const nearbyActor = marketActors.find((actor) =>
            actor?.vehicleId &&
            !actor.owned &&
            actor.car.visible &&
            actor.car.position.distanceTo(walker!.position) <= 6.2 &&
            marketCarsRef.current.some((item) => item.id === actor.vehicleId),
          );
          const nextMarketCar = nearbyActor
            ? marketCarsRef.current.find((item) => item.id === nearbyActor.vehicleId) ?? null
            : null;
          const nextMarketId = nextMarketCar?.id ?? '';
          nearbySalePoseRef.current = nearbyActor ? {
            x: nearbyActor.car.position.x, z: nearbyActor.car.position.z, yaw: nearbyActor.car.rotation.y,
          } : undefined;
          setAtMarketBay(marketBays.some((bay) => bay.position.distanceTo(player.position) < 4));
          const deskNear = !!dealership && Math.hypot(walker.position.x - DEALER_COMPUTER.x, walker.position.z - DEALER_COMPUTER.z) < DEALER_COMPUTER_REACH;
          if (deskNear !== nearComputerRef.current) {
            nearComputerRef.current = deskNear;
            setNearComputer(deskNear);
            dealership?.setComputerActive(deskNear);
          }
          const counter = serviceFixtures?.shop.counter;
          const shopNear = !!counter && Math.hypot(walker.position.x - counter.x, walker.position.z - counter.z) < FUEL_SHOP_REACH;
          if (shopNear !== nearShopRef.current) {
            nearShopRef.current = shopNear;
            setNearShop(shopNear);
            if (!shopNear) setShopOpen(false);
          }
          if (knownMarketCarId !== nextMarketId) {
            knownMarketCarId = nextMarketId;
            setNearbyMarketCar(nextMarketCar);
          }
          positionElementRef.current = { x: walker.position.x, z: walker.position.z, yaw: walkerHeading };
          setWorldPosition({ x: walker.position.x, z: walker.position.z });
          worldPoseRef.current = {
            region: activeRegion,
            carX: player.position.x,
            carZ: player.position.z,
            carYaw: player.rotation.y,
            onFoot: true,
            footX: walker.position.x,
            footZ: walker.position.z,
            footYaw: walkerHeading,
            camera: savedCameraMode,
          };
          lastFootUiAt = now;
        }
      } else if (activeRef.current && !document.hidden && !exitPending && playerModelReady && fuelRef.current > 0) {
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
        const handbrake = keys.has(' ') || touch.has('handbrake');
        const analogSteer = analogSteerRef.current;

        const motion = stepVehicleMotion(
          { velocity, steering },
          { throttle, brake, left, right, handbrake, steer: analogSteer, gear: driveGearRef.current },
          dynamics,
          dt,
          preferences.weather === 'rain' ? 0.82 : 0,
        );
        velocity = motion.velocity;
        steering = motion.steering;
        const previousYaw = player.rotation.y;
        player.rotation.y -= motion.yawRate * dt;

        const previous = player.position.clone();
        playerForward.set(0, 0, -1).applyAxisAngle(
          new THREE.Vector3(0, 1, 0),
          player.rotation.y,
        );
        player.position.addScaledVector(playerForward, velocity * dt);
        player.position.x = clamp(player.position.x, -worldBounds, worldBounds);
        player.position.z = clamp(player.position.z, -worldBounds, worldBounds);
        player.position.y = elevationAt(player.position.x, player.position.z);

        const movedThisFrame = previous.distanceToSquared(player.position) > 0.000001;
        const collisionStep = sweepVehicle(previous, player.position, player.rotation.y, playerLocalCollider, obstacles);
        player.position.copy(collisionStep.position);
        const hitBuilding = collisionStep.collided;
        const hitTraffic = trafficCars.some(({ car }) => {
          const local = car.userData.localCollider as THREE.Box3 | undefined;
          if (!local) return false;
          car.updateMatrixWorld(true);
          return vehicleIntersectsObstacle(player.position, player.rotation.y, playerLocalCollider,
            local.clone().applyMatrix4(car.matrixWorld));
        });
        const collided = hitBuilding || hitTraffic;
        const impactSpeed = Math.abs(velocity);
        if (collided && movedThisFrame) {
          player.position.copy(previous);
          player.rotation.y = previousYaw;
          velocity *= -0.17;
          if (isImpactEligible(impactSpeed, collisionLatched, now - lastCrashAt)) {
            lastCrashAt = now;
            collisionLatched = true;
            crashCallback.current();
          }
        } else if (!collided && !throttle && !brake && !left && !right && Math.abs(analogSteer) < 0.05) {
          collisionLatched = false;
        }

        distance += Math.abs(velocity) * dt;
        const wheels = player.userData.wheels as THREE.Object3D[];
        for (const wheel of wheels) {
          wheel.rotation.x -= velocity * dt * 2.7;
        }
        if (now - lastTelemetryAt > 220) {
          speedCallback.current(Math.round(velocity * 3.6), throttle);
          lastTelemetryAt = now;
        }
        if (distance >= 350 && now - lastFuelStep > 4500) {
          fuelCallback.current(0.07);
          distance = 0;
          lastFuelStep = now;
        }
      } else {
        velocity *= Math.max(0, 1 - dt * 1.8);
        engineAudioRef.current?.update(vehicleDynamicsRef.current, {
          speedKmh: 0,
          throttle: false,
          brake: false,
          active: false,
          enabled: preferencesRef.current.soundEnabled,
          volume: preferencesRef.current.volume,
        });
      }
      if (serviceFixtures) updateServices(now, dt);
      if (!onFootRef.current && now - lastFootUiAt > 420) {
        positionElementRef.current = { x: player.position.x, z: player.position.z, yaw: player.rotation.y };
        setWorldPosition({ x: player.position.x, z: player.position.z });
        worldPoseRef.current = {
          region: activeRegion,
          carX: player.position.x,
          carZ: player.position.z,
          carYaw: player.rotation.y,
          onFoot: false,
          footX: player.position.x,
          footZ: player.position.z,
          footYaw: player.rotation.y,
          camera: currentCamera,
        };
        lastFootUiAt = now;
      }

      if (activeRegion === 'city' && now - lastMultiplayerSendAt >= 100) {
        const onFootNow = onFootRef.current && !!walker;
        const source = onFootNow ? walker! : player;
        const movingOnFoot = onFootNow && (
          Math.abs(walkStickRef.current.x) > .05 || Math.abs(walkStickRef.current.y) > .05 ||
          keys.has('w') || keys.has('a') || keys.has('s') || keys.has('d') || touch.size > 0
        );
        const wheels = player.userData.wheels as THREE.Object3D[] | undefined;
        multiplayer.publish({
          x: source.position.x, z: source.position.z, yaw: onFootNow ? walkerHeading : player.rotation.y,
          speed: onFootNow ? 0 : Math.max(-86, Math.min(86, velocity)),
          steer: Math.max(-1, Math.min(1, steering)),
          wheel: wheels?.[0]?.rotation.x ?? 0,
          onFoot: onFootNow, walking: movingOnFoot,
          running: movingOnFoot && (walkStickRef.current.run || keys.has('shift')),
        });
        lastMultiplayerSendAt = now;
      }

      pedestrians.forEach((p, index) => {
        const focus = crowdFocus();
        const distanceSq = p.group.position.distanceToSquared(focus);
        if (distanceSq > qualityConfig.pedestrianCullRadius ** 2) {
          p.group.visible = false;
          return;
        }
        p.group.visible = true;
        const phase = now * 0.0004 * p.speed + p.phase;
        p.group.position.x = p.base + Math.sin(phase) * 9;
        const heading = Math.cos(phase) > 0 ? Math.PI / 2 : -Math.PI / 2;
        p.group.rotation.y = heading + WALKER_MODEL_FORWARD_OFFSET;
        const swing = Math.sin(now * 0.0075 * p.speed + index) * 0.55;
        const slot = p.detailIndex === undefined ? undefined : streetHumanPool[p.detailIndex];
        const closeHuman = !!slot && distanceSq < 30 ** 2;
        const farHuman = !closeHuman && !!p.far;
        p.primitive.visible = !closeHuman && !farHuman;
        if (slot) slot.model.visible = closeHuman;
        if (closeHuman) slot?.mixer.update(dt);
        if (p.far) {
          p.far.model.visible = farHuman;
          if (farHuman) {
            // Distant people animate at ~10 Hz to keep skinning cost low.
            p.far.clock += dt;
            if (p.far.clock >= 0.1) { p.far.mixer.update(p.far.clock); p.far.clock = 0; }
          }
        }
        const legs = p.primitive.userData.legs as THREE.Object3D[];
        const armsList = p.primitive.userData.arms as THREE.Object3D[];
        legs[0].rotation.x = closeHuman ? 0 : swing;
        legs[1].rotation.x = closeHuman ? 0 : -swing;
        armsList[0].rotation.x = closeHuman ? 0 : -swing * 0.8;
        armsList[1].rotation.x = closeHuman ? 0 : swing * 0.8;
        p.group.position.y = elevationAt(p.group.position.x, p.group.position.z);
        p.primitive.position.y = -0.14 + (closeHuman ? 0 : Math.abs(Math.sin(now * 0.0075 * p.speed + index)) * 0.012);
      });
      if (now - lastPedestrianDetailSync > 900) syncStreetPedestrianPool();
      if (now - lastMarketDetailSync > 900) syncMarketHumanPool();
      trees.forEach((tree, index) => {
        tree.rotation.z = Math.sin(now * 0.0009 + index) * 0.012;
        tree.rotation.x = Math.cos(now * 0.0007 + index * 1.7) * 0.01;
      });

      const topMs = getVehicleHandling(vehicleDynamicsRef.current, preferences.weather === 'rain' ? 0.82 : 0).maxSpeedMps;
      const speedRatio = clamp(Math.abs(velocity) / topMs, 0, 1);
      const accel = dt > 0 ? (velocity - lastVelocity) / dt : 0;
      lastVelocity = velocity;
      bodyPitch += (clamp(-accel * 0.004, -0.05, 0.05) - bodyPitch) * Math.min(dt * 5, 1);
      bodyRoll += (-steering * speedRatio * 0.05 - bodyRoll) * Math.min(dt * 4, 1);
      const swayGroup = player.userData.sway as THREE.Object3D;
      swayGroup.rotation.x = bodyPitch;
      swayGroup.rotation.z = bodyRoll;
      for (const hub of player.userData.frontHubs as THREE.Object3D[]) hub.rotation.y = -steering * 0.38;
      const cabin = player.userData.cockpit as THREE.Group | undefined;
      const steeringWheel = cabin?.userData.steeringWheel as THREE.Object3D | undefined;
      if (steeringWheel) steeringWheel.rotation.z = -steering * 0.52;
      const updateCabinTelemetry = cabin?.userData.updateTelemetry as ((rpm: number, speedKmh: number) => void) | undefined;
      if (updateCabinTelemetry) {
        const engineTelemetry = getEngineTelemetry(
          vehicleDynamicsRef.current,
          velocity * 3.6,
          keys.has('w') || keys.has('arrowup') || touch.has('throttle'),
        );
        updateCabinTelemetry(engineTelemetry.rpm, Math.abs(velocity * 3.6));
      }
      const proceduralTail = player.userData.tail as THREE.MeshStandardMaterial | undefined;
      if (proceduralTail) proceduralTail.emissiveIntensity = accel < -2 ? 2.4 : nightNow ? 1.1 : 0.45;
      const brakeMaterial = player.userData.brakeMaterial as THREE.MeshStandardMaterial | null;
      if (brakeMaterial?.emissive) {
        brakeMaterial.emissiveIntensity =
          accel < -2.3 ? 3.2 : Number(brakeMaterial.userData.originalEmissiveIntensity ?? 0.3);
      }
      const headlightMaterial = player.userData.lamp as THREE.MeshStandardMaterial | null;
      if (headlightMaterial?.emissive) headlightMaterial.emissiveIntensity = nightNow ? 2.4 : 0.2;

      const dayCycleDurationMs = 18 * 60 * 1000;
      const visualPhase = Math.PI + ((visualCycleElapsedMs % dayCycleDurationMs) / dayCycleDurationMs) * Math.PI * 2;
      const daylight = clamp((Math.sin(visualPhase - Math.PI / 2) + 0.08) * 0.95, 0.08, 1);
      const atmosphereDay = THREE.MathUtils.smoothstep(daylight, 0.08, 0.62);
      nightNow = daylight < 0.22;
      if (now - lastSkyUpdate > 3_000) {
        skyDome.update(daylight, preferences.weather, visualPhase);
        lastSkyUpdate = now;
      }
      const lightFocus = crowdFocus();
      if (now - lastVehicleShadowBudgetAt > 500) {
        fleetInstances.forEach((model) => {
          setFleetDetailForDistance(model, Math.sqrt(model.getWorldPosition(vehicleShadowPosition).distanceToSquared(camera.position)));
        });
        const budget = quality === 'high' ? 6 : quality === 'medium' ? 3 : 1;
        const nearest = [...fleetInstances]
          .filter(model => model.parent?.visible)
          .map(model => ({ model, distance: model.getWorldPosition(vehicleShadowPosition).distanceToSquared(lightFocus) }))
          .filter(({ distance }) => distance < 35 ** 2)
          .sort((a, b) => a.distance - b.distance)
          .slice(0, budget);
        const casters = new Set(nearest.map(({ model }) => model));
        fleetInstances.forEach(model => {
          const enabled = casters.has(model);
          if (model.userData.sunShadowEnabled === enabled) return;
          model.userData.sunShadowEnabled = enabled;
          model.traverse(object => {
            if (object instanceof THREE.Mesh) object.castShadow = enabled && !!object.userData.vehicleSunShadowEligible;
          });
        });
        lastVehicleShadowBudgetAt = now;
      }
      sun.position.copy(lightFocus).add(new THREE.Vector3(Math.cos(visualPhase) * 52, 12 + daylight * 62, Math.sin(visualPhase) * 44));
      const weatherLight = preferences.weather === 'cloudy' ? 0.68 : preferences.weather === 'fog' ? 0.74 : preferences.weather === 'rain' ? 0.82 : 1;
      sun.intensity = (0.34 + daylight * 2.65) * weatherLight;
      sun.color.copy(nightSunColor).lerp(daySunColor, atmosphereDay);
      hemisphere.color.copy(nightAmbientColor).lerp(dayAmbientColor, atmosphereDay);
      hemisphere.groundColor.copy(nightGroundColor).lerp(dayGroundColor, atmosphereDay);
      hemisphere.intensity = 0.68 + daylight * 0.55;
      liveSkyColor.copy(nightSkyColor).lerp(daySkyColor, atmosphereDay);
      // The downloaded HDR sky must actually be displayed. Assigning the flat
      // color every frame previously discarded it even after a successful load.
      const showPhotographicSky = !!loadedSkyHdr && atmosphereDay > .35;
      skyDome.group.visible = !showPhotographicSky;
      scene.background = showPhotographicSky ? loadedSkyHdr : liveSkyColor;
      scene.backgroundIntensity = showPhotographicSky ? .65 * weatherLight * (.4 + .6 * daylight) : 1;
      liveFogColor.copy(nightFogColor).lerp(dayFogColor, atmosphereDay);
      (scene.fog as THREE.Fog).color.copy(liveFogColor);
      if (scene.environment) scene.environmentIntensity = 0.28 + daylight * 0.34;
      if (headlightSpot) headlightSpot.intensity = nightNow ? 120 : 0;
      if (rainPoints && rainPositions) {
        rainPoints.position.set(player.position.x, player.position.y, player.position.z);
        const rain = rainPositions.array as Float32Array;
        for (let i = 0; i < rain.length; i += 3) {
          rain[i + 1] -= dt * 23;
          rain[i] += dt * 3.4;
          if (rain[i + 1] < 0) {
            rain[i + 1] = 24;
            rain[i] = (Math.random() - 0.5) * 64;
            rain[i + 2] = (Math.random() - 0.5) * 64;
          }
        }
        rainPositions.needsUpdate = true;
      }
      if (trafficSignals.length) {
        const signalPhase = Math.floor((now / 1000) % 18);
        const activeLamp = signalPhase < 8 ? 0 : signalPhase < 16 ? 2 : 1;
        trafficSignals.forEach((signal) => {
          const lamps = signal.userData.lamps as THREE.Mesh[];
          lamps.forEach((lamp, index) => {
            const material = lamp.material as THREE.MeshStandardMaterial;
            material.emissiveIntensity = index === activeLamp ? 2.4 : 0.08;
          });
        });
      }
      if (nightNow !== previousNight) {
        scene.traverse((object) => {
          if (!(object instanceof THREE.Mesh)) return;
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => {
            if (!(material instanceof THREE.MeshStandardMaterial) || material.emissiveIntensity <= 0) return;
            material.userData.dayEmissive ??= material.emissiveIntensity;
            material.emissiveIntensity = nightNow
              ? Math.max(material.userData.dayEmissive, 1.4)
              : material.userData.dayEmissive;
          });
        });
        previousNight = nightNow;
      }
      if (headlightMaterial?.emissive) headlightMaterial.emissiveIntensity = nightNow ? 2.4 : 0.2;
      sun.target.position.copy(lightFocus);
      sun.target.updateMatrixWorld();
      const cockpitLookHeight = cockpitAnchor ? cockpitAnchor.y + 0.06 : 0.9;
      const lookTarget = player.position
        .clone()
        .add(
          playerForward
            .clone()
            .multiplyScalar(currentCamera === 'cockpit' ? 8 : 2.2)
           .add(new THREE.Vector3(
             0,
             currentCamera === 'cockpit' ? cockpitLookHeight : isCityEnvironment ? 1.55 : 1.15,
             0,
           )),
        );

      if (onFootRef.current && walker) {
        const forward = new THREE.Vector3(0, 0, -1).applyAxisAngle(yAxis, footOrbit);
        const footCamera = walker.position.clone().addScaledVector(forward, -4.3);
        footCamera.y += 2.05;
        camera.position.lerp(footCamera, Math.min(dt * 5, 1));
        lookTarget.copy(walker.position).add(new THREE.Vector3(0, 1.35, 0));
        currentCamera = 'follow';
      } else if (currentCamera === 'cockpit' && cockpitAnchor) {
        const insideOffset = cockpitAnchor.clone().applyAxisAngle(yAxis, player.rotation.y);
        camera.position.copy(player.position).add(insideOffset);
      } else if (currentCamera === 'exterior') {
        exteriorOrbit += (Number(keys.has('arrowright')) - Number(keys.has('arrowleft'))) * dt * 0.65;
        exteriorRenderedOrbit = THREE.MathUtils.damp(exteriorRenderedOrbit, exteriorOrbit, 10, dt);
        const orbital = new THREE.Vector3(Math.sin(exteriorRenderedOrbit) * 6, 2.7, Math.cos(exteriorRenderedOrbit) * 6)
          .applyAxisAngle(yAxis, player.rotation.y);
        // Smooth the angle on the orbit, not a chord through the car. A fast
        // touch drag used to move the camera inside the body and crop the view.
        camera.position.copy(player.position).add(orbital);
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
      if (inspectionTarget) {
        const car = inspectionTarget.car;
        const eye = car.userData.cabinProfile?.eyeAnchor as [number, number, number] | undefined;
        const anchor = eye ? new THREE.Vector3(...eye) : undefined;
        const offset = inspectionTarget.inside
          ? (anchor?.clone() ?? new THREE.Vector3(-.38, 1.12, -.1))
          : new THREE.Vector3(Math.sin(inspectionOrbit) * 5.5, 2.5, Math.cos(inspectionOrbit) * 5.5);
        if (inspectionTarget.inside) offset.applyAxisAngle(yAxis, car.rotation.y);
        camera.position.copy(car.position).add(offset);
        lookTarget.copy(car.position).add(inspectionTarget.inside
          ? new THREE.Vector3(0, 1.05, -8).applyAxisAngle(yAxis, car.rotation.y)
          : new THREE.Vector3(0, 1, 0));
      }
      const targetFov = (currentCamera === 'cockpit' ? 78 : currentCamera === 'exterior' ? 54 : isCityEnvironment ? 53 : 56) + speedRatio * 12;
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov += (targetFov - camera.fov) * Math.min(dt * 3, 1);
        camera.updateProjectionMatrix();
      }
      if (currentCamera === 'cockpit') {
        lookTarget.copy(camera.position).addScaledVector(playerForward, 5);
        lookTarget.y -= 0.25;
      } else if (speedRatio > 0.5) {
        lookTarget.y += Math.sin(now * 0.05) * 0.012 * speedRatio;
      }
      camera.lookAt(lookTarget);
      skyDome.group.position.copy(camera.position);
      engineAudioRef.current?.update(vehicleDynamicsRef.current, {
        speedKmh: velocity * 3.6,
        throttle: keys.has('w') || keys.has('arrowup') || touch.has('throttle'),
        brake: keys.has('s') || keys.has('arrowdown') || touch.has('brake'),
        active: activeRef.current && !document.hidden && !contextLost && !onFootRef.current,
        enabled: preferencesRef.current.soundEnabled,
        volume: preferencesRef.current.volume,
      });
      try {
        renderer.render(scene, camera);
        if (now - lastRendererStatsAt >= 1000) {
          const stats = renderer.info.render;
          const statsElement = host.closest<HTMLElement>('.world-frame') ?? host;
          statsElement.dataset.rendererCalls = String(stats.calls);
          statsElement.dataset.rendererTriangles = String(stats.triangles);
          statsElement.dataset.rendererGeometries = String(renderer.info.memory.geometries);
          statsElement.dataset.rendererTextures = String(renderer.info.memory.textures);
          statsElement.dataset.rendererStatsAt = String(Math.round(now));
          lastRendererStatsAt = now;
        }
      } catch (error) {
        console.warn('3D çizimi durdu; grafik oturumu yeniden başlatılmalı.', error);
        handleContextLost(new Event('webglcontextlost', { cancelable: true }));
      }
    };
    animationId = requestAnimationFrame(tick);

    return () => {
      active = false;
      assetAbort.abort();
      if (journeyNoticeTimerRef.current !== null) {
        window.clearTimeout(journeyNoticeTimerRef.current);
        journeyNoticeTimerRef.current = null;
      }
      cancelAnimationFrame(animationId);
      resizeObserver.disconnect();
      window.removeEventListener('resize', resizeScene);
      cityAssetController?.dispose();
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      renderer.domElement.removeEventListener('pointerdown', pointerDown);
      renderer.domElement.removeEventListener('pointermove', pointerMove);
      renderer.domElement.removeEventListener('pointerup', pointerUp);
      renderer.domElement.removeEventListener('pointercancel', pointerUp);
      renderer.domElement.removeEventListener('lostpointercapture', pointerUp);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', pauseWorld);
      window.removeEventListener('focus', resumeWorld);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost, false);
      walkerMixer?.stopAllAction();
      enterExitRef.current = () => {};
      syncMarketDisplaysRef.current = () => {};
      activeBuyer?.dispose();
      marketActors.forEach((actor) => actor.person?.dispose());
      marketHumanAssignments.clear();
      streetHumanPool.forEach(({ model, mixer }) => disposeCrowdClone(model, mixer));
      pedestrians.forEach((pedestrian) => { if (pedestrian.far) disposeCrowdClone(pedestrian.far.model, pedestrian.far.mixer); });
      marketFarAssignments.forEach((model) => disposeCrowdClone(model));
      marketFarAssignments.clear();
      marketHumanPool.forEach((model) => disposeCrowdClone(model));
      staff.forEach(({ actor }) => actor.dispose());
      teleportMarketRef.current = () => {};
      inspectRef.current = () => {};
      setInspection(false);
      onFootRef.current = false;
      resetWalkStick();
      setOnFoot(false);
      setVehicleNearby(false);
      setNearbyMarketCar(null);
      remoteActors.forEach(disposeRemoteActor);
      remoteActors.clear();
      fleetInstances.forEach((instance) => disposeFleetVehicle(instance));
      fleetInstances.clear();
      vehicleContactShadows.dispose();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          if (
            !object.userData.fleetSharedGeometry &&
            !object.userData.citySharedGeometry &&
            !object.geometry.userData.citySharedGeometry &&
            !isSharedVehicleGeometry(object.geometry)
          ) object.geometry.dispose();
          const materials = Array.isArray(object.material)
            ? object.material
            : [object.material];
          if (!object.userData.fleetSharedMaterial && !object.userData.citySharedMaterial) {
            materials.forEach((material) => material.dispose());
          }
        }
      });
      scene.environment?.dispose();
      loadedHdr?.dispose();
      loadedSkyHdr?.dispose();
      loadedSurfaceTextures.forEach((texture) => texture.dispose());
      walkerTextures.forEach((texture) => texture.dispose());
      crowdTemplateGeometries.forEach((geometry) => geometry.dispose());
      renderer.forceContextLoss();
      renderer.dispose();
      renderer.domElement.remove();
      resetWorldControls(keys, touchPointers.current, touch);
      stopInputRef.current = () => {};
    };
  }, [
    characterId,
    retryNonce,
    vehicle.color,
    vehicle.id,
    vehicle.category,
    vehicle.visualProfile,
    vehicle.tiresUpgrade,
    vehicle.brakesUpgrade,
    vehicle.suspensionUpgrade,
    vehicle.cosmetics?.wheelStyle,
    vehicle.cosmetics?.spoiler,
    vehicle.cosmetics?.bodyKit,
    preferences.region,
    preferences.weather,
    preferences.quality,
  ]);

  useEffect(() => {
    const canvas = fallbackCanvasRef.current;
    if (!canvas || !webGlFailed || !fallbackEnabled) return;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) return;

    const keys = new Set<string>();
    stopInputRef.current = () => {
      resetWorldControls(keys, touchPointers.current, touchControls.current);
    };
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
      if (!activeRef.current || document.hidden) return;
      if (key === 'h' && !event.repeat) hornRef.current();
      if (!event.repeat) void unlockAudio();
      keys.add(key);
      if (key === 'r') velocity = 0;
    };
    const keyUp = (event: KeyboardEvent) => keys.delete(event.key.toLowerCase());
    window.addEventListener('keydown', keyDown, { passive: false });
    window.addEventListener('keyup', keyUp);
    const pauseFallback = () => {
      resetWorldControls(keys, touchPointers.current, touchControls.current);
      engineAudioRef.current?.update(vehicleDynamicsRef.current, {
        speedKmh: 0, throttle: false, brake: false, active: false, enabled: false, volume: preferencesRef.current.volume,
      });
      lastFrame = performance.now();
    };
    const resumeFallback = () => { lastFrame = performance.now(); };
    const onFallbackVisibility = () => document.hidden ? pauseFallback() : resumeFallback();
    document.addEventListener('visibilitychange', onFallbackVisibility);
    window.addEventListener('blur', pauseFallback);
    window.addEventListener('focus', resumeFallback);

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
      if (activeRef.current && !document.hidden && fuelRef.current > 0) {
        const motion = stepVehicleMotion(
          { velocity, steering },
          {
            throttle, brake, left, right, handbrake: keys.has(' ') || touchControls.current.has('handbrake'),
            steer: analogSteerRef.current, gear: driveGearRef.current,
          },
          vehicleDynamicsRef.current,
          dt,
          preferencesRef.current.weather === 'rain' ? 0.82 : 0,
        );
        velocity = motion.velocity;
        steering = motion.steering;
        laneOffset += velocity * dt;
        distance += Math.abs(velocity) * dt;
        if (now - lastTelemetryAt > 220) {
          speedCallback.current(Math.round(velocity * 3.6), throttle);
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
      engineAudioRef.current?.update(vehicleDynamicsRef.current, {
        speedKmh: velocity * 3.6,
        throttle,
        brake,
        active: activeRef.current && !document.hidden,
        enabled: preferencesRef.current.soundEnabled,
        volume: preferencesRef.current.volume,
      });

      const horizon = height * 0.4;
      const sky = context.createLinearGradient(0, 0, 0, horizon);
      const isNight = Math.sin((now % 150_000) / 150_000 * Math.PI * 2 - Math.PI / 2) < -0.72;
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
      document.removeEventListener('visibilitychange', onFallbackVisibility);
      window.removeEventListener('blur', pauseFallback);
      window.removeEventListener('focus', resumeFallback);
      resetWorldControls(keys, touchPointers.current, touchControls.current);
      stopInputRef.current = () => {};
      engineAudioRef.current?.update(vehicleDynamicsRef.current, {
        speedKmh: 0, throttle: false, brake: false, active: false,
        enabled: false, volume: preferencesRef.current.volume,
      });
    };
  }, [
    webGlFailed,
    fallbackEnabled,
    active,
    preferences.weather,
    vehicle.color,
    vehicle.topSpeed,
    vehicle.acceleration,
    vehicle.tiresUpgrade,
    vehicle.brakesUpgrade,
  ]);

  const setControl = (event: ReactPointerEvent<HTMLButtonElement>, control: TouchControl) => {
    if (graphicsLostRef.current && !fallbackEnabled) return;
    event.preventDefault();
    if (touchPointers.current.has(event.pointerId)) return;
    touchPointers.current.set(event.pointerId, control);
    touchControls.current.clear();
    controlsForPointers(touchPointers.current).forEach((activeControl) => touchControls.current.add(activeControl));
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Capture may be unavailable in an embedded Android browser.
    }
    void unlockAudio();
  };
  const releaseControl = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!releasePointer(touchPointers.current, event.pointerId)) return;
    touchControls.current.clear();
    controlsForPointers(touchPointers.current).forEach((activeControl) => touchControls.current.add(activeControl));
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // The platform may already have released capture after cancellation.
    }
  };
  const updateWalkStick = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const radius = Math.max(1, Math.min(rect.width, rect.height) * 0.38);
    const x = clamp((event.clientX - (rect.left + rect.width / 2)) / radius, -1, 1);
    const y = clamp((event.clientY - (rect.top + rect.height / 2)) / radius, -1, 1);
    walkStickRef.current = { ...walkStickRef.current, x, y };
    setWalkStickPosition({ x, y });
  };
  const beginWalkStick = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    stickPointerRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is optional on embedded Android browsers.
    }
    updateWalkStick(event);
  };
  const endWalkStick = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (stickPointerRef.current?.id !== event.pointerId) return;
    stickPointerRef.current = null;
    walkStickRef.current = { ...walkStickRef.current, x: 0, y: 0 };
    setWalkStickPosition({ x: 0, y: 0 });
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // The browser may have released capture already.
    }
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
      data-on-foot={onFoot}
      data-world-x={worldPosition.x.toFixed(2)}
      data-world-z={worldPosition.z.toFixed(2)}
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
            <span>{getFleetProfileLabel(vehicle.visualProfile ?? DEFAULT_VISUAL_PROFILE[vehicle.category])} hazırlanıyor · gerçek model yüklenene kadar sürüş kilitli</span>
          ) : modelStatus === 'error' ? (
            <span>{getFleetProfileLabel(vehicle.visualProfile ?? DEFAULT_VISUAL_PROFILE[vehicle.category])} alınamadı · sürüş durduruldu</span>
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
      {!webGlFailed && modelStatus === 'ready' && sceneAssetsLoading && !sceneAssetWarning && (
        <div className="hd-model-status" role="status" aria-live="polite">
          <span className="hd-model-status-light" />
          <span>Gerçek şehir modelleri yükleniyor · yakın yapılar öncelikli</span>
        </div>
      )}
      {!webGlFailed && modelStatus === 'ready' && sceneAssetWarning && (
        <div className="hd-model-status hd-model-error" role="status">
          <span className="hd-model-status-light" />
          <span>Şehir modeli veya çevre dokusu alınamadı · bina yedeği kullanılmadı.</span>
          <button type="button" onClick={() => {
            setModelStatus('loading');
            setRetryNonce((value) => value + 1);
          }} data-testid="button-retry-scene-assets">Yeniden dene</button>
        </div>
      )}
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
          </div>
        </section>
      )}
      <div className="world-location" aria-hidden="true">
        <span className="location-pulse" />
        {getRegionLabel(preferences.region)}
      </div>
      {preferences.region === 'city' && (
        <CityMap
          worldPosition={worldPosition}
          yaw={positionElementRef.current.yaw}
          onFoot={onFoot}
          onExpandedChange={setCityMapExpanded}
        />
      )}
      <div className="world-car-tag">
        <span className="car-tag-dot" style={{ backgroundColor: vehicle.color }} />
        <span><strong>{vehicle.name}</strong><small>{modelStatus === 'ready' ? `${getFleetProfileLabel(vehicle.visualProfile ?? DEFAULT_VISUAL_PROFILE[vehicle.category])} · gerçek 3D model` : `${vehicle.category} · model hazırlanıyor`}</small></span>
      </div>
      <div className="world-action-bar" aria-label="Sahne seçenekleri">
        {!webGlFailed && (
          <>
            {!onFoot && (
              <button type="button" onClick={() => cameraControlRef.current()} aria-label="Kamera görünümünü değiştir" title="Kamera · C" data-testid="button-camera-mode">
                {cameraMode === 'follow' ? 'TAKİP' : cameraMode === 'exterior' ? 'DIŞ' : 'KOKPİT'}
              </button>
            )}
            <button type="button" onClick={() => teleportMarketRef.current()} aria-label="Açık oto pazarına git" data-testid="button-world-market">
              PAZAR
            </button>
            <button type="button" onClick={onOpenMarket} aria-label="Araç ilanlarını aç">İLANLAR</button>
            <button
              type="button"
              className={onFoot ? 'world-exit-button world-enter-button' : 'world-exit-button'}
              onClick={() => enterExitRef.current()}
              disabled={onFoot && !vehicleNearby}
              aria-label={onFoot ? vehicleNearby ? 'Araca geri bin' : 'Araca yaklaş' : 'Araçtan in'}
              data-testid="button-enter-exit-vehicle"
            >
              {onFoot ? vehicleNearby ? 'ARACA BİN (F)' : 'YAYA' : 'ARAÇTAN İN'}
            </button>
            <button
              type="button"
              onClick={() => {
                const target = hostRef.current?.closest<HTMLElement>('.drive-scene') ??
                  hostRef.current?.parentElement;
                if (target?.requestFullscreen) {
                  void target.requestFullscreen().then(() => {
                    const orientation = screen.orientation as ScreenOrientation & { lock?: (value: string) => Promise<void> };
                    void orientation.lock?.('landscape').catch(() => undefined);
                  }).catch(() => undefined);
                }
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
      {characterStatus === 'loading' && (
        <div className="walker-status" role="status" aria-live="polite" data-testid="driver-character-loading">
          <span className="hd-model-status-light" /> Yaya karakteri hazırlanıyor
        </div>
      )}
      {characterStatus === 'error' && (
        <div className="walker-status walker-error" role="status" data-testid="driver-character-error">
          Karakter modeli alınamadı.
          <button type="button" onClick={() => characterRetryRef.current()} data-testid="button-retry-driver-character">Yeniden dene</button>
        </div>
      )}
      {journeyNotice && (
        <div className="vehicle-exit-notice" role="alert" data-testid="vehicle-exit-notice">
          {journeyNotice}
        </div>
      )}
      {onFoot && nearComputer && !computerOpen && !inspection && (
        <button type="button" className="dealer-computer-prompt" onClick={() => setComputerOpen(true)} data-testid="button-open-computer">
          BİLGİSAYAR · İLAN SİTESİ (E)
        </button>
      )}
      {computerOpen && (
        <DealerComputer
          money={money}
          activeVehicleId={vehicle.id}
          marketCars={marketCars}
          ownedCars={ownedCars}
          playerListedVehicleIds={playerListedVehicleIds}
          onPlayerListingIds={onPlayerListingIds}
          listings={listings}
          buyerOffers={buyerOffers}
          worldParking={worldParking}
          onBuy={onBuy}
          onPreparePlayerMarket={onPreparePlayerMarket}
          onApplyPlayerMarketSave={onApplyPlayerMarketSave}
          onNegotiate={onNegotiate}
          onList={onList}
          onCancelListing={onCancelListing}
          onAcceptBuyer={onAcceptBuyer}
          onPark={onPark}
          onClose={() => setComputerOpen(false)}
        />
      )}
      {onFoot && nearShop && !shopOpen && !computerOpen && (
        <button type="button" className="dealer-computer-prompt" onClick={() => setShopOpen(true)} data-testid="button-open-fuel-shop">
          MARKET · ALIŞVERİŞ (E)
        </button>
      )}
      {onFoot && shopOpen && (
        <section className="fuel-shop-panel" aria-label="Benzinlik marketi" data-testid="fuel-shop-panel">
          <div className="fuel-shop-head">
            <strong>MARKET · 7/24</strong>
            <span>Bakiye {money.toLocaleString('tr-TR')} ₺</span>
            <button type="button" className="fuel-shop-close" onClick={() => setShopOpen(false)} data-testid="button-close-fuel-shop">KAPAT</button>
          </div>
          <div className="fuel-shop-items">
            {FUEL_SHOP_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="fuel-shop-item"
                disabled={money < item.price}
                onClick={() => onBuyShopItem(item.id)}
                data-testid={`button-shop-${item.id}`}
              >
                <b>{item.name}</b>
                <small>{item.detail}</small>
                <em>{item.price.toLocaleString('tr-TR')} ₺</em>
              </button>
            ))}
          </div>
        </section>
      )}
      {!onFoot && atPump && (
        <section className="service-panel fuel-panel" aria-label="Yakıt pompası" data-testid="fuel-panel">
          <div className="service-panel-head">
            <span>AKARYAKIT · {FUEL_PRICE_PER_PERCENT * 2} ₺/L</span>
            <strong>Depo %{Math.round(fuelSession?.tank ?? vehicle.fuel)}</strong>
          </div>
          <div className="fuel-gauge"><i style={{ width: `${Math.min(100, fuelSession?.tank ?? vehicle.fuel)}%` }} /></div>
          <div className="fuel-readout">
            <span><b>{litresFromPercent(fuelSession?.percent ?? 0).toFixed(2)}</b> L</span>
            <span><b>{Math.round(fuelSession?.cost ?? 0).toLocaleString('tr-TR')}</b> ₺</span>
          </div>
          {fuelStage === 'coming' || fuelStage === 'filling' ? (
            <div className="fuel-staff-row">
              <small data-testid="text-fuel-stage">
                {fuelStage === 'coming' ? 'Pompacı aracına geliyor…' : 'Pompacı yakıtı dolduruyor…'}
              </small>
              <button type="button" className="fuel-stop-button" onClick={() => placeFuelOrder(null)} data-testid="button-stop-fuel">DUR</button>
            </div>
          ) : (
            <>
              <small data-testid="text-fuel-stage">
                {vehicle.fuel >= 99.9 ? 'Depo dolu. İyi yolculuklar!'
                  : money < FUEL_PRICE_PER_PERCENT ? 'Bakiye yetersiz.'
                  : fuelStage === 'done' ? 'Pompacı işini bitirdi. Ödeme alındı.'
                  : 'Pompacıya söyle, o doldursun:'}
              </small>
              <div className="fuel-order-row">
                <button
                  type="button"
                  className="fuel-hold-button"
                  disabled={vehicle.fuel >= 99.9 || money < FUEL_PRICE_PER_PERCENT}
                  onClick={() => placeFuelOrder('full')}
                  data-testid="button-fuel-full"
                >
                  DEPOYU DOLDUR
                </button>
                {FUEL_ORDER_AMOUNTS.map((amount) => (
                  <button
                    key={amount}
                    type="button"
                    className="fuel-hold-button fuel-amount-button"
                    disabled={vehicle.fuel >= 99.9 || money < FUEL_PRICE_PER_PERCENT}
                    onClick={() => placeFuelOrder(amount)}
                    data-testid={`button-fuel-${amount}`}
                  >
                    {amount.toLocaleString('tr-TR')} ₺
                  </button>
                ))}
              </div>
            </>
          )}
        </section>
      )}
      {!onFoot && (washProgress !== null || washHint) && (
        <section className="service-panel wash-panel" role="status" data-testid="wash-panel">
          {washProgress !== null ? (
            <>
              <div className="service-panel-head"><span>OTO YIKAMA · {WASH_PRICE} ₺</span><strong>%{Math.round(washProgress * 100)}</strong></div>
              <div className="fuel-gauge wash-gauge"><i style={{ width: `${washProgress * 100}%` }} /></div>
              <small>Aracı durdur, fırçalar çalışıyor. Çıkarsan ücret alınmaz.</small>
            </>
          ) : <small>{washHint}</small>}
        </section>
      )}
      {onFoot && vehicleNearby && !inspection && (
        <div className="nearby-vehicle-hint" role="status">{nearbyOwnedCar?.name} · Araca Bin (F)</div>
      )}
      {inspection && (
        <section className="world-inspection-toolbar" aria-label="Araç inceleme">
          <span>ARAÇ İNCELEME · Dış görünümde sürükleyerek döndür</span>
          <button onClick={() => inspectRef.current(nearbyMarketCar?.id ?? '', false)}>DIŞ GÖRÜNÜM</button>
          <button onClick={() => inspectRef.current(nearbyMarketCar?.id ?? '', true)}>KOKPİT</button>
          <button onClick={() => inspectRef.current('', false)} data-testid="button-close-inspection">İNCELEMEYİ BİTİR</button>
        </section>
      )}
      {onFoot && nearbyMarketCar && !inspection && (
        <section className="market-proximity-card world-trading-card" aria-label="Pazar aracı">
          <div>
            <span>İSTANBUL OTO PAZARI · {nearbyMarketCar.year}</span>
            <strong>{nearbyMarketCar.name}</strong>
            <small>{nearbyMarketCar.km.toLocaleString('tr-TR')} km · Kondisyon %{nearbyMarketCar.condition}</small>
          </div>
          <b>{new Intl.NumberFormat('tr-TR').format(nearbyMarketCar.price)} ₺</b>
          <button type="button" onClick={() => buyCallbackRef.current(nearbyMarketCar.id, undefined, nearbySalePoseRef.current)} data-testid="button-buy-market-car-world">
            SATIN AL
          </button>
          <button type="button" onClick={() => inspectRef.current(nearbyMarketCar.id, false)} data-testid="button-inspect-market-car">İÇİNİ / DIŞINI İNCELE</button>
          <label>Teklifin (₺)
            <input aria-label="Pazarlık teklifi" type="number" min="1" value={offerValue} onChange={(event) => {
              setOfferValue(event.target.value); setOfferResult(null);
            }} data-testid="input-world-offer" />
          </label>
          <button type="button" onClick={() => setOfferResult(onNegotiate(nearbyMarketCar.id, Number(offerValue)))} data-testid="button-world-negotiate">PAZARLIK YAP</button>
          {offerResult && <small role="status">{offerResult.message}</small>}
          {offerResult && offerResult.outcome !== 'rejected' && (
            <button type="button" onClick={() => buyCallbackRef.current(nearbyMarketCar.id, offerResult.price, nearbySalePoseRef.current)} data-testid="button-world-accept-deal">
              {new Intl.NumberFormat('tr-TR').format(offerResult.price)} ₺ · ANLAŞMAYI KABUL ET
            </button>
          )}
        </section>
      )}
      {onFoot && nearbyOwnedCar && !nearbyMarketCar && !inspection && (
        <section className="market-proximity-card world-trading-card" aria-label="Kendi aracını sat">
          <strong>{nearbyOwnedCar.name} · Senin aracın</strong>
          {playerListedVehicleIds.includes(nearbyOwnedCar.id) ? (
            <small>Bu araç oyuncu pazarında ilanda; kullanılamaz ve galeride satışa çıkarılamaz.</small>
          ) : listings[nearbyOwnedCar.id] ? (
            <>
              <small>İlan: {listings[nearbyOwnedCar.id].toLocaleString('tr-TR')} ₺ · Satışta %4 komisyon uygulanır.</small>
              <b>Alıcı teklifi: {(buyerOffers[nearbyOwnedCar.id] ?? 0).toLocaleString('tr-TR')} ₺</b>
              <button onClick={() => onAcceptBuyer(nearbyOwnedCar.id, buyerOffers[nearbyOwnedCar.id])} data-testid="button-accept-world-buyer">TEKLİFİ KABUL ET</button>
              <button onClick={() => onCancelListing(nearbyOwnedCar.id)}>İLANI GERİ ÇEK</button>
            </>
          ) : atMarketBay && nearbyOwnedCar.id === vehicle.id ? (
            <>
              <label>Satış fiyatı (₺)<input type="number" aria-label="Satış fiyatı" min="1" value={askingValue} onChange={(event) => setAskingValue(event.target.value)} data-testid="input-world-asking-price" /></label>
              <button onClick={() => onList(nearbyOwnedCar.id, Number(askingValue))} data-testid="button-list-world-car">BURADA SATIŞA ÇIKAR</button>
            </>
          ) : <small>Satış için aracını pazardaki boş bir park çizgisinin içine bırakıp in.</small>}
        </section>
      )}
      <div className="touch-controls" aria-label="Dokunmatik sürüş kontrolleri">
        {onFoot ? (
          <div className="walk-joystick-area">
            <div
              className="walk-joystick"
              role="application"
              aria-label="Yürüyüş yönü"
              data-testid="walk-joystick"
              onPointerDown={beginWalkStick}
              onPointerMove={(event) => {
                if (stickPointerRef.current?.id === event.pointerId) updateWalkStick(event);
              }}
              onPointerUp={endWalkStick}
              onPointerCancel={endWalkStick}
              onLostPointerCapture={endWalkStick}
            >
              <span style={{ transform: `translate(${walkStickPosition.x * 25}px,${walkStickPosition.y * 25}px)` }} />
            </div>
            <small>YÜRÜ</small>
          </div>
        ) : (
        <div className="touch-steering">
          <SteeringWheel steerRef={analogSteerRef} onEngage={() => void unlockAudio()} />
        </div>
        )}
        <button
          className="horn-control"
          aria-label="Korna çal"
          data-testid="drive-horn"
          onPointerDown={(event) => {
            event.preventDefault();
            if (!onFoot) hornRef.current();
          }}
        >
          {onFoot ? 'YAYA' : 'KORNA'}
        </button>
        {!onFoot && (
          <div className="gear-selector" role="radiogroup" aria-label="Vites" data-testid="drive-gear-selector">
            {(['D', 'N', 'R'] as const).map((gear) => (
              <button
                key={gear}
                type="button"
                role="radio"
                aria-checked={driveGear === gear}
                aria-label={gear === 'D' ? 'İleri vites' : gear === 'N' ? 'Boş vites' : 'Geri vites'}
                className={driveGear === gear ? 'is-active' : ''}
                data-testid={`drive-gear-${gear.toLowerCase()}`}
                onPointerDown={(event) => { event.preventDefault(); setDriveGear(gear); }}
              >
                {gear}
              </button>
            ))}
          </div>
        )}
        <div className="touch-pedals">
          <button
            aria-label={onFoot ? 'Geri yürü' : 'Fren'}
            data-testid="drive-brake"
            className="pedal-brake"
            onPointerDown={(event) => setControl(event, 'brake')}
            onPointerUp={releaseControl}
            onPointerCancel={releaseControl}
            onLostPointerCapture={releaseControl}
          >
            {onFoot ? 'GERİ' : 'FREN'}
          </button>
          <button
            aria-label={onFoot ? 'İleri yürü' : 'Gaz'}
            data-testid="drive-throttle"
            className="pedal-gas"
            onPointerDown={(event) => setControl(event, 'throttle')}
            onPointerUp={releaseControl}
            onPointerCancel={releaseControl}
            onLostPointerCapture={releaseControl}
          >
            {onFoot ? 'İLERİ' : 'GAZ'}
          </button>
          <button
            aria-label={onFoot ? walkRun ? 'Yavaş yürü' : 'Koş' : 'El freni'}
            data-testid="drive-handbrake"
            className="pedal-handbrake"
            onClick={() => {
              if (!onFoot) return;
              const next = !walkRun;
              setWalkRun(next);
              walkStickRef.current = { ...walkStickRef.current, run: next };
            }}
            onPointerDown={(event) => {
              if (!onFoot) setControl(event, 'handbrake');
            }}
            onPointerUp={(event) => {
              if (!onFoot) releaseControl(event);
            }}
            onPointerCancel={(event) => {
              if (!onFoot) releaseControl(event);
            }}
            onLostPointerCapture={(event) => {
              if (!onFoot) releaseControl(event);
            }}
          >
            {onFoot ? walkRun ? 'YÜRÜ' : 'KOŞ' : 'EL FRENİ'}
          </button>
        </div>
      </div>
      <div className="world-key-hint" aria-hidden="true">
        {webGlFailed
          ? 'WASD sürüş · H korna · R kurtarma'
          : 'WASD sürüş · Q/E vites · C kamera · H korna · R kurtarma'}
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
            <a className="asset-credit-file-link" href={`${import.meta.env.BASE_URL}privacy.html`} target="_blank" rel="noreferrer">Gizlilik politikası</a>
            <small className="asset-concept-note">50 model ve donanım seçeneği, 10 lisanslı temel 3D gövdeyle sunulur. Bazı seçenekler gövdeyi fiziksel trim geometrileriyle paylaşır; performans değerleri seçili galeri aracına aittir.</small>
          </section>
        </div>
      )}
    </div>
  );
}
