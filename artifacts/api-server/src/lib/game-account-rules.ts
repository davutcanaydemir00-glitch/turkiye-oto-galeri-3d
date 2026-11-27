import { isDeepStrictEqual } from "node:util";

export type GameSnapshot = Record<string, unknown> & {
  money: number;
  day: number;
  ownedCars: Record<string, unknown>[];
  marketCars: Record<string, unknown>[];
  listings: Record<string, number>;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const vehicleCategories = new Set([
  "Şehir otomobili", "Sedan", "Hatchback", "SUV", "Pickup",
  "Spor otomobil", "Lüks otomobil", "Klasik", "Hafif ticari", "Performans",
]);
const partIds = ["engine", "oil", "battery", "brakes", "tires", "suspension", "radiator", "transmission", "body"] as const;
const partPrices: Record<(typeof partIds)[number], number> = {
  engine: 19_000, oil: 2_800, battery: 7_500, brakes: 12_500, tires: 18_000,
  suspension: 21_000, radiator: 10_500, transmission: 16_500, body: 13_000,
};
const partLabor = { engine: 4200, oil: 900, battery: 850, brakes: 1700, tires: 1400, suspension: 2200, radiator: 1300, transmission: 2900, body: 2500 };
const upgrades: Record<string, number> = { engineUpgrade: 45000, tiresUpgrade: 22000, brakesUpgrade: 28000, suspensionUpgrade: 32000 };
const staffCosts: Record<string, number> = { sales: 18_000, mechanic: 25_000, manager: 38_000 };
const staffLimits: Record<string, number> = { sales: 5, mechanic: 5, manager: 2 };

function finiteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function validVehicle(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  return typeof value.id === "string" && value.id.length > 0 && value.id.length <= 100 &&
    typeof value.name === "string" && value.name.length > 0 && value.name.length <= 120 &&
    typeof value.category === "string" && vehicleCategories.has(value.category) &&
    finiteNumber(value.price) && Number.isInteger(value.price) && value.price > 0 && value.price <= 2_000_000_000 &&
    finiteNumber(value.year) && value.year >= 1950 && value.year <= 2100 &&
    finiteNumber(value.km) && value.km >= 0 && value.km <= 100_000_000 &&
    typeof value.color === "string" && /^#[\da-f]{6}$/i.test(value.color) &&
    finiteNumber(value.condition) && value.condition >= 0 && value.condition <= 100 &&
    finiteNumber(value.fuel) && value.fuel >= 0 && value.fuel <= 100 &&
    finiteNumber(value.engine) && value.engine >= 0 && value.engine <= 100 &&
    finiteNumber(value.topSpeed) && value.topSpeed >= 0 && value.topSpeed <= 600 &&
    finiteNumber(value.acceleration) && value.acceleration >= 0 && value.acceleration <= 100 &&
    (value.modValue === undefined || (finiteNumber(value.modValue) && value.modValue >= 0 && value.modValue <= 2_000_000_000)) &&
    ["engineUpgrade", "tiresUpgrade", "brakesUpgrade", "suspensionUpgrade"].every((key) =>
      value[key] === undefined || (Number.isInteger(value[key]) && Number(value[key]) >= 0 && Number(value[key]) <= 3),
    ) &&
    (value.partHealth === undefined || (
      isRecord(value.partHealth) &&
      Object.entries(value.partHealth).every(([part, health]) =>
        partIds.includes(part as (typeof partIds)[number]) && finiteNumber(health) && health >= 0 && health <= 100,
      )
    ));
}

export function parseGameSnapshot(value: unknown): GameSnapshot | null {
  if (!isRecord(value)) return null;
  let serialized: string;
  try {
    serialized = JSON.stringify(value);
  } catch {
    return null;
  }
  if (serialized.length > 1_000_000) return null;
  if (
    value.version !== 1 ||
    !Number.isInteger(value.catalogRevision) ||
    !Number.isInteger(value.money) ||
    (value.money as number) < 0 ||
    (value.money as number) > 2_000_000_000 ||
    !Number.isInteger(value.day) ||
    (value.day as number) < 1 ||
    (value.day as number) > 1_000_000 ||
    typeof value.activeVehicleId !== "string" ||
    !Array.isArray(value.ownedCars) ||
    !Array.isArray(value.marketCars) ||
    value.ownedCars.length < 1 ||
    value.ownedCars.length > 80 ||
    value.marketCars.length > 1_000 ||
    !isRecord(value.listings ?? {})
  ) return null;

  const ownedCars = value.ownedCars;
  const marketCars = value.marketCars;
  if (!ownedCars.every(validVehicle) || !marketCars.every(validVehicle)) return null;
  const ownedIds = ownedCars.map((car) => car.id);
  const marketIds = marketCars.map((car) => car.id);
  if (new Set(ownedIds).size !== ownedIds.length || new Set(marketIds).size !== marketIds.length) return null;
  if (ownedIds.some((id) => marketIds.includes(id))) return null;
  if (ownedIds.length && !ownedIds.includes(value.activeVehicleId) && value.activeVehicleId !== "") return null;

  const listings: Record<string, number> = {};
  for (const [id, price] of Object.entries(value.listings ?? {})) {
    if (!ownedIds.includes(id) || !Number.isInteger(price) || (price as number) < 1 || (price as number) > 2_000_000_000) return null;
    listings[id] = price as number;
  }
  const employees = isRecord(value.employees) ? value.employees : null;
  const partsInventory = isRecord(value.partsInventory) ? value.partsInventory : null;
  if (
    !Number.isInteger(value.galleryLevel) ||
    (value.galleryLevel as number) < 1 ||
    (value.galleryLevel as number) > 3 ||
    !employees ||
    !partsInventory ||
    !Object.entries(staffLimits).every(([role, limit]) =>
      Number.isInteger(employees[role]) && Number(employees[role]) >= 0 && Number(employees[role]) <= limit,
    ) ||
    !partIds.every((part) =>
      Number.isInteger(partsInventory[part]) && Number(partsInventory[part]) >= 0 && Number(partsInventory[part]) <= 999,
    )
  ) return null;
  return { ...value, money: value.money as number, day: value.day as number, ownedCars, marketCars, listings };
}

function vehicleValue(vehicle: Record<string, unknown>) {
  const condition = Number(vehicle.condition);
  const engine = Number(vehicle.engine);
  const price = Number(vehicle.price);
  const km = Number(vehicle.km);
  const modValue = finiteNumber(vehicle.modValue) ? Math.max(0, vehicle.modValue) : 0;
  const partHealth = isRecord(vehicle.partHealth) ? Object.values(vehicle.partHealth).filter(finiteNumber) : [];
  const average = partHealth.length ? partHealth.reduce((sum, health) => sum + health, 0) / partHealth.length : 100;
  return Math.round(
    price * (0.55 + condition / 200) * (0.75 + engine / 400) *
      Math.max(0.62, 1 - km / 1_000_000) * (0.85 + average / 666.67) + modValue * 0.65,
  );
}

function getDailyNet(save: GameSnapshot) {
  const employees = isRecord(save.employees) ? save.employees : {};
  const galleryLevel = finiteNumber(save.galleryLevel) ? Math.max(1, Math.min(3, save.galleryLevel)) : 1;
  const sales = finiteNumber(employees.sales) ? Math.max(0, Math.min(5, employees.sales)) : 1;
  const mechanic = finiteNumber(employees.mechanic) ? Math.max(0, Math.min(5, employees.mechanic)) : 0;
  const manager = finiteNumber(employees.manager) ? Math.max(0, Math.min(2, employees.manager)) : 0;
  const income = 900 + Math.max(0, galleryLevel - 1) * 1_300 + sales * 1_500 + manager * 2_400;
  const rent = 1_200 + Math.max(0, galleryLevel - 1) * 450;
  const wages = 800 + sales * 1_000 + mechanic * 1_200 + manager * 1_800;
  return income - rent - wages;
}

function dailySaleCredit(save: GameSnapshot) {
  const owned = save.ownedCars;
  const count = Math.max(0, owned.length - 1);
  return owned.flatMap((car) => {
    const price = save.listings[String(car.id)];
    return Number.isInteger(price) && price <= vehicleValue(car) * 1.15
      ? [{ id: String(car.id), amount: Number(price) - Math.round(Number(price) * 0.04) }]
      : [];
  }).slice(0, count);
}

function buyerSaleCredit(before: GameSnapshot, after: GameSnapshot, excluded: Set<string>) {
  if (before.ownedCars.length <= 1) return [];
  const oldIds = new Set(before.ownedCars.map((car) => String(car.id)));
  const newIds = new Set(after.ownedCars.map((car) => String(car.id)));
  const removed = [...oldIds].filter((id) => !newIds.has(id) && !excluded.has(id));
  if (removed.length !== 1) return [];
  const id = removed[0];
  const car = before.ownedCars.find((item) => item.id === id);
  const asking = before.listings[id];
  if (!car || !asking) return [];
  const offer = Math.max(1, Math.min(asking, Math.round(vehicleValue(car) * 0.97 / 1_000) * 1_000));
  return [{ id, amount: offer - Math.round(offer * 0.04) }];
}

function sameMarketVehicle(purchased: Record<string, unknown>, listed: Record<string, unknown>) {
  const { price: buyPrice, repairCost: _buyRepair, ...actual } = purchased;
  const { price: listPrice, repairCost: _listRepair, ...expected } = listed;
  const minimum = Math.min(Math.ceil(Number(listPrice) * .96 / 1000) * 1000, Math.ceil(Number(listPrice) * .98));
  return isDeepStrictEqual(actual, expected) &&
    Number(buyPrice) >= minimum && Number(buyPrice) <= Number(listPrice);
}

type GeneratedMarketExpectation = {
  source: Record<string, unknown>;
  index: number;
  day: number;
  price: number;
};

function matchesGeneratedMarket(
  candidate: Record<string, unknown>,
  expected: GeneratedMarketExpectation,
  sourceId: string,
) {
  const source = expected.source;
  const condition = Number(source.condition);
  const engine = Number(source.engine);
  const defaultHealth = {
    engine, oil: Math.max(0, engine - 7), battery: Math.max(0, condition - 4),
    brakes: Math.max(0, condition - 9), tires: Math.max(0, condition - 12),
    suspension: Math.max(0, condition - 6), radiator: Math.max(0, engine - 10),
    transmission: Math.max(0, engine - 5), body: condition,
  };
  const validName = candidate.name === source.name ||
    (candidate.name === "Anadolu Rota 1.4" && candidate.category === "Şehir otomobili" && candidate.visualProfile === "hatch-city");
  const validModel = candidate.name === source.name
    ? candidate.category === source.category && candidate.visualProfile === source.visualProfile
    : candidate.category === "Şehir otomobili" && candidate.visualProfile === "hatch-city";
  return candidate.id === `market-${expected.day}-${expected.index}-${sourceId}` &&
    candidate.price === expected.price &&
    candidate.year === source.year &&
    candidate.km === Number(source.km) + 500 &&
    candidate.color === source.color &&
    candidate.condition === source.condition &&
    candidate.engine === source.engine &&
    candidate.fuel === Math.max(0, Number(source.fuel) - 3) &&
    candidate.repairCost === 0 &&
    Number(candidate.modValue ?? 0) === 0 &&
    isDeepStrictEqual(candidate.partHealth, defaultHealth) &&
    isDeepStrictEqual(candidate.cosmetics, { wheelStyle: "alloy", spoiler: "none", bodyKit: "none" }) &&
    Object.keys(upgrades).every((field) => Number(candidate[field] ?? 0) === 0) &&
    Number(candidate.topSpeed) <= Number(source.topSpeed) &&
    Number(candidate.acceleration) >= Number(source.acceleration) &&
    validName &&
    validModel;
}

function validateMarketChanges(before: GameSnapshot, after: GameSnapshot, allowedNewMarket: ReadonlyMap<string, GeneratedMarketExpectation>) {
  const oldMarket = new Map(before.marketCars.map((car) => [String(car.id), car]));
  const nextMarket = new Map(after.marketCars.map((car) => [String(car.id), car]));
  const addedOwned = after.ownedCars.filter((car) => !before.ownedCars.some((old) => old.id === car.id));
  const oldOwned = new Map(before.ownedCars.map((car) => [String(car.id), car]));

  for (const car of addedOwned) {
    const catalogCar = oldMarket.get(String(car.id));
    if (!catalogCar || !sameMarketVehicle(car, catalogCar)) return { ok: false as const, purchaseCost: 0 };
  }
  for (const [id, car] of nextMarket) {
    const existing = oldMarket.get(id);
    if (existing) {
      if (!isDeepStrictEqual(car, existing)) {
        return { ok: false as const, purchaseCost: 0 };
      }
      continue;
    }
    const validGenerated = allowedNewMarket.get(id);
    const sourceId = validGenerated ? String(validGenerated.source.id) : "";
    if (!validGenerated || !matchesGeneratedMarket(car, validGenerated, sourceId)) {
      return { ok: false as const, purchaseCost: 0 };
    }
  }
  for (const car of before.ownedCars) {
    const stillOwned = after.ownedCars.some((next) => next.id === car.id);
    if (!stillOwned && !before.listings[String(car.id)]) return { ok: false as const, purchaseCost: 0 };
  }
  const purchaseCost = addedOwned.reduce((sum, car) => sum + Number(car.price), 0);
  const purchasedIds = new Set(addedOwned.map((car) => car.id));
  if (before.marketCars.some((car) => !nextMarket.has(String(car.id)) && !purchasedIds.has(car.id))) {
    return { ok: false as const, purchaseCost: 0 };
  }
  // Existing garage vehicles may not be duplicated or silently removed.
  if (after.ownedCars.length > oldOwned.size + addedOwned.length) return { ok: false as const, purchaseCost: 0 };
  return { ok: true as const, purchaseCost };
}

function buildGeneratedMarket(before: GameSnapshot, after: GameSnapshot, soldIds: readonly string[]) {
  const allowed = new Map<string, GeneratedMarketExpectation>();
  const day = after.day;
  if (day <= before.day) return allowed;
  soldIds.forEach((id, index) => {
    const car = before.ownedCars.find((item) => item.id === id);
    const salePrice = before.listings[id];
    if (!car || !salePrice) return;
    const generatedId = `market-${day}-${index}-${id}`;
    allowed.set(generatedId, {
      source: car,
      index,
      day,
      price: Math.max(1, Math.round(salePrice * 1.04)),
    });
  });
  return allowed;
}

/**
 * Server checks save deltas against the previously committed snapshot.
 * First import is a one-time legacy migration; thereafter money credits are
 * limited to the game's daily ledger and buyer formula, and car additions
 * must come from the server-known market stock.
 */
export function validateSaveTransition(before: GameSnapshot, after: GameSnapshot) {
  if (after.catalogRevision !== before.catalogRevision || after.testFundsRevision !== before.testFundsRevision) {
    return { ok: false as const, reason: "save_metadata" };
  }
  const dayDelta = after.day - before.day;
  if (dayDelta < 0 || dayDelta > 30) return { ok: false as const, reason: "day_delta" };
  const removedIds = before.ownedCars
    .map((car) => String(car.id))
    .filter((id) => !after.ownedCars.some((car) => car.id === id));
  const removedSet = new Set(removedIds);
  const dailySales = dayDelta > 0 ? dailySaleCredit(before) : [];
  const dailySoldIds = new Set(dailySales.map((sale) => sale.id));
  if ([...dailySoldIds].some((id) => !removedSet.has(id))) {
    return { ok: false as const, reason: "daily_sale_not_completed" };
  }
  const buyerSales = buyerSaleCredit(before, after, dailySoldIds);
  const allowedRemovedIds = new Set([...dailySoldIds, ...buyerSales.map((sale) => sale.id)]);
  if (removedIds.some((id) => !allowedRemovedIds.has(id))) return { ok: false as const, reason: "vehicle_removal" };
  if (buyerSales.length && dayDelta === 0 && removedIds.length !== 1) return { ok: false as const, reason: "sale_count" };
  const generatedMarket = buildGeneratedMarket(before, after, [...dailySoldIds]);
  const marketCheck = validateMarketChanges(before, after, generatedMarket);
  if (!marketCheck.ok) return { ok: false as const, reason: "market_or_ownership" };
  if (dayDelta === 0 && dailySoldIds.size) return { ok: false as const, reason: "day_required_for_sale" };

  const balanceDelta = after.money - before.money;
  const dailyCredit = dayDelta > 0
    ? getDailyNet(before) * dayDelta + dailySales.reduce((sum, sale) => sum + sale.amount, 0)
    : 0;
  const buyerCredit = buyerSales.reduce((sum, sale) => sum + sale.amount, 0);
  const creditBeforeSpend = dailyCredit + buyerCredit;
  const maximumCredit = Math.max(0, creditBeforeSpend);
  if (balanceDelta > maximumCredit) return { ok: false as const, reason: "unearned_balance" };

  let requiredSpend = marketCheck.purchaseCost;
  const beforeEmployees = isRecord(before.employees) ? before.employees : {};
  const afterEmployees = isRecord(after.employees) ? after.employees : {};
  for (const [role, limit] of Object.entries(staffLimits)) {
    const oldCount = Number(beforeEmployees[role] ?? 0);
    const newCount = Number(afterEmployees[role] ?? 0);
    if (newCount < oldCount || newCount > limit) return { ok: false as const, reason: "staff_change" };
    requiredSpend += Math.max(0, newCount - oldCount) * staffCosts[role];
  }

  const oldGalleryLevel = Number(before.galleryLevel);
  const newGalleryLevel = Number(after.galleryLevel);
  if (newGalleryLevel < oldGalleryLevel) return { ok: false as const, reason: "gallery_downgrade" };
  for (let level = oldGalleryLevel; level < newGalleryLevel; level += 1) {
    requiredSpend += level === 1 ? 220_000 : 480_000;
  }

  const oldParts = isRecord(before.partsInventory) ? before.partsInventory : {};
  const newParts = isRecord(after.partsInventory) ? after.partsInventory : {};
  const consumedParts = Object.fromEntries(partIds.map((part) => [part, 0]));

  const previousVehicles = new Map(before.ownedCars.map((car) => [String(car.id), car]));
  let repairLabor = 0;
  for (const car of after.ownedCars) {
    const previous = previousVehicles.get(String(car.id));
    if (!previous) continue;
    for (const field of ["id", "name", "category", "visualProfile", "price", "year"] as const) {
      if (car[field] !== previous[field]) return { ok: false as const, reason: "vehicle_identity" };
    }
    if (Number(car.km) < Number(previous.km)) return { ok: false as const, reason: "vehicle_mileage" };

    const oldModValue = finiteNumber(previous.modValue) ? previous.modValue : 0;
    const newModValue = finiteNumber(car.modValue) ? car.modValue : 0;
    if (newModValue < oldModValue) return { ok: false as const, reason: "vehicle_modification" };
    let minimumModCost = car.color !== previous.color ? 9000 : 0;
    for (const [upgrade, cost] of Object.entries(upgrades)) {
      const oldLevel = finiteNumber(previous[upgrade]) ? previous[upgrade] : 0;
      const newLevel = finiteNumber(car[upgrade]) ? car[upgrade] : 0;
      if (newLevel < oldLevel || newLevel > 3) return { ok: false as const, reason: "vehicle_upgrade" };
      for (let level = oldLevel; level < newLevel; level += 1) minimumModCost += cost * (level + 1);
    }
    const oldCosmetics = isRecord(previous.cosmetics) ? previous.cosmetics : {};
    const newCosmetics = isRecord(car.cosmetics) ? car.cosmetics : {};
    const cosmeticPrices: Record<string, Record<string, number>> = {
      wheelStyle: { alloy: 0, sport: 18000, offroad: 24000 },
      spoiler: { none: 0, touring: 16000, track: 28000 },
      bodyKit: { none: 0, street: 22000, track: 38000 },
    };
    for (const [field, prices] of Object.entries(cosmeticPrices)) {
      const chosen = String(newCosmetics[field] ?? (field === "wheelStyle" ? "alloy" : "none"));
      if (!(chosen in prices)) return { ok: false as const, reason: "vehicle_cosmetic" };
      if (chosen !== (oldCosmetics[field] ?? (field === "wheelStyle" ? "alloy" : "none"))) minimumModCost += prices[chosen];
    }
    if (newModValue - oldModValue < minimumModCost) return { ok: false as const, reason: "unpaid_modification" };
    requiredSpend += newModValue - oldModValue;
    const engineUpgradeCount =
      (finiteNumber(car.engineUpgrade) ? car.engineUpgrade : 0) -
      (finiteNumber(previous.engineUpgrade) ? previous.engineUpgrade : 0);
    const oldHealth = isRecord(previous.partHealth) ? previous.partHealth : {};
    const newHealth = isRecord(car.partHealth) ? car.partHealth : {};
    if (engineUpgradeCount > 0) {
      if (
        Number(car.topSpeed) !== Number(previous.topSpeed) + engineUpgradeCount * 18 ||
        Math.abs(Number(car.acceleration) - Math.max(4, Number(previous.acceleration) - engineUpgradeCount * 1.3)) > .00001 ||
        (Number(car.engine) > Math.min(100, Number(previous.engine) + engineUpgradeCount * 3) &&
          !["engine", "oil", "radiator", "transmission"].some((part) =>
            Number(newHealth[part] ?? 100) > Number(oldHealth[part] ?? 100),
          ))
      ) return { ok: false as const, reason: "vehicle_engine_upgrade" };
    } else if (
      Number(car.topSpeed) > Number(previous.topSpeed) ||
      Number(car.acceleration) < Number(previous.acceleration)
    ) {
      return { ok: false as const, reason: "vehicle_engine_stats" };
    }
    if (car.color !== previous.color && newModValue - oldModValue < 9_000) {
      return { ok: false as const, reason: "vehicle_paint" };
    }
    if (Number(car.fuel) > Number(previous.fuel)) {
      // The pump rounds each paid chunk to lira.
      requiredSpend += Math.floor((Number(car.fuel) - Number(previous.fuel)) * 42);
    }
    const cleanGain = Number(car.cleanliness ?? 100) - Number(previous.cleanliness ?? 100);
    if (cleanGain > 0) requiredSpend += Math.min(350, Math.ceil(cleanGain / 30) * 180);

    const repairedParts = partIds.filter((part) =>
      Number(newHealth[part] ?? 100) > Number(oldHealth[part] ?? 100),
    );
    let maxCondition = Number(previous.condition);
    let maxEngine = Math.min(100, Number(previous.engine) + engineUpgradeCount * 3);
    for (const part of repairedParts) {
      if (newHealth[part] !== 100) return { ok: false as const, reason: "partial_repair" };
      maxCondition = part === "body" ? 100 : Math.min(100, maxCondition + (100 - Number(oldHealth[part])) * .18);
      if (["engine", "oil", "radiator", "transmission"].includes(part)) {
        maxEngine = Math.min(100, maxEngine + Math.max(8, (100 - Number(oldHealth[part])) * .45));
      }
    }
    if (Number(car.condition) > maxCondition + .00001 || Number(car.engine) > maxEngine + .00001) {
      return { ok: false as const, reason: "inflated_repair" };
    }
    const conditionImproved = Number(car.condition) > Number(previous.condition);
    const engineImproved = Number(car.engine) > Number(previous.engine) && engineUpgradeCount === 0;
    if (conditionImproved || engineImproved || repairedParts.length) {
      if (!repairedParts.length) return { ok: false as const, reason: "vehicle_repair" };
      if (
        engineImproved &&
        !repairedParts.some((part) => ["engine", "oil", "radiator", "transmission"].includes(part))
      ) return { ok: false as const, reason: "vehicle_engine_repair" };
      if (conditionImproved && !repairedParts.length) return { ok: false as const, reason: "vehicle_condition_repair" };
      for (const part of repairedParts) {
        consumedParts[part] += 1;
        repairLabor += Math.max(500, Math.round(partLabor[part] * (1 - Math.min(.32, Number(beforeEmployees.mechanic) * .08))));
      }
    }
  }
  for (const part of partIds) {
    // Count parts across the entire garage; a single item cannot repair two cars.
    const bought = Math.max(0, Number(newParts[part]) - Number(oldParts[part]) + consumedParts[part]);
    requiredSpend += bought * partPrices[part];
  }
  requiredSpend += repairLabor;
  const spendAvailable = creditBeforeSpend - balanceDelta;
  if (requiredSpend > spendAvailable) {
    return { ok: false as const, reason: "unpaid_purchase" };
  }
  return { ok: true as const, balanceDelta, maximumCredit, requiredSpend };
}

export function isValidGameUsername(value: unknown): value is string {
  return typeof value === "string" && /^[\p{L}\p{N}_]{3,20}$/u.test(value.trim());
}

export const GAME_CHARACTER_IDS = ["m08", "m02", "m05", "m14", "f04", "f05", "f14"] as const;

export function isValidGameCharacter(value: unknown): value is (typeof GAME_CHARACTER_IDS)[number] {
  return typeof value === "string" && (GAME_CHARACTER_IDS as readonly string[]).includes(value);
}
