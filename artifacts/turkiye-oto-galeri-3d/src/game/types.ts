export type GameScreen =
  | 'menu'
  | 'drive'
  | 'market'
  | 'garage'
  | 'service'
  | 'parts'
  | 'customize'
  | 'business'
  | 'map'
  | 'stats'
  | 'settings';

export type VehicleClass =
  | 'Şehir otomobili'
  | 'Sedan'
  | 'Hatchback'
  | 'SUV'
  | 'Pickup'
  | 'Spor otomobil'
  | 'Lüks otomobil'
  | 'Klasik'
  | 'Hafif ticari'
  | 'Performans';

export type VehicleVisualProfile =
  | 'hatch-city'
  | 'hatch-sport'
  | 'hatch-touring'
  | 'sedan-stock'
  | 'sedan-luxury'
  | 'sedan-sport'
  | 'sedan-touring'
  | 'suv-stock'
  | 'suv-adventure'
  | 'suv-tour'
  | 'pickup-open'
  | 'pickup-work'
  | 'pickup-offroad'
  | 'pickup-covered'
  | 'pickup-covered-adventure'
  | 'van-cargo'
  | 'van-passenger'
  | 'van-adventure'
  | 'classic-stock'
  | 'classic-restomod'
  | 'sport-gt'
  | 'sport-track'
  | 'hypercar-road'
  | 'hypercar-track'
  | 'estate-stock' | 'estate-touring'
  | 'coupe-stock' | 'coupe-sport'
  | 'jdm-stock' | 'jdm-track'
  | 'grand-tourer-stock' | 'grand-tourer-sport'
  | 'compact-suv-stock' | 'compact-suv-adventure';

export type UpgradeKind = 'engine' | 'tires' | 'brakes' | 'suspension';
export type VehicleCosmetics = {
  wheelStyle?: 'alloy' | 'sport' | 'offroad';
  spoiler?: 'none' | 'touring' | 'track';
  bodyKit?: 'none' | 'street' | 'track';
};
export type RepairPart =
  | 'engine'
  | 'oil'
  | 'battery'
  | 'brakes'
  | 'tires'
  | 'suspension'
  | 'radiator'
  | 'transmission'
  | 'body';
export type StaffRole = 'sales' | 'mechanic' | 'manager';

export const GALLERY_EXPANSION_COST = [0, 220_000, 480_000] as const;

/** Indoor (8), forecourt (4) and open-air showroom (24); each expansion adds 4 bays in the side car park. */
export function galleryCapacity(galleryLevel: number) {
  return 36 + Math.max(0, Math.min(3, Math.floor(galleryLevel)) - 1) * 4;
}
export const STAFF_HIRE_COST: Record<StaffRole, number> = {
  sales: 18_000,
  mechanic: 25_000,
  manager: 38_000,
};

export const STAFF_ROLES: {
  id: StaffRole;
  name: string;
  detail: string;
}[] = [
  { id: 'sales', name: 'Satış danışmanı', detail: 'Müşteri ilgisini ve günlük geliri artırır.' },
  { id: 'mechanic', name: 'Usta', detail: 'Onarım işçilik bedelini düşürür.' },
  { id: 'manager', name: 'Yönetici', detail: 'Günlük müşteri gelirine katkı sağlar.' },
];

export function getDailyLedger(
  galleryLevel: number,
  employees: Record<StaffRole, number>,
) {
  const income =
    900 +
    Math.max(0, galleryLevel - 1) * 1_300 +
    employees.sales * 1_500 +
    employees.manager * 2_400;
  const rent = 1_200 + Math.max(0, galleryLevel - 1) * 450;
  const wages =
    800 +
    employees.sales * 1_000 +
    employees.mechanic * 1_200 +
    employees.manager * 1_800;
  return { income, rent, wages, net: income - rent - wages };
}

