import type { WorldParkingPose } from './worldTrading';
import type { GameSave } from './types';

/** 1% of a 50 L tank is 0.5 L; 84 ₺/L keeps the old "fill up" service price (42 ₺ per %). */
export const FUEL_PRICE_PER_PERCENT = 42;
export const TANK_LITRES = 50;
export const FUEL_FLOW_PERCENT_PER_SECOND = 4;
export const WASH_PRICE = 350;
export const WASH_DURATION_SECONDS = 7;

export const PUMP_STOPS = [-18, -12].flatMap((x) => [
  { x, z: 12.7 },
  { x, z: 17.3 },
]);
export const WASH_BAY = { x: 45, z: 15, halfWidth: 1.8, halfDepth: 2.6 } as const;

export function nearPump(pose: Pick<WorldParkingPose, 'x' | 'z'>) {
  return PUMP_STOPS.some((stop) => Math.abs(pose.x - stop.x) < 2.6 && Math.abs(pose.z - stop.z) < 1.9);
}

export function insideWashBay(pose: Pick<WorldParkingPose, 'x' | 'z'>) {
  return Math.abs(pose.x - WASH_BAY.x) < WASH_BAY.halfWidth && Math.abs(pose.z - WASH_BAY.z) < WASH_BAY.halfDepth;
}

export function litresFromPercent(percent: number) {
  return percent * TANK_LITRES / 100;
}

/* ---------- pump attendants ---------- */
/** Each pump island has its own attendant, waiting at the island's outer end. */
export const PUMP_ATTENDANT_HOMES = [
  { islandX: -18, x: -19.6, z: 15, yaw: 0 },
  { islandX: -12, x: -10.4, z: 15, yaw: 0 },
] as const;

/** Where the attendant stands to fill a car at a stop: between the island and the car, facing the car. */
export function attendantServicePoint(stop: { x: number; z: number }) {
  const outside = stop.z < 15 ? -1 : 1;
  return { x: stop.x + 0.6, z: 15 + outside * 1.05, yaw: outside < 0 ? 0 : Math.PI };
}

export function nearestPumpStop(pose: Pick<WorldParkingPose, 'x' | 'z'>) {
  return PUMP_STOPS.reduce((best, stop) =>
    Math.hypot(stop.x - pose.x, stop.z - pose.z) < Math.hypot(best.x - pose.x, best.z - pose.z) ? stop : best);
}

/** "full" fills to 100 %; a number is a lira budget for this visit. */
export type FuelOrder = 'full' | number;
export const FUEL_ORDER_AMOUNTS = [500, 1000] as const;

/** Percent the attendant may still pump for an order, given what this visit already cost. */
export function fuelOrderRoom(order: FuelOrder, spentThisVisit: number, tankPercent: number) {
  const tankRoom = Math.max(0, 100 - tankPercent);
  if (order === 'full') return tankRoom;
  return Math.max(0, Math.min(tankRoom, (order - spentThisVisit) / FUEL_PRICE_PER_PERCENT));
}

/* ---------- fuel-station market ---------- */
export type FuelShopItemId = 'jerrycan' | 'cleaning-kit' | 'tea-simit' | 'water';
export const FUEL_SHOP_REACH = 2.6;
export const FUEL_SHOP_ITEMS: readonly { id: FuelShopItemId; name: string; detail: string; price: number }[] = [
  { id: 'jerrycan', name: 'Yakıt bidonu · 10 L', detail: 'Aktif aracına %20 yakıt ekler', price: 10 * FUEL_PRICE_PER_PERCENT * 2 + 90 },
  { id: 'cleaning-kit', name: 'Oto temizlik seti', detail: 'Araç temizliği +%30', price: 180 },
  { id: 'tea-simit', name: 'Çay + simit', detail: 'Kısa bir mola', price: 45 },
  { id: 'water', name: 'Su · 0,5 L', detail: 'Kısa bir mola', price: 15 },
];

/** Applies one market purchase. Nothing is charged when the item would have no effect. */
export function buyFuelShopItem(save: GameSave, id: FuelShopItemId): { save: GameSave; message: string } {
  const item = FUEL_SHOP_ITEMS.find((entry) => entry.id === id);
  if (!item) return { save, message: 'Ürün bulunamadı.' };
  if (save.money < item.price) return { save, message: `${item.name} için ${item.price} ₺ gerekiyor.` };
  const car = save.ownedCars.find((entry) => entry.id === save.activeVehicleId) ?? save.ownedCars[0];
  let ownedCars = save.ownedCars;
  if (id === 'jerrycan' || id === 'cleaning-kit') {
    if (!car) return { save, message: 'Bunun için önce bir aracın olmalı.' };
    if (id === 'jerrycan' && car.fuel >= 100) return { save, message: 'Deposu zaten dolu, bidon alınmadı.' };
    if (id === 'cleaning-kit' && (car.cleanliness ?? 100) >= 100) return { save, message: 'Araç zaten tertemiz.' };
    ownedCars = save.ownedCars.map((entry) => {
      if (entry.id !== car.id) return entry;
      return id === 'jerrycan'
        ? { ...entry, fuel: Math.min(100, entry.fuel + 20) }
        : { ...entry, cleanliness: Math.min(100, (entry.cleanliness ?? 100) + 30) };
    });
  }
  const message = id === 'jerrycan'
    ? `${car!.name}: bidondan yakıt eklendi. ${item.price} ₺ ödendi.`
    : id === 'cleaning-kit'
      ? `${car!.name} temizlendi. ${item.price} ₺ ödendi.`
      : `${item.name} alındı, afiyet olsun. ${item.price} ₺ ödendi.`;
  return { save: { ...save, money: save.money - item.price, ownedCars }, message };
}
