import * as THREE from 'three';
import type { VehicleVisualProfile } from './types';

export type FleetAssetId = 'sedan' | 'hatch' | 'suv' | 'pickup' | 'van' | 'classic' | 'sport' | 'hypercar' | 'passenger-van' | 'pickup-covered' | 'estate' | 'coupe' | 'jdm' | 'grand-tourer' | 'compact-suv';
type TrimKit = 'stock' | 'street' | 'touring' | 'offroad' | 'work' | 'covered' | 'chrome' | 'restomod' | 'track' | 'passenger';

type FleetProfile = {
  assetId: FleetAssetId;
  trimLabel: string;
  kit: TrimKit;
  wheelScale: number;
};

const profiles: Record<VehicleVisualProfile, FleetProfile> = {
  'estate-stock': { assetId: 'estate', trimLabel: 'Station wagon · beş kapılı', kit: 'stock', wheelScale: 1 },
  'estate-touring': { assetId: 'estate', trimLabel: 'Station Touring · tavan taşıyıcı', kit: 'touring', wheelScale: 1.01 },
  'coupe-stock': { assetId: 'coupe', trimLabel: 'Coupe · iki kapılı', kit: 'stock', wheelScale: 1 },
  'coupe-sport': { assetId: 'coupe', trimLabel: 'Coupe S · spor etek', kit: 'street', wheelScale: 1.025 },
  'jdm-stock': { assetId: 'jdm', trimLabel: '90’lar spor coupe · orijinal', kit: 'stock', wheelScale: 1 },
  'jdm-track': { assetId: 'jdm', trimLabel: '90’lar spor coupe · pist', kit: 'track', wheelScale: 1.025 },
  'grand-tourer-stock': { assetId: 'grand-tourer', trimLabel: 'Grand Tourer · uzun kaput', kit: 'stock', wheelScale: 1 },
  'grand-tourer-sport': { assetId: 'grand-tourer', trimLabel: 'Grand Tourer S · spor etek', kit: 'street', wheelScale: 1.02 },
  'compact-suv-stock': { assetId: 'compact-suv', trimLabel: 'Kompakt SUV · şehir', kit: 'stock', wheelScale: 1 },
  'compact-suv-adventure': { assetId: 'compact-suv', trimLabel: 'Kompakt SUV · arazi paketi', kit: 'offroad', wheelScale: 1.035 },
  'hatch-city': { assetId: 'hatch', trimLabel: 'Şehir paketi', kit: 'stock', wheelScale: 1 },
  'hatch-sport': { assetId: 'hatch', trimLabel: 'S Sport · etek ve ön lip', kit: 'street', wheelScale: 1.025 },
  'hatch-touring': { assetId: 'hatch', trimLabel: 'Touring · tavan taşıyıcı', kit: 'touring', wheelScale: 1.015 },
  'sedan-stock': { assetId: 'sedan', trimLabel: 'Denge paketi', kit: 'stock', wheelScale: 1 },
  'sedan-luxury': { assetId: 'sedan', trimLabel: 'Executive · krom detay', kit: 'chrome', wheelScale: 1 },
  'sedan-sport': { assetId: 'sedan', trimLabel: 'S Sport · etek ve ön lip', kit: 'street', wheelScale: 1.025 },
  'sedan-touring': { assetId: 'sedan', trimLabel: 'Touring · tavan taşıyıcı', kit: 'touring', wheelScale: 1.01 },
  'suv-stock': { assetId: 'suv', trimLabel: 'Şehir paketi', kit: 'stock', wheelScale: 1 },
  'suv-adventure': { assetId: 'suv', trimLabel: 'Adventure · koruma ve yükseltilmiş lastik', kit: 'offroad', wheelScale: 1.045 },
  'suv-tour': { assetId: 'suv', trimLabel: 'Touring · tavan taşıyıcı ve krom', kit: 'touring', wheelScale: 1.015 },
  'pickup-open': { assetId: 'pickup', trimLabel: 'Açık kasa · fabrika çıkışı', kit: 'stock', wheelScale: 1 },
  'pickup-work': { assetId: 'pickup', trimLabel: 'Workline · yan basamak ve kasa rayı', kit: 'work', wheelScale: 1.02 },
  'pickup-offroad': { assetId: 'pickup', trimLabel: 'Off-road · koruma ve arazi lastiği', kit: 'offroad', wheelScale: 1.055 },
  'pickup-covered': { assetId: 'pickup-covered', trimLabel: 'Tonneau · kapalı kasa', kit: 'covered', wheelScale: 1.015 },
  'pickup-covered-adventure': { assetId: 'pickup-covered', trimLabel: 'Tonneau Adventure · arazi koruması', kit: 'offroad', wheelScale: 1.045 },
  'van-cargo': { assetId: 'van', trimLabel: 'Cargo · kapalı yük bölümü', kit: 'stock', wheelScale: 1 },
  'van-passenger': { assetId: 'passenger-van', trimLabel: 'Yolcu · yan camlı gövde', kit: 'passenger', wheelScale: 1 },
  'van-adventure': { assetId: 'passenger-van', trimLabel: 'Touring · tavan taşıyıcı', kit: 'touring', wheelScale: 1.025 },
  'classic-stock': { assetId: 'classic', trimLabel: 'Orijinal klasik', kit: 'stock', wheelScale: 1 },
  'classic-restomod': { assetId: 'classic', trimLabel: 'Restomod · krom ve alçak lip', kit: 'restomod', wheelScale: 1.035 },
  // Both saved IDs stay distinct; the source-approved CC0 shell is shared.
  'sport-gt': { assetId: 'sport', trimLabel: 'Grand Tour · özgün spor gövde', kit: 'stock', wheelScale: 1.01 },
  'sport-track': { assetId: 'sport', trimLabel: 'Track · splitter ve arka kanat', kit: 'track', wheelScale: 1.035 },
  'hypercar-road': { assetId: 'hypercar', trimLabel: 'Road · parlak gövde', kit: 'street', wheelScale: 1 },
  'hypercar-track': { assetId: 'hypercar', trimLabel: 'Circuit · splitter ve kanat', kit: 'track', wheelScale: 1.025 },
};
const trimGeometryCache = new Map<string, THREE.BoxGeometry>();