export const REPAIR_PARTS: {
  id: RepairPart;
  name: string;
  detail: string;
  price: number;
  labor: number;
}[] = [
  { id: 'engine', name: 'Motor', detail: 'Motor ve ateşleme bakımı', price: 19_000, labor: 4_200 },
  { id: 'oil', name: 'Yağ ve filtre', detail: 'Yağlama ve filtre seti', price: 2_800, labor: 900 },
  { id: 'battery', name: 'Akü', detail: 'Akü ve elektrik bağlantıları', price: 7_500, labor: 850 },
  { id: 'brakes', name: 'Fren balatası ve disk', detail: 'Frenleme ve güvenlik', price: 12_500, labor: 1_700 },
  { id: 'tires', name: 'Lastik seti', detail: 'Dört lastik ve balans', price: 18_000, labor: 1_400 },
  { id: 'suspension', name: 'Süspansiyon', detail: 'Amortisör ve yürüyen aksam', price: 21_000, labor: 2_200 },
  { id: 'radiator', name: 'Radyatör', detail: 'Soğutma ve hortum kontrolü', price: 10_500, labor: 1_300 },
  { id: 'transmission', name: 'Şanzıman ve debriyaj', detail: 'Vites geçişleri ve debriyaj', price: 16_500, labor: 2_900 },
  { id: 'body', name: 'Kaporta', detail: 'Gövde hasarı ve çizik', price: 13_000, labor: 2_500 },
];

export const UPGRADE_BASE_COST: Record<UpgradeKind, number> = {
  engine: 45_000,
  tires: 22_000,
  brakes: 28_000,
  suspension: 32_000,
};

export type Vehicle = {
  id: string;
  name: string;
  category: VehicleClass;
  visualProfile?: VehicleVisualProfile;
  price: number;
  year: number;
  km: number;
  color: string;
  condition: number;
  fuel: number;
  topSpeed: number;
  acceleration: number;
  engine: number;
  repairCost?: number;
  engineUpgrade?: number;
  tiresUpgrade?: number;
  brakesUpgrade?: number;
  suspensionUpgrade?: number;
  cosmetics?: VehicleCosmetics;
  modValue?: number;
  partHealth?: Record<RepairPart, number>;
  /** 0 = very dirty, 100 = freshly washed. Missing on older saves = clean. */
  cleanliness?: number;
};

export type SaleRecord = {
  id: string;
  vehicleName: string;
  price: number;
  commission: number;
  purchasePrice: number;
  repairCost: number;
  upgradeCost: number;
  profit: number;
  day: number;
};

export type NegotiationResult = {
  outcome: 'accepted' | 'counter' | 'rejected';
  price: number;
  message: string;
};

export type GameSave = {
  version: 1;
  catalogRevision: number;
  testFundsRevision?: number;
  money: number;
  day: number;
  activeVehicleId: string;
  ownedCars: Vehicle[];
  marketCars: Vehicle[];
  listings: Record<string, number>;
  worldParking?: Record<string, { x: number; z: number; yaw: number }>;
  history: SaleRecord[];
  totalProfit: number;
  level: number;
  partsInventory: Record<RepairPart, number>;
  galleryLevel: number;
  employees: Record<StaffRole, number>;
};

export const SAVE_KEY = 'turkiye-oto-galeri-save-v1';
export const CATALOG_REVISION = 2;

export const DEFAULT_VISUAL_PROFILE: Record<VehicleClass, VehicleVisualProfile> = {
  'Şehir otomobili': 'hatch-city',
  Sedan: 'sedan-stock',
  Hatchback: 'hatch-sport',
  SUV: 'suv-stock',
  Pickup: 'pickup-open',
  'Spor otomobil': 'sport-gt',
  'Lüks otomobil': 'sedan-luxury',
  Klasik: 'classic-stock',
  'Hafif ticari': 'van-cargo',
  Performans: 'sport-track',
};

export const VEHICLE_VISUAL_PROFILES: VehicleVisualProfile[] = [
  'hatch-city', 'hatch-sport', 'hatch-touring',
  'sedan-stock', 'sedan-luxury', 'sedan-sport', 'sedan-touring',
  'suv-stock', 'suv-adventure', 'suv-tour',
  'pickup-open', 'pickup-work', 'pickup-offroad', 'pickup-covered', 'pickup-covered-adventure',
  'van-cargo', 'van-passenger', 'van-adventure',
  'classic-stock', 'classic-restomod',
  'sport-gt', 'sport-track', 'hypercar-road', 'hypercar-track',
  'estate-stock', 'estate-touring', 'coupe-stock', 'coupe-sport',
  'jdm-stock', 'jdm-track', 'grand-tourer-stock', 'grand-tourer-sport',
  'compact-suv-stock', 'compact-suv-adventure',
];

export const STARTER_CAR: Vehicle = {
  id: 'starter-01',
  name: 'Anadolu Rota 1.4',
  category: 'Şehir otomobili',
  visualProfile: 'hatch-city',
  price: 185_000,
  year: 2016,
  km: 112_400,
  color: '#e7e7e5',
  condition: 88,
  fuel: 76,
  topSpeed: 175,
  acceleration: 10.8,
  engine: 92,
};

