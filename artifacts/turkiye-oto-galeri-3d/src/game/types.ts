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

export type UpgradeKind = 'engine' | 'tires' | 'brakes' | 'suspension';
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
  modValue?: number;
  partHealth?: Record<RepairPart, number>;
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
  money: number;
  day: number;
  activeVehicleId: string;
  ownedCars: Vehicle[];
  marketCars: Vehicle[];
  listings: Record<string, number>;
  history: SaleRecord[];
  totalProfit: number;
  level: number;
  partsInventory: Record<RepairPart, number>;
  galleryLevel: number;
  employees: Record<StaffRole, number>;
};

export const SAVE_KEY = 'turkiye-oto-galeri-save-v1';

export const STARTER_CAR: Vehicle = {
  id: 'starter-01',
  name: 'Anadolu Rota 1.4',
  category: 'Şehir otomobili',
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

export function makeNewGame(): GameSave {
  return {
    version: 1,
    money: 500_000,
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
    partHealth,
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
  };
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
  return {
    version: 1,
    money: candidate.money,
    day: Math.floor(candidate.day),
    activeVehicleId: ids.has(candidate.activeVehicleId ?? '')
      ? candidate.activeVehicleId!
      : candidate.ownedCars[0]?.id ?? '',
    ownedCars: candidate.ownedCars.map(normalizeVehicle),
    marketCars: candidate.marketCars.map(normalizeVehicle),
    listings,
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