export function getFleetProfile(profile: VehicleVisualProfile): FleetProfile {
  return profiles[profile];
}

const defaultProfileByAsset: Record<FleetAssetId, VehicleVisualProfile> = {
  estate: 'estate-stock',
  coupe: 'coupe-stock',
  jdm: 'jdm-stock',
  'grand-tourer': 'grand-tourer-stock',
  'compact-suv': 'compact-suv-stock',
  sedan: 'sedan-stock',
  hatch: 'hatch-city',
  suv: 'suv-stock',
  pickup: 'pickup-open',
  van: 'van-cargo',
  classic: 'classic-stock',
  sport: 'sport-gt',
  hypercar: 'hypercar-road',
  'passenger-van': 'van-passenger',
  'pickup-covered': 'pickup-covered',
};

export function getDefaultFleetProfile(assetId: FleetAssetId) {
  return defaultProfileByAsset[assetId];
}

export function getFleetProfileLabel(profile: VehicleVisualProfile) {
  const entry = profiles[profile];
  return getFleetAssetLabelText(entry.assetId) + ` · ${entry.trimLabel}`;
}

const ASSET_LABELS: Record<FleetAssetId, string> = {
  estate: 'Uzun gövdeli station wagon · vinish.dev',
  coupe: 'Arkadan motorlu spor coupe · vinish.dev',
  jdm: 'Drift spor coupe · vinish.dev',
  'grand-tourer': 'Önden motorlu Grand Tourer · vinish.dev',
  'compact-suv': 'Elektrikli crossover · vinish.dev',
  sedan: 'Lüks yönetici sedanı · vinish.dev',
  hatch: 'Sıcak hatchback · vinish.dev',
  suv: 'Lüks SUV · vinish.dev',
  pickup: 'Arazi pickup · vinish.dev',
  van: 'Panelvan · vinish.dev',
  classic: 'Klasik muscle sedan · vinish.dev',
  sport: 'Ferrari 458 Italia · vicent091036 · CC BY 4.0',
  hypercar: 'Orta motorlu süper otomobil · vinish.dev',
  'passenger-van': 'Yolcu vanı · vinish.dev',
  'pickup-covered': 'Overland pickup · vinish.dev',
};

export function getFleetAssetLabelText(id: FleetAssetId) {
  return ASSET_LABELS[id];
}

function addBox(
  parent: THREE.Group,
  geometry: THREE.BoxGeometry,
  material: THREE.Material,
  position: THREE.Vector3,
  ownedMaterials: Set<THREE.Material>,
) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.fleetSharedGeometry = true;
  ownedMaterials.add(material);
  parent.add(mesh);
  return mesh;
}