export const MARKET_STOCK: Vehicle[] = [
  {
    id: 'm-01',
    name: 'Marmara Lale 1.6',
    category: 'Sedan',
    visualProfile: 'sedan-stock',
    price: 318_000,
    year: 2018,
    km: 89_200,
    color: '#6f8d9b',
    condition: 83,
    fuel: 62,
    topSpeed: 195,
    acceleration: 9.4,
    engine: 88,
  },
  {
    id: 'm-02',
    name: 'Ege Rüzgâr 1.2T',
    category: 'Hatchback',
    visualProfile: 'hatch-sport',
    price: 264_000,
    year: 2020,
    km: 64_800,
    color: '#c45a3c',
    condition: 91,
    fuel: 81,
    topSpeed: 188,
    acceleration: 9.1,
    engine: 94,
  },
  {
    id: 'm-03',
    name: 'Toros Yayla 2.0',
    category: 'SUV',
    visualProfile: 'suv-stock',
    price: 465_000,
    year: 2017,
    km: 136_000,
    color: '#69705d',
    condition: 78,
    fuel: 58,
    topSpeed: 182,
    acceleration: 11.7,
    engine: 81,
  },
  {
    id: 'm-04',
    name: 'Bozkır Yük 2.2D',
    category: 'Pickup',
    visualProfile: 'pickup-open',
    price: 395_000,
    year: 2015,
    km: 168_300,
    color: '#c7b88b',
    condition: 74,
    fuel: 70,
    topSpeed: 170,
    acceleration: 12.8,
    engine: 77,
  },
  {
    id: 'm-05',
    name: 'İzmir Poyraz GT',
    category: 'Spor otomobil',
    visualProfile: 'sport-gt',
    price: 495_000,
    year: 2021,
    km: 42_600,
    color: '#e2aa31',
    condition: 96,
    fuel: 84,
    topSpeed: 238,
    acceleration: 5.9,
    engine: 98,
  },
  {
    id: 'm-06',
    name: 'Ankara Doruk 2.0',
    category: 'Lüks otomobil',
    visualProfile: 'sedan-luxury',
    price: 620_000,
    year: 2019,
    km: 71_500,
    color: '#23343a',
    condition: 86,
    fuel: 68,
    topSpeed: 225,
    acceleration: 7.2,
    engine: 91,
  },
  {
    id: 'm-07',
    name: 'Klasik Şahin 1.6',
    category: 'Klasik',
    visualProfile: 'classic-stock',
    price: 148_000,
    year: 1994,
    km: 213_000,
    color: '#668b67',
    condition: 69,
    fuel: 53,
    topSpeed: 158,
    acceleration: 14,
    engine: 73,
  },
  {
    id: 'm-08',
    name: 'Anadolu Minivan 1.5D',
    category: 'Hafif ticari',
    visualProfile: 'van-cargo',
    price: 289_000,
    year: 2018,
    km: 125_200,
    color: '#e5e0d7',
    condition: 82,
    fuel: 74,
    topSpeed: 168,
    acceleration: 13.5,
    engine: 85,
  },
  {
    id: 'm-09',
    name: 'Kapadokya RS',
    category: 'Performans',
    visualProfile: 'sport-track',
    price: 720_000,
    year: 2022,
    km: 28_400,
    color: '#604f7b',
    condition: 98,
    fuel: 90,
    topSpeed: 265,
    acceleration: 4.8,
    engine: 99,
  },
];

type MarketSpec = [
  name: string,
  category: VehicleClass,
  price: number,
  year: number,
  km: number,
  color: string,
  condition: number,
  fuel: number,
  topSpeed: number,
  acceleration: number,
  engine: number,
  visualProfile: VehicleVisualProfile,
];

