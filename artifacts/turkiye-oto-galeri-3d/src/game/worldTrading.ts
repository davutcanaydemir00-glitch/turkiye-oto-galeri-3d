import type { GameSave } from './types';
import { getVehicleValue } from './types';

export type WorldParkingPose = { x: number; z: number; yaw: number };
export type WorldParking = Record<string, WorldParkingPose>;

export function buyerOffer(save: GameSave, id: string) {
  const car = save.ownedCars.find((item) => item.id === id);
  const asking = save.listings[id];
  if (!car || !asking) return 0;
  return Math.max(1, Math.min(asking, Math.round(getVehicleValue(car) * .97 / 1000) * 1000));
}

/** An offer must still match the current listing; a double-click cannot sell twice. */
export function acceptWorldBuyer(save: GameSave, id: string, offer: number) {
  const car = save.ownedCars.find((item) => item.id === id);
  if (!car || save.ownedCars.length <= 1 || offer !== buyerOffer(save, id) || offer <= 0) return save;
  const commission = Math.round(offer * .04);
  const profit = offer - commission - car.price - (car.repairCost ?? 0) - (car.modValue ?? 0);
  const listings = { ...save.listings };
  const worldParking = { ...save.worldParking };
  delete listings[id];
  delete worldParking[id];
  return {
    ...save, listings, worldParking,
    money: save.money + offer - commission,
    ownedCars: save.ownedCars.filter((item) => item.id !== id),
    activeVehicleId: save.activeVehicleId === id ? save.ownedCars.find((item) => item.id !== id)!.id : save.activeVehicleId,
    totalProfit: save.totalProfit + profit,
    history: [{
      id: `world-${id}-${save.day}-${save.history.length}`, vehicleName: car.name, price: offer,
      commission, purchasePrice: car.price, repairCost: car.repairCost ?? 0,
      upgradeCost: car.modValue ?? 0, profit, day: save.day,
    }, ...save.history],
  };
}