export function addFleetTrimKit(
  body: THREE.Group,
  profile: VehicleVisualProfile,
  size: THREE.Vector3,
  ownedMaterials: Set<THREE.Material>,
) {
  const kit = profiles[profile].kit;
  const authoredSport = profiles[profile].assetId === 'sport';
  const width = size.x * (authoredSport ? .84 : 1);
  const length = size.z;
  const height = size.y;
  const dark = new THREE.MeshStandardMaterial({ color: '#202729', roughness: 0.48, metalness: 0.28 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#aeb7b4', roughness: 0.24, metalness: 0.82 });
  let features = 0;
  const box = (
    material: THREE.Material,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
  ) => {
    const geometryKey = `${profile}|${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}`;
    let geometry = trimGeometryCache.get(geometryKey);
    if (!geometry) {
      geometry = new THREE.BoxGeometry(w, h, d);
      trimGeometryCache.set(geometryKey, geometry);
    }
    addBox(body, geometry, material, new THREE.Vector3(x, y, z), ownedMaterials);
    features++;
  };
  const sportSkirts = () => {
    box(dark, width * 0.86, 0.045, authoredSport ? .14 : .24, 0, authoredSport ? .31 : .235, -length * (authoredSport ? .47 : .49));
    box(dark, 0.085, 0.075, length * 0.38, -width * 0.475, 0.32, 0);
    box(dark, 0.085, 0.075, length * 0.38, width * 0.475, 0.32, 0);
  };
  const roofRack = () => {
    const railY = height + 0.045;
    box(chrome, 0.035, 0.055, length * 0.48, -width * 0.32, railY, 0);
    box(chrome, 0.035, 0.055, length * 0.48, width * 0.32, railY, 0);
    for (const z of [-length * 0.28, 0, length * 0.28]) {
      box(dark, width * 0.67, 0.035, 0.06, 0, railY + 0.035, z);
    }
  };
  const offroad = () => {
    box(dark, width * 0.78, 0.13, 0.16, 0, 0.35, -length * 0.49);
    box(dark, 0.13, 0.12, length * 0.46, -width * 0.51, 0.43, 0);
    box(dark, 0.13, 0.12, length * 0.46, width * 0.51, 0.43, 0);
    roofRack();
  };
  switch (kit) {
    case 'street':
      sportSkirts();
      box(dark, width * 0.7, 0.035, 0.09, 0, 0.29, length * 0.49);
      break;
    case 'touring':
      roofRack();
      box(chrome, 0.025, 0.025, length * 0.38, -width * 0.485, 0.43, 0);
      box(chrome, 0.025, 0.025, length * 0.38, width * 0.485, 0.43, 0);
      break;
    case 'offroad':
      offroad();
      break;
    case 'work':
      box(dark, 0.12, 0.11, length * 0.42, -width * 0.51, 0.37, 0);
      box(dark, 0.12, 0.11, length * 0.42, width * 0.51, 0.37, 0);
      box(chrome, width * 0.55, 0.045, 0.05, 0, height * 0.53, length * 0.13);
      break;
    case 'covered':
      box(dark, 0.12, 0.075, length * 0.34, -width * 0.5, 0.34, 0);
      box(dark, 0.12, 0.075, length * 0.34, width * 0.5, 0.34, 0);
      break;
    case 'passenger':
      break;
    case 'chrome':
      box(chrome, width * 0.54, 0.035, 0.035, 0, 0.48, -length * 0.49);
      box(chrome, 0.022, 0.022, length * 0.44, -width * 0.49, 0.43, 0);
      box(chrome, 0.022, 0.022, length * 0.44, width * 0.49, 0.43, 0);
      break;
    case 'restomod':
      sportSkirts();
      box(chrome, width * 0.54, 0.035, 0.035, 0, 0.48, -length * 0.49);
      box(dark, width * 0.58, 0.045, 0.11, 0, 0.29, length * 0.49);
      break;
    case 'track': {
      sportSkirts();
      box(dark, width * 0.88, 0.055, authoredSport ? .16 : .34, 0, authoredSport ? .31 : .22, -length * (authoredSport ? .48 : .51));
      box(dark, 0.07, 0.22, 0.08, -width * 0.28, height * 0.68, length * 0.49);
      box(dark, 0.07, 0.22, 0.08, width * 0.28, height * 0.68, length * 0.49);
      box(dark, width * 0.68, 0.065, 0.19, 0, height * 0.82, length * 0.49);
      break;
    }
    default:
      break;
  }
  if (features === 0) {
    dark.dispose();
    chrome.dispose();
  } else {
    if (!Array.from(ownedMaterials).includes(dark)) dark.dispose();
    if (!Array.from(ownedMaterials).includes(chrome)) chrome.dispose();
  }
  return features;
}