const ADDITIONAL_MARKET_SPECS: MarketSpec[] = [
  ['Ege Kıyı 1.0T', 'Şehir otomobili', 286_000, 2021, 52_800, '#87a99d', 92, 77, 181, 9.7, 92, 'hatch-touring'],
  ['Marmara Pera 1.5', 'Hatchback', 344_000, 2020, 68_100, '#b25c48', 88, 69, 194, 8.8, 91, 'hatch-sport'],
  ['Trakya Harman 1.4', 'Hatchback', 252_000, 2018, 93_700, '#d8c8a8', 81, 58, 174, 11.2, 82, 'hatch-city'],
  ['Bursa Sedef 1.6', 'Sedan', 382_000, 2020, 61_500, '#697c85', 90, 72, 202, 8.9, 93, 'sedan-touring'],
  ['Ankara Meridyen 2.0', 'Lüks otomobil', 735_000, 2021, 58_900, '#29383a', 89, 66, 232, 7.1, 95, 'sedan-luxury'],
  ['İstanbul Kıyı Sport', 'Sedan', 528_000, 2022, 34_200, '#8b3b35', 95, 79, 218, 7.6, 97, 'sedan-sport'],
  ['Konya Ufuk 1.6', 'Sedan', 306_000, 2017, 126_400, '#c5c9c3', 77, 55, 188, 10.3, 80, 'sedan-stock'],
  ['Eskişehir Porsuk 1.8', 'Lüks otomobil', 612_000, 2019, 83_600, '#65716e', 84, 63, 219, 7.9, 89, 'sedan-touring'],
  ['Toros Yayla X 2.2', 'SUV', 574_000, 2020, 78_300, '#64725c', 87, 71, 194, 9.6, 91, 'suv-adventure'],
  ['Bolu Orman 1.6T', 'SUV', 498_000, 2019, 96_700, '#7d8b83', 82, 68, 187, 10.1, 86, 'suv-tour'],
  ['Erciyes Zirve 2.4', 'SUV', 862_000, 2022, 41_900, '#d9d6ca', 94, 81, 212, 8.1, 97, 'suv-adventure'],
  ['Fırat Kanyon 2.0', 'SUV', 439_000, 2016, 149_200, '#657078', 73, 53, 179, 11.8, 78, 'suv-stock'],
  ['Van Gölü Gezgini 2.2D', 'Pickup', 548_000, 2019, 108_700, '#87907d', 85, 72, 183, 11.6, 89, 'pickup-offroad'],
  ['Adana Çiftlik 2.0D', 'Pickup', 426_000, 2017, 153_300, '#b89c70', 76, 64, 172, 13.1, 80, 'pickup-work'],
  ['Mersin Kıyı 2.3D', 'Pickup', 689_000, 2021, 72_600, '#536d71', 91, 78, 191, 10.2, 94, 'pickup-covered'],
  ['Sakarya Yük 2.0D', 'Pickup', 372_000, 2015, 184_500, '#a2a29b', 68, 49, 166, 14.2, 72, 'pickup-open'],
  ['Anadolu Yolcu 2.0D', 'Hafif ticari', 476_000, 2020, 94_800, '#d4d6d0', 86, 73, 176, 12.1, 88, 'van-passenger'],
  ['İstanbul Servis 1.9D', 'Hafif ticari', 351_000, 2018, 147_600, '#d8cfbb', 78, 59, 163, 13.8, 79, 'van-cargo'],
  ['Kaçkar Rota 2.2D', 'Hafif ticari', 624_000, 2022, 54_300, '#687a6d', 93, 82, 181, 10.9, 96, 'van-adventure'],
  ['Marmara Tur 2.0D', 'Hafif ticari', 538_000, 2021, 81_200, '#4d6471', 89, 77, 178, 11.5, 91, 'van-passenger'],
  ['Klasik Bozkurt 1.6', 'Klasik', 198_000, 1996, 208_400, '#7d8a70', 66, 47, 159, 13.9, 69, 'classic-stock'],
  ['Ankara Garaj 2.0', 'Klasik', 386_000, 1992, 174_800, '#7a3934', 71, 51, 187, 10.8, 84, 'classic-restomod'],
  ['İzmir Poyraz GTS', 'Spor otomobil', 742_000, 2022, 26_700, '#d8d9d4', 97, 86, 246, 5.7, 99, 'sport-track'],
  ['Beyoğlu Gece GT', 'Performans', 684_000, 2021, 39_500, '#344b5d', 93, 76, 258, 5.2, 97, 'sport-gt'],
  ['Kapadokya RS Track', 'Performans', 968_000, 2023, 18_600, '#d3d4cc', 98, 91, 276, 4.4, 99, 'sport-track'],
  ['Marmara Hyper R', 'Performans', 1_480_000, 2023, 12_900, '#eef0ec', 99, 92, 318, 3.4, 98, 'hypercar-road'],
  ['İstanbul Pist 037', 'Spor otomobil', 1_790_000, 2024, 6_400, '#f3f4f0', 99, 96, 336, 3.1, 98, 'hypercar-track'],
  ['Ege Rüzgâr S 1.4', 'Hatchback', 402_000, 2022, 31_800, '#50766d', 94, 83, 201, 8.4, 96, 'hatch-sport'],
  ['Trakya Harman Tour', 'Şehir otomobili', 314_000, 2020, 74_100, '#b8a477', 85, 66, 179, 10.4, 87, 'hatch-touring'],
  ['Bursa Sedef Executive', 'Lüks otomobil', 826_000, 2022, 37_600, '#879394', 93, 75, 239, 6.8, 98, 'sedan-luxury'],
  ['Ankara Pera Sport', 'Sedan', 588_000, 2021, 49_300, '#4f5358', 91, 72, 224, 7.3, 95, 'sedan-sport'],
  ['Bolu Orman Trail', 'SUV', 636_000, 2021, 62_500, '#536756', 90, 77, 198, 8.8, 94, 'suv-adventure'],
  ['Erciyes Zirve Touring', 'SUV', 718_000, 2022, 46_200, '#a7b0ae', 92, 79, 207, 8.6, 96, 'suv-tour'],
  ['Fırat Kanyon Urban', 'SUV', 462_000, 2018, 111_900, '#aa6a4c', 80, 61, 184, 10.9, 83, 'suv-stock'],
  ['Mersin Kıyı Workline', 'Pickup', 512_000, 2020, 121_400, '#e0d9c7', 84, 70, 178, 12.3, 87, 'pickup-work'],
  ['Van Gölü Kapalı Kasa', 'Pickup', 758_000, 2022, 59_800, '#67756b', 93, 81, 194, 9.8, 96, 'pickup-covered-adventure'],
  ['Kaçkar Yolcu 2.2D', 'Hafif ticari', 689_000, 2023, 29_700, '#e6e6df', 97, 88, 186, 10.2, 99, 'van-passenger'],
  ['İstanbul Servis Long', 'Hafif ticari', 422_000, 2019, 132_800, '#7b8584', 81, 64, 168, 13.2, 84, 'van-cargo'],
  ['Ankara Garaj Restomod', 'Klasik', 524_000, 1995, 139_700, '#d3d0c2', 80, 58, 204, 8.7, 91, 'classic-restomod'],
  ['Klasik Bozkurt Heritage', 'Klasik', 248_000, 1998, 192_300, '#5d6d54', 70, 50, 164, 13.1, 75, 'classic-stock'],
  ['Marmara Uzunyol 1.8', 'Sedan', 546_000, 2021, 62_400, '#627f86', 91, 76, 208, 8.7, 94, 'estate-stock'],
  ['Marmara Uzunyol Touring', 'Lüks otomobil', 718_000, 2023, 28_700, '#b1b7b4', 96, 84, 224, 7.8, 98, 'estate-touring'],
  ['İstanbul Moda Coupe', 'Spor otomobil', 864_000, 2021, 42_600, '#c0b5a4', 92, 71, 248, 6.2, 95, 'coupe-stock'],
  ['İstanbul Moda S', 'Performans', 1_064_000, 2023, 19_800, '#9d3036', 98, 82, 264, 5.4, 99, 'coupe-sport'],
  ['Anka Sakura 2.0T', 'Spor otomobil', 652_000, 1997, 146_300, '#d4d7cf', 83, 64, 238, 6.4, 89, 'jdm-stock'],
  ['Anka Sakura Pist', 'Performans', 928_000, 1999, 108_200, '#466e9e', 89, 73, 269, 5.1, 96, 'jdm-track'],
  ['Boğaziçi Grand Tourer', 'Lüks otomobil', 1_428_000, 2022, 31_500, '#364d43', 95, 78, 289, 4.7, 98, 'grand-tourer-stock'],
  ['Boğaziçi Grand Tourer S', 'Performans', 1_785_000, 2024, 12_600, '#b4b5af', 99, 89, 308, 4.1, 100, 'grand-tourer-sport'],
  ['Kazdağı Kompakt 1.5T', 'SUV', 584_000, 2021, 51_700, '#aa805b', 92, 77, 196, 9.1, 95, 'compact-suv-stock'],
  ['Kazdağı Kompakt Trail', 'SUV', 748_000, 2023, 24_900, '#62745d', 97, 86, 204, 8.4, 99, 'compact-suv-adventure'],
];

MARKET_STOCK.push(
  ...ADDITIONAL_MARKET_SPECS.map(([
    name, category, price, year, km, color, condition, fuel, topSpeed, acceleration, engine, visualProfile,
  ], index) => ({
    id: `m-${String(index + 10).padStart(2, '0')}`,
    name,
    category,
    visualProfile,
    price,
    year,
    km,
    color,
    condition,
    fuel,
    topSpeed,
    acceleration,
    engine,
  })),
);

export const TEST_FUNDS_REVISION = 2;
export const TEST_FUNDS_AMOUNT = 50_000_000;

/** Apply the requested test balance once; later purchases must stay spent. */
export function applyTestFunds(save: GameSave): GameSave {
  return save.testFundsRevision === TEST_FUNDS_REVISION
    ? save
    : { ...save, money: TEST_FUNDS_AMOUNT, testFundsRevision: TEST_FUNDS_REVISION };
}

export function makeNewGame(): GameSave {
  return {
    version: 1,
    catalogRevision: CATALOG_REVISION,
    testFundsRevision: TEST_FUNDS_REVISION,
    money: TEST_FUNDS_AMOUNT,
    day: 1,
    activeVehicleId: STARTER_CAR.id,
    ownedCars: [normalizeVehicle({ ...STARTER_CAR, repairCost: 0 })],
    marketCars: MARKET_STOCK.map((car) => normalizeVehicle({ ...car, repairCost: 0 })),
    listings: {},
    history: [],
    totalProfit: 0,
    level: 1,
    partsInventory: Object.fromEntries(
      REPAIR_PARTS.map(({ id }) => [id, 0]),
    ) as Record<RepairPart, number>,
    galleryLevel: 1,
    employees: { sales: 1, mechanic: 0, manager: 0 },
  };
}

function isVehicle(value: unknown): value is Vehicle {
  if (!value || typeof value !== 'object') return false;
  const car = value as Partial<Vehicle>;
  const categories: string[] = [
    'Şehir otomobili',
    'Sedan',
    'Hatchback',
    'SUV',
    'Pickup',
    'Spor otomobil',
    'Lüks otomobil',
    'Klasik',
    'Hafif ticari',
    'Performans',
  ];
  return (
    typeof car.id === 'string' &&
    typeof car.name === 'string' &&
    typeof car.category === 'string' &&
    categories.includes(car.category) &&
    (car.visualProfile === undefined || VEHICLE_VISUAL_PROFILES.includes(car.visualProfile)) &&
    typeof car.price === 'number' &&
    Number.isFinite(car.price) &&
    car.price > 0 &&
    typeof car.year === 'number' &&
    Number.isFinite(car.year) &&
    car.year >= 1900 &&
    typeof car.km === 'number' &&
    Number.isFinite(car.km) &&
    car.km >= 0 &&
    typeof car.color === 'string' &&
    /^#[\da-f]{6}$/i.test(car.color) &&
    typeof car.condition === 'number' &&
    Number.isFinite(car.condition) &&
    car.condition >= 0 &&
    car.condition <= 100 &&
    typeof car.fuel === 'number' &&
    Number.isFinite(car.fuel) &&
    car.fuel >= 0 &&
    car.fuel <= 100 &&
    typeof car.topSpeed === 'number' &&
    Number.isFinite(car.topSpeed) &&
    car.topSpeed > 0 &&
    typeof car.acceleration === 'number' &&
    Number.isFinite(car.acceleration) &&
    car.acceleration > 0 &&
    typeof car.engine === 'number' &&
    Number.isFinite(car.engine) &&
    car.engine >= 0 &&
    car.engine <= 100
  );
}

function boundedUpgradeLevel(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(3, Math.floor(value)))
    : 0;
}

export function normalizeVehicle(car: Vehicle): Vehicle {
  const previousHealth = car.partHealth;
  const baseBody = Math.max(0, Math.min(100, car.condition));
  const baseEngine = Math.max(0, Math.min(100, car.engine));
  const defaultPartHealth: Record<RepairPart, number> = {
    engine: baseEngine,
    oil: Math.max(0, baseEngine - 7),
    battery: Math.max(0, baseBody - 4),
    brakes: Math.max(0, baseBody - 9),
    tires: Math.max(0, baseBody - 12),
    suspension: Math.max(0, baseBody - 6),
    radiator: Math.max(0, baseEngine - 10),
    transmission: Math.max(0, baseEngine - 5),
    body: baseBody,
  };
  const partHealth = Object.fromEntries(
    REPAIR_PARTS.map(({ id }) => {
      const value = previousHealth?.[id];
      return [
        id,
        typeof value === 'number' && Number.isFinite(value)
          ? Math.max(0, Math.min(100, value))
          : defaultPartHealth[id],
      ];
    }),
  ) as Record<RepairPart, number>;
  return {
    ...car,
    visualProfile:
      car.visualProfile && VEHICLE_VISUAL_PROFILES.includes(car.visualProfile)
        ? car.visualProfile
        : DEFAULT_VISUAL_PROFILE[car.category],
    partHealth,
    cleanliness:
      typeof car.cleanliness === 'number' && Number.isFinite(car.cleanliness)
        ? Math.max(0, Math.min(100, car.cleanliness))
        : 100,
    repairCost:
      typeof car.repairCost === 'number' && Number.isFinite(car.repairCost)
        ? Math.max(0, car.repairCost)
        : 0,
    engineUpgrade: boundedUpgradeLevel(car.engineUpgrade),
    tiresUpgrade: boundedUpgradeLevel(car.tiresUpgrade),
    brakesUpgrade: boundedUpgradeLevel(car.brakesUpgrade),
    suspensionUpgrade: boundedUpgradeLevel(car.suspensionUpgrade),
    modValue:
      typeof car.modValue === 'number' && Number.isFinite(car.modValue)
        ? Math.max(0, car.modValue)
        : 0,
    cosmetics: {
      wheelStyle: car.cosmetics?.wheelStyle === 'sport' || car.cosmetics?.wheelStyle === 'offroad'
        ? car.cosmetics.wheelStyle
        : 'alloy',
      spoiler: car.cosmetics?.spoiler === 'touring' || car.cosmetics?.spoiler === 'track'
        ? car.cosmetics.spoiler
        : 'none',
      bodyKit: car.cosmetics?.bodyKit === 'street' || car.cosmetics?.bodyKit === 'track'
        ? car.cosmetics.bodyKit
        : 'none',
    },
  };
}

function validateWorldParking(value: unknown, ownedIds: ReadonlySet<string>): NonNullable<GameSave['worldParking']> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([id, pose]) => {
    const p = pose as { x?: number; z?: number; yaw?: number } | null;
    return ownedIds.has(id) && p && [p.x, p.z, p.yaw].every((n) => typeof n === 'number' && Number.isFinite(n)) &&
      Math.abs(p.x!) <= 510 && Math.abs(p.z!) <= 510;
  }));
}

export function validateSave(value: unknown): GameSave | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<GameSave>;
  if (
    candidate.version !== 1 ||
    typeof candidate.money !== 'number' ||
    candidate.money < 0 ||
    !Number.isFinite(candidate.money) ||
    typeof candidate.day !== 'number' ||
    candidate.day < 1 ||
    !Array.isArray(candidate.ownedCars) ||
    !candidate.ownedCars.every(isVehicle) ||
    !Array.isArray(candidate.marketCars) ||
    !candidate.marketCars.every(isVehicle) ||
    !candidate.listings ||
    typeof candidate.listings !== 'object' ||
    Array.isArray(candidate.listings) ||
    !Array.isArray(candidate.history)
  ) {
    return null;
  }
  const ids = new Set(candidate.ownedCars.map((car) => car.id));
  if (candidate.ownedCars.length !== ids.size) return null;
  const marketIds = new Set(candidate.marketCars.map((car) => car.id));
  if (
    candidate.marketCars.length !== marketIds.size ||
    candidate.ownedCars.some((car) => marketIds.has(car.id))
  ) {
    return null;
  }
  const listings = Object.fromEntries(
    Object.entries(candidate.listings).filter(
      ([id, price]) =>
        ids.has(id) &&
        typeof price === 'number' &&
        Number.isFinite(price) &&
        price > 0,
    ),
  );
  const catalogRevision =
    typeof candidate.catalogRevision === 'number' && Number.isFinite(candidate.catalogRevision)
      ? Math.max(0, Math.floor(candidate.catalogRevision))
      : 0;
  const ownedCars = candidate.ownedCars.map(normalizeVehicle);
  const marketCars = candidate.marketCars.map(normalizeVehicle);
  const knownIds = new Set([
    ...ownedCars.map((car) => car.id),
    ...marketCars.map((car) => car.id),
  ]);
  if (catalogRevision < CATALOG_REVISION) {
    for (const car of MARKET_STOCK) {
      const stockNumber = Number(car.id.slice(2));
      // Each catalogue revision grants only identities introduced after the
      // stored revision. Never resurrect stock that was already bought/sold.
      const introducedIn = stockNumber >= 50 ? 2 : stockNumber >= 10 ? 1 : 0;
      if (introducedIn <= catalogRevision || knownIds.has(car.id)) continue;
      marketCars.push(normalizeVehicle({ ...car, repairCost: 0 }));
      knownIds.add(car.id);
    }
  }
  return {
    version: 1,
    catalogRevision: CATALOG_REVISION,
    testFundsRevision: candidate.testFundsRevision === TEST_FUNDS_REVISION
      ? TEST_FUNDS_REVISION
      : undefined,
    money: candidate.money,
    day: Math.floor(candidate.day),
    activeVehicleId: ids.has(candidate.activeVehicleId ?? '')
      ? candidate.activeVehicleId!
      : candidate.ownedCars[0]?.id ?? '',
    ownedCars,
    marketCars,
    listings,
    worldParking: validateWorldParking(candidate.worldParking, ids),
    history: candidate.history.flatMap((item) =>
      item &&
      typeof item === 'object' &&
      typeof item.id === 'string' &&
      typeof item.vehicleName === 'string' &&
      typeof item.price === 'number' &&
      typeof item.profit === 'number' &&
      typeof item.day === 'number'
        ? [
            {
              id: item.id,
              vehicleName: item.vehicleName,
              price: item.price,
              commission:
                typeof item.commission === 'number' &&
                Number.isFinite(item.commission)
                  ? Math.max(0, item.commission)
                  : 0,
              purchasePrice:
                typeof item.purchasePrice === 'number'
                  ? item.purchasePrice
                  : Math.max(0, item.price - item.profit),
              repairCost:
                typeof item.repairCost === 'number' ? item.repairCost : 0,
              upgradeCost:
                typeof item.upgradeCost === 'number' &&
                Number.isFinite(item.upgradeCost)
                  ? Math.max(0, item.upgradeCost)
                  : 0,
              profit: item.profit,
              day: item.day,
            },
          ]
        : [],
    ),
    totalProfit:
      typeof candidate.totalProfit === 'number' &&
      Number.isFinite(candidate.totalProfit)
        ? candidate.totalProfit
        : 0,
    level:
      typeof candidate.level === 'number'
        ? Math.max(1, Math.floor(candidate.level))
        : 1,
    partsInventory: Object.fromEntries(
      REPAIR_PARTS.map(({ id }) => {
        const stock = candidate.partsInventory?.[id];
        return [
          id,
          typeof stock === 'number' && Number.isFinite(stock)
            ? Math.max(0, Math.min(999, Math.floor(stock)))
            : 0,
        ];
      }),
    ) as Record<RepairPart, number>,
    galleryLevel:
      typeof candidate.galleryLevel === 'number' && Number.isFinite(candidate.galleryLevel)
        ? Math.max(1, Math.min(3, Math.floor(candidate.galleryLevel)))
        : 1,
    employees: {
      sales: Math.max(0, Math.min(5, Math.floor(candidate.employees?.sales ?? 1))),
      mechanic: Math.max(0, Math.min(5, Math.floor(candidate.employees?.mechanic ?? 0))),
      manager: Math.max(0, Math.min(3, Math.floor(candidate.employees?.manager ?? 0))),
    },
  };
}

export function getVehicleValue(
  vehicle: Pick<Vehicle, 'price' | 'condition' | 'engine' | 'km'> &
    Pick<Partial<Vehicle>, 'modValue' | 'partHealth'>,
): number {
  const conditionFactor = 0.55 + vehicle.condition / 200;
  const engineFactor = 0.75 + vehicle.engine / 400;
  const kilometerFactor = Math.max(0.62, 1 - vehicle.km / 1_000_000);
  const modValue =
    typeof vehicle.modValue === 'number' ? Math.max(0, vehicle.modValue) : 0;
  const partValues = vehicle.partHealth ? Object.values(vehicle.partHealth) : [];
  const partAverage =
    partValues.length > 0
      ? partValues.reduce((sum, health) => sum + health, 0) / partValues.length
      : 100;
  return Math.round(
    vehicle.price *
        conditionFactor *
        engineFactor *
        kilometerFactor *
        (0.85 + partAverage / 666.67) +
      modValue * 0.65,
  );
}

export function formatLira(amount: number): string {
  return `${new Intl.NumberFormat('tr-TR', {
    maximumFractionDigits: 0,
  }).format(Math.max(0, Math.round(amount)))} ₺`;
}
