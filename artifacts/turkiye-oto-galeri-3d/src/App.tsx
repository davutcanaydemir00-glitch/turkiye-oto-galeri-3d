import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ClerkProvider, SignIn, SignUp, useAuth } from '@clerk/react';
import { publishableKeyFromHost } from '@clerk/react/internal';
import { shadcn } from '@clerk/themes';
import { trTR } from '@clerk/localizations';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Route, Router as WouterRouter, Switch, useLocation } from 'wouter';
import GameHud from '@/components/GameHud';
import CloudAccountControl, { type CloudAccountControlHandle } from '@/components/CloudAccountControl';
import { useMultiplayerControl } from '@/components/MultiplayerControl';
import { cacheOwnerKey, latestJournalSave, readJournal } from '@/game/cloudSaveJournal';
import { getGetGameProfileQueryKey, useGetGameProfile } from '@workspace/api-client-react';
import GameWorld from '@/game/GameWorld';
import '@/game/game-app.css';
import { purchaseMarketVehicle } from '@/game/journeyRules';
import { assignDefaultDealershipPoses } from '@/game/dealership';
import { buyFuelShopItem, FUEL_PRICE_PER_PERCENT, WASH_PRICE } from '@/game/serviceStations';
import { acceptWorldBuyer, buyerOffer, type WorldParkingPose } from '@/game/worldTrading';
import { readWorldPreferences, writeWorldPreferences } from '@/game/worldPreferences';
import type { WorldPreferences } from '@/game/worldPreferences';
import {
  applyTestFunds,
  formatLira,
  getDailyLedger,
  getVehicleValue,
  GALLERY_EXPANSION_COST,
  makeNewGame,
  MARKET_STOCK,
  normalizeVehicle,
  REPAIR_PARTS,
  SAVE_KEY,
  STAFF_HIRE_COST,
  STARTER_CAR,
  UPGRADE_BASE_COST,
  validateSave,
  type GameSave,
  type GameScreen,
  type NegotiationResult,
  type RepairPart,
  type StaffRole,
  type UpgradeKind,
  type Vehicle,
} from '@/game/types';

function loadSave(accountId?: string | null): GameSave {
  try {
    const owner = localStorage.getItem(cacheOwnerKey);
    if (!accountId && owner && owner !== 'guest') return makeNewGame();
    if (accountId) {
      const journal = readJournal(accountId);
      if (journal && localStorage.getItem(`drivex-local-only:${accountId}`) !== '1') {
        return validateSave(latestJournalSave(journal)) ?? makeNewGame();
      }
      if (owner && owner !== 'guest' && owner !== accountId) return makeNewGame();
    }
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return makeNewGame();
    return applyTestFunds(validateSave(JSON.parse(raw)) ?? makeNewGame());
  } catch {
    return makeNewGame();
  }
}

function storedSaveIsBroken(): boolean {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    return !!raw && !validateSave(JSON.parse(raw));
  } catch {
    return true;
  }
}

function storedSaveIsValid(): boolean {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    return !!raw && validateSave(JSON.parse(raw)) !== null;
  } catch {
    return false;
  }
}

function readPlayerListingIds(userId?: string | null): string[] {
  if (!userId) return [];
  try {
    const value = JSON.parse(localStorage.getItem(`drivex-player-listing-locks:${userId}`) ?? '[]');
    return Array.isArray(value) && value.every((id) => typeof id === 'string') ? value : [];
  } catch {
    return [];
  }
}

function GameApp() {
  const { isLoaded, userId, isSignedIn } = useAuth();
  const profileQuery = useGetGameProfile({ query: { queryKey: getGetGameProfileQueryKey(), enabled: Boolean(isLoaded && isSignedIn) } });
  const [save, setSave] = useState<GameSave>(() => loadSave(userId));
  const cloudAccountRef = useRef<CloudAccountControlHandle>(null);
  const [playerListedVehicleIds, setPlayerListedVehicleIds] = useState<string[]>(() => readPlayerListingIds(userId));
  const [localOnly, setLocalOnly] = useState(() =>
    Boolean(userId && localStorage.getItem(`drivex-local-only:${userId}`) === '1'));
  const [screen, setScreen] = useState<GameScreen>(() =>
    new URLSearchParams(window.location.search).get('screen') === 'drive'
      ? 'drive'
      : 'menu',
  );
  const [speed, setSpeed] = useState(0);
  const [throttle, setThrottle] = useState(false);
  const [notice, setNotice] = useState('');
  const [saveWarning, setSaveWarning] = useState(storedSaveIsBroken);
  const [hasExistingSave, setHasExistingSave] = useState(storedSaveIsValid);
  const [paused, setPaused] = useState(false);
  const [worldPreferences, setWorldPreferences] = useState<WorldPreferences>(readWorldPreferences);
  const updatePlayerListingIds = useCallback((ids: string[]) => {
    setPlayerListedVehicleIds(ids);
    if (userId) {
      try {
        localStorage.setItem(`drivex-player-listing-locks:${userId}`, JSON.stringify(ids));
      } catch {
        setNotice('İlan kilidi cihazda saklanamadı; çevrimdışı araç seçimi korunamayabilir.');
      }
    }
  }, [userId]);
  const vehicle = useMemo(
    () =>
      save.ownedCars.find((car) => car.id === save.activeVehicleId) ??
      save.ownedCars[0] ??
      makeNewGame().ownedCars[0],
    [save.ownedCars, save.activeVehicleId],
  );
  const multiplayer = useMultiplayerControl(
    profileQuery.data?.profile ?? null,
    vehicle,
    worldPreferences.region === 'city',
  );

  useEffect(() => {
    setPlayerListedVehicleIds(readPlayerListingIds(userId));
  }, [userId]);

  useEffect(() => {
    const fundedSave = applyTestFunds(save);
    if (fundedSave !== save) {
      setSave(fundedSave);
      return;
    }
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(save));
      if (isLoaded) localStorage.setItem(cacheOwnerKey, userId ?? 'guest');
      setSaveWarning(false);
    } catch {
      setNotice('Kayıt yapılamadı. Cihazında yeterli depolama alanı olmayabilir.');
    }
  }, [save, isLoaded, userId]);

  // Every owned car that is not being driven gets a real bay: showroom first, then the car park.
  useEffect(() => {
    const ownedIds = new Set(save.ownedCars.map((car) => car.id));
    const parking = Object.fromEntries(
      Object.entries(save.worldParking ?? {}).filter(([id]) => ownedIds.has(id)),
    );
    const waiting = save.ownedCars.map((car) => car.id).filter((id) => id !== vehicle.id);
    const assigned = assignDefaultDealershipPoses(waiting, parking);
    if (Object.keys(assigned).length === 0) return;
    setSave((current) => ({ ...current, worldParking: { ...current.worldParking, ...assigned } }));
  }, [save.ownedCars, save.worldParking, vehicle.id]);

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(''), 3600);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  const updateVehicle = (id: string, updater: (car: Vehicle) => Vehicle) => {
    setSave((current) => ({
      ...current,
      ownedCars: current.ownedCars.map((car) =>
        car.id === id ? updater(car) : car,
      ),
    }));
  };

  const buyCar = (id: string, negotiatedPrice?: number, pose?: WorldParkingPose) => {
    setSave((current) => {
      const result = purchaseMarketVehicle(current, id, negotiatedPrice);
      setNotice(result.message);
      return result.success && pose
        ? { ...result.save, worldParking: { ...result.save.worldParking, [id]: pose } }
        : result.save;
    });
  };

  const negotiateCar = (id: string, offer: number): NegotiationResult => {
    const car = save.marketCars.find((item) => item.id === id);
    if (!car || !Number.isFinite(offer) || offer <= 0) {
      return { outcome: 'rejected', price: 0, message: 'Satıcı bu teklifi değerlendiremiyor.' };
    }
    const cleanOffer = Math.floor(offer);
    if (cleanOffer >= car.price * 0.98) {
      return {
        outcome: 'accepted',
        price: Math.min(cleanOffer, car.price),
        message: 'Satıcı teklifini kabul etti. Aracı bu fiyatla satın alabilirsin.',
      };
    }
    if (cleanOffer >= car.price * (car.condition < 60 ? 0.82 : 0.88)) {
      const counterPrice = Math.ceil((car.price * 0.96) / 1_000) * 1_000;
      return {
        outcome: 'counter',
        price: counterPrice,
        message: `Satıcı ${formatLira(counterPrice)} karşı teklif verdi.`,
      };
    }
    return {
      outcome: 'rejected',
      price: 0,
      message: 'Satıcı teklifi reddetti. Daha yüksek bir teklif deneyebilirsin.',
    };
  };

  const selectVehicle = (id: string) => {
    setSave((current) => {
      if (!current.ownedCars.some((car) => car.id === id)) return current;
      if (playerListedVehicleIds.includes(id)) {
        setNotice('Bu araç oyuncu pazarında ilanda olduğu için kullanılamaz.');
        return current;
      }
      setNotice(`${current.ownedCars.find((car) => car.id === id)?.name} araca geçildi.`);
      return { ...current, activeVehicleId: id };
    });
  };

  const sellCar = (id: string, askingPrice: number) => {
    const price = Math.floor(askingPrice);
    setSave((current) => {
      const car = current.ownedCars.find((item) => item.id === id);
      if (!car) {
        setNotice('Bu araç artık garajında değil.');
        return current;
      }
      if (playerListedVehicleIds.includes(id)) {
        setNotice('Oyuncu pazarındaki aracı galerinin satış ilanına ekleyemezsin.');
        return current;
      }
      if (current.listings[id] !== undefined) {
        setNotice('Bu araç zaten satışta.');
        return current;
      }
      if (current.ownedCars.length === 1) {
        setNotice('Son aracını satışa çıkarmadan önce başka bir araç al.');
        return current;
      }
      if (!Number.isFinite(price) || price <= 0) {
        setNotice('Satış fiyatı sıfırdan büyük olmalı.');
        return current;
      }
      setNotice(`${car.name} ${formatLira(price)} fiyatıyla ilana eklendi.`);
      return {
        ...current,
        listings: { ...current.listings, [id]: price },
      };
    });
  };

  const cancelListing = (id: string) => {
    setSave((current) => {
      if (current.listings[id] === undefined) return current;
      const listings = { ...current.listings };
      delete listings[id];
      setNotice('Araç ilanı geri çekildi.');
      return { ...current, listings };
    });
  };

  const paintCar = (id: string, color: string) => {
    if (playerListedVehicleIds.includes(id)) {
      setNotice('İlandaki araç için önce oyuncu pazarı ilanını geri çek.');
      return;
    }
    if (!/^#[\da-f]{6}$/i.test(color)) {
      setNotice('Geçerli bir boya rengi seç.');
      return;
    }
    const cost = 9_000;
    setSave((current) => {
      const car = current.ownedCars.find((item) => item.id === id);
      if (!car) return current;
      if (car.color.toLowerCase() === color.toLowerCase()) {
        setNotice('Araç zaten bu renkte.');
        return current;
      }
      if (current.money < cost) {
        setNotice(`Boya işlemi için ${formatLira(cost)} gerekiyor.`);
        return current;
      }
      setNotice(`${car.name} boyandı. ${formatLira(cost)} ödendi.`);
      return {
        ...current,
        money: current.money - cost,
        ownedCars: current.ownedCars.map((item) =>
          item.id === id ? { ...item, color, modValue: (item.modValue ?? 0) + cost } : item,
        ),
      };
    });
  };

  const upgradeCar = (id: string, kind: UpgradeKind) => {
    const car = save.ownedCars.find((item) => item.id === id);
    if (!car) {
      setNotice('Yükseltme için garajından bir araç seç.');
      return;
    }
    if (playerListedVehicleIds.includes(id)) {
      setNotice('İlandaki araç için önce oyuncu pazarı ilanını geri çek.');
      return;
    }
    const propertyByKind = {
      engine: 'engineUpgrade',
      tires: 'tiresUpgrade',
      brakes: 'brakesUpgrade',
      suspension: 'suspensionUpgrade',
    } as const;
    const level = car[propertyByKind[kind]] ?? 0;
    if (level >= 3) {
      setNotice('Bu yükseltme en üst seviyede.');
      return;
    }
    const cost = UPGRADE_BASE_COST[kind] * (level + 1);
    if (save.money < cost) {
      setNotice(`Bu yükseltme için ${formatLira(cost)} gerekiyor.`);
      return;
    }
    const upgradedCar: Vehicle = {
      ...car,
      [propertyByKind[kind]]: level + 1,
      modValue: (car.modValue ?? 0) + cost,
    };
    if (kind === 'engine') {
      upgradedCar.topSpeed += 18;
      upgradedCar.acceleration = Math.max(4, upgradedCar.acceleration - 1.3);
      upgradedCar.engine = Math.min(100, upgradedCar.engine + 3);
    }
    setSave({
      ...save,
      money: save.money - cost,
      ownedCars: save.ownedCars.map((item) =>
        item.id === id ? upgradedCar : item,
      ),
    });
    setNotice(
      `${car.name} için ${kind === 'engine' ? 'motor' : kind === 'tires' ? 'lastik ve jant' : kind === 'brakes' ? 'fren' : 'süspansiyon'} yükseltmesi yapıldı. ${formatLira(cost)} ödendi.`,
    );
  };

  const modifyCosmetic = (
    id: string,
    key: 'wheelStyle' | 'spoiler' | 'bodyKit',
    value: 'alloy' | 'sport' | 'offroad' | 'none' | 'touring' | 'track' | 'street',
  ) => {
    if (playerListedVehicleIds.includes(id)) {
      setNotice('İlandaki araç için önce oyuncu pazarı ilanını geri çek.');
      return;
    }
    const cost = key === 'wheelStyle'
      ? value === 'sport' ? 18_000 : value === 'offroad' ? 24_000 : 0
      : key === 'spoiler'
        ? value === 'touring' ? 16_000 : value === 'track' ? 28_000 : 0
        : value === 'street' ? 22_000 : value === 'track' ? 38_000 : 0;
    if (cost > 0 && !window.confirm(`${formatLira(cost)} karşılığında bu modifiye satın alınsın mı?`)) return;
    setSave((current) => {
      const car = current.ownedCars.find((item) => item.id === id);
      if (!car) return current;
      if (playerListedVehicleIds.includes(id)) {
        setNotice('İlandaki araç için önce oyuncu pazarı ilanını geri çek.');
        return current;
      }
      if (car.cosmetics?.[key] === value) {
        setNotice('Bu donanım araçta zaten takılı.');
        return current;
      }
      if (current.money < cost) {
        setNotice(`Bu modifiye için ${formatLira(cost)} gerekiyor.`);
        return current;
      }
      setNotice(cost ? `${car.name} donatıldı. ${formatLira(cost)} ödendi.` : `${car.name} üzerindeki parça söküldü.`);
      return {
        ...current,
        money: current.money - cost,
        ownedCars: current.ownedCars.map((item) => item.id === id
          ? { ...item, cosmetics: { ...item.cosmetics, [key]: value }, modValue: (item.modValue ?? 0) + cost }
          : item),
      };
    });
  };

  const changeWorldPreferences = (update: Partial<WorldPreferences>) => {
    setWorldPreferences((current) => {
      const next = { ...current, ...update };
      writeWorldPreferences(next);
      return next;
    });
  };

  const buyPart = (part: RepairPart) => {
    const item = REPAIR_PARTS.find((candidate) => candidate.id === part);
    if (!item) return;
    setSave((current) => {
      if (current.money < item.price) {
        setNotice(`${item.name} almak için ${formatLira(item.price)} gerekiyor.`);
        return current;
      }
      setNotice(`${item.name} yedek parçası stoğa eklendi.`);
      return {
        ...current,
        money: current.money - item.price,
        partsInventory: {
          ...current.partsInventory,
          [part]: Math.min(999, current.partsInventory[part] + 1),
        },
      };
    });
  };

  const repairPart = (id: string, part: RepairPart) => {
    const specification = REPAIR_PARTS.find((candidate) => candidate.id === part);
    if (!specification) return;
    setSave((current) => {
      const car = current.ownedCars.find((item) => item.id === id);
      if (!car) return current;
      if (playerListedVehicleIds.includes(id)) {
        setNotice('İlandaki araç için önce oyuncu pazarı ilanını geri çek.');
        return current;
      }
      const health = car.partHealth?.[part] ?? 100;
      if (health >= 100) {
        setNotice(`${specification.name} sağlam; onarım gerekmiyor.`);
        return current;
      }
      if ((current.partsInventory[part] ?? 0) < 1) {
        setNotice(`${specification.name} parçası stokta yok. Yedek parça mağazasına git.`);
        return current;
      }
      const mechanicDiscount = Math.min(0.32, current.employees.mechanic * 0.08);
      const laborCost = Math.max(
        500,
        Math.round(specification.labor * (1 - mechanicDiscount)),
      );
      if (current.money < laborCost) {
        setNotice(`İşçilik için ${formatLira(laborCost)} gerekiyor.`);
        return current;
      }
      const enginePart = ['engine', 'oil', 'radiator', 'transmission'].includes(part);
      const updatedCar: Vehicle = {
        ...car,
        condition:
          part === 'body'
            ? 100
            : Math.min(100, car.condition + (100 - health) * 0.18),
        engine: enginePart
          ? Math.min(100, car.engine + Math.max(8, (100 - health) * 0.45))
          : car.engine,
        repairCost: (car.repairCost ?? 0) + specification.price + laborCost,
        partHealth: {
          ...car.partHealth,
          [part]: 100,
        } as Vehicle['partHealth'],
      };
      setNotice(
        `${car.name}: ${specification.name} onarıldı. ${formatLira(laborCost)} işçilik ödendi.`,
      );
      return {
        ...current,
        money: current.money - laborCost,
        partsInventory: {
          ...current.partsInventory,
          [part]: Math.max(0, current.partsInventory[part] - 1),
        },
        ownedCars: current.ownedCars.map((item) =>
          item.id === id ? updatedCar : item,
        ),
      };
    });
  };

  const refuel = () => {
    setSave((current) => {
      const car =
        current.ownedCars.find((item) => item.id === current.activeVehicleId) ??
        current.ownedCars[0];
      if (!car) {
        setNotice('Yakıt almak için önce bir aracın olmalı.');
        return current;
      }
      if (car.fuel >= 100) {
        setNotice('Depo zaten dolu.');
        return current;
      }
      const cost = Math.ceil((100 - car.fuel) * 42);
      if (current.money < cost) {
        setNotice(`Depoyu doldurmak için ${formatLira(cost)} gerekiyor.`);
        return current;
      }
      setNotice(`Depo dolduruldu. ${formatLira(cost)} ödendi.`);
      return {
        ...current,
        money: current.money - cost,
        ownedCars: current.ownedCars.map((item) =>
          item.id === car.id ? { ...item, fuel: 100 } : item,
        ),
      };
    });
  };

  /** Live pump: each chunk is paid as it flows. Returns the % actually added. */
  const buyFuelChunk = (percent: number) => {
    setSave((current) => {
      const car = current.ownedCars.find((item) => item.id === current.activeVehicleId) ?? current.ownedCars[0];
      if (!car) return current;
      const affordable = Math.floor(current.money / FUEL_PRICE_PER_PERCENT * 100) / 100;
      const added = Math.max(0, Math.min(percent, 100 - car.fuel, affordable));
      if (added <= 0) return current;
      const cost = Math.round(added * FUEL_PRICE_PER_PERCENT);
      return {
        ...current,
        money: current.money - cost,
        ownedCars: current.ownedCars.map((item) =>
          item.id === car.id ? { ...item, fuel: Math.min(100, item.fuel + added) } : item,
        ),
      };
    });
  };

  const washActiveCar = () => {
    setSave((current) => {
      const car = current.ownedCars.find((item) => item.id === current.activeVehicleId) ?? current.ownedCars[0];
      if (!car) return current;
      if (current.money < WASH_PRICE) {
        setNotice(`Yıkama için ${formatLira(WASH_PRICE)} gerekiyor.`);
        return current;
      }
      setNotice(`${car.name} yıkandı. ${formatLira(WASH_PRICE)} ödendi.`);
      return {
        ...current,
        money: current.money - WASH_PRICE,
        ownedCars: current.ownedCars.map((item) => item.id === car.id ? { ...item, cleanliness: 100 } : item),
      };
    });
  };

  const expandGallery = () => {
    setSave((current) => {
      if (current.galleryLevel >= 3) {
        setNotice('Galeri en üst kapasiteye ulaştı.');
        return current;
      }
      const cost = GALLERY_EXPANSION_COST[current.galleryLevel];
      if (current.money < cost) {
        setNotice(`Galeri alanını büyütmek için ${formatLira(cost)} gerekiyor.`);
        return current;
      }
      setNotice(`Galeri ${current.galleryLevel + 1}. seviyeye yükseltildi.`);
      return {
        ...current,
        money: current.money - cost,
        galleryLevel: current.galleryLevel + 1,
      };
    });
  };

  const hireEmployee = (role: StaffRole) => {
    const roleLimits: Record<StaffRole, number> = {
      sales: 5,
      mechanic: 5,
      manager: 2,
    };
    setSave((current) => {
      if (current.employees[role] >= roleLimits[role]) {
        setNotice('Bu görev için çalışan kapasitesi dolu.');
        return current;
      }
      const cost = STAFF_HIRE_COST[role];
      if (current.money < cost) {
        setNotice(`İşe alım için ${formatLira(cost)} gerekiyor.`);
        return current;
      }
      setNotice(`${role === 'sales' ? 'Satış danışmanı' : role === 'mechanic' ? 'Usta' : 'Yönetici'} işe alındı.`);
      return {
        ...current,
        money: current.money - cost,
        employees: {
          ...current.employees,
          [role]: current.employees[role] + 1,
        },
      };
    });
  };

  const useFuel = (amount: number) => {
    const safeAmount = Math.max(0, amount);
    setSave((current) => ({
      ...current,
      ownedCars: current.ownedCars.map((car, index) =>
        car.id === current.activeVehicleId || (index === 0 && !current.activeVehicleId)
          ? {
              ...car,
              fuel: Math.max(0, car.fuel - safeAmount),
              km: car.km + Math.round(safeAmount * 5),
              cleanliness: Math.max(0, (car.cleanliness ?? 100) - safeAmount * 1.1),
              partHealth: {
                ...car.partHealth,
                oil: Math.max(0, (car.partHealth?.oil ?? 100) - safeAmount * 0.22),
                tires: Math.max(0, (car.partHealth?.tires ?? 100) - safeAmount * 0.035),
              } as Vehicle['partHealth'],
            }
          : car,
      ),
    }));
  };

  const nextDay = () => {
    setSave((current) => {
      const { rent, wages, income: dailyCustomerIncome, net } = getDailyLedger(
        current.galleryLevel,
        current.employees,
      );
      const nextDayNumber = current.day + 1;
      const eligibleSales = current.ownedCars.flatMap((car) => {
        const askingPrice = current.listings[car.id];
        if (askingPrice === undefined || askingPrice > getVehicleValue(car) * 1.15) {
          return [];
        }
        return [{ car, salePrice: askingPrice }];
      });
      const completedSales = eligibleSales.slice(
        0,
        Math.max(0, current.ownedCars.length - 1),
      );
      const salesRevenue = completedSales.reduce(
        (total, sale) =>
          total + sale.salePrice - Math.round(sale.salePrice * 0.04),
        0,
      );
      if (current.money + net + salesRevenue < 0) {
        setNotice('Yeni güne geçmek için kira ve maaşları karşılayacak bakiye gerekli.');
        return current;
      }
      const saleRecords = completedSales.map(({ car, salePrice }, index) => ({
        id: `${car.id}-${nextDayNumber}-${current.history.length + index}`,
        vehicleName: car.name,
        price: salePrice,
        commission: Math.round(salePrice * 0.04),
        purchasePrice: car.price,
        repairCost: car.repairCost ?? 0,
        upgradeCost: car.modValue ?? 0,
        profit:
          salePrice -
          Math.round(salePrice * 0.04) -
          car.price -
          (car.repairCost ?? 0) -
          (car.modValue ?? 0),
        day: nextDayNumber,
      }));
      const newProfit =
        current.totalProfit +
        saleRecords.reduce((total, sale) => total + sale.profit, 0);
      const completedIds = new Set(completedSales.map(({ car }) => car.id));
      const listings = Object.fromEntries(
        Object.entries(current.listings).filter(([id]) => !completedIds.has(id)),
      );
      const returnedToMarket = completedSales.map(({ car, salePrice }, index) => {
        const catalogModel =
          MARKET_STOCK.find((model) => model.name === car.name) ?? STARTER_CAR;
        return normalizeVehicle({
          ...catalogModel,
          id: `market-${nextDayNumber}-${index}-${car.id}`,
          price: Math.max(1, Math.round(salePrice * 1.04)),
          year: car.year,
          km: car.km + 500,
          color: car.color,
          condition: car.condition,
          engine: car.engine,
          fuel: Math.max(0, car.fuel - 3),
          repairCost: 0,
        });
      });
      const unsoldCount =
        Object.keys(current.listings).length - completedSales.length;
      const summary = [
        `Gün ${nextDayNumber}`,
        `müşteri geliri ${formatLira(dailyCustomerIncome)}`,
        `kira ve maaş ${formatLira(rent + wages)}`,
      ];
      if (saleRecords.length) {
        summary.push(`${saleRecords.length} araç satıldı: ${formatLira(salesRevenue)}`);
      }
      if (unsoldCount) summary.push(`${unsoldCount} ilan beklemede`);
      setNotice(`${summary.join(' · ')}.`);
      return {
        ...current,
        day: nextDayNumber,
        money: current.money + net + salesRevenue,
        ownedCars: current.ownedCars.filter((car) => !completedIds.has(car.id)),
        activeVehicleId: completedIds.has(current.activeVehicleId)
          ? current.ownedCars.find((car) => !completedIds.has(car.id))?.id ?? ''
          : current.activeVehicleId,
        listings,
        marketCars: [...current.marketCars, ...returnedToMarket],
        history: [...saleRecords, ...current.history],
        totalProfit: newProfit,
        level: Math.max(
          current.level,
          1 + Math.floor(Math.max(0, newProfit) / 500_000),
        ),
      };
    });
  };

  const saveNow = () => {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(save));
      setSaveWarning(false);
      setNotice('Oyunun bu cihaza kaydedildi.');
    } catch {
      setNotice('Kayıt başarısız. Cihazında depolama alanını kontrol et.');
    }
  };

  const startNewGame = () => {
    if (
      (hasExistingSave || saveWarning) &&
      !window.confirm(
        userId && readJournal(userId)
          ? 'Yeni bir çevrimdışı oyun başlatılsın mı? Hesabındaki bulut kaydı silinmez; yeni yerel oyun otomatik olarak buluta gönderilmez.'
          : 'Mevcut yerel kayıt silinip yeni oyun başlatılsın mı? Bu işlem geri alınamaz.',
      )
    ) {
      return;
    }
    if (userId && readJournal(userId)) {
      localStorage.setItem(`drivex-local-only:${userId}`, '1');
      setLocalOnly(true);
    }
    const freshSave = makeNewGame();
    setSave(freshSave);
    setHasExistingSave(true);
    setSaveWarning(false);
    setScreen('drive');
    setPaused(false);
    setSpeed(0);
    setThrottle(false);
    setNotice(`Yeni oyun başladı. Başlangıç bakiyen ${formatLira(freshSave.money)}.`);
  };

  const navigate = (target: GameScreen) => {
    setScreen(target);
    setPaused(false);
    if (target !== 'drive') {
      setSpeed(0);
      setThrottle(false);
    }
  };

  const vehicleValue = getVehicleValue(vehicle);
  const hasSave = typeof localStorage !== 'undefined';

  return (
    <main className="game-app">
      <GameHud
        multiplayerControl={multiplayer.control}
        accountControl={
          <CloudAccountControl
            ref={cloudAccountRef}
            save={save}
            localOnly={localOnly}
            onPlayerListingIds={updatePlayerListingIds}
            onResumeCloud={() => {
              if (userId) localStorage.removeItem(`drivex-local-only:${userId}`);
              setLocalOnly(false);
            }}
            onApplyCloudSave={(remoteSave) => {
              const validated = validateSave(remoteSave);
              if (!validated) {
                setNotice('Bulut kaydı doğrulanamadı; bu cihazdaki ilerleme korunuyor.');
                return false;
              }
              setSave(validated);
              setHasExistingSave(true);
              setNotice('Bulut kaydı güncellendi.');
              return true;
            }}
          />
        }
        screen={screen}
        money={save.money}
        day={save.day}
        speed={speed}
        throttle={throttle}
        fuel={vehicle.fuel}
        condition={vehicle.condition}
        vehicleName={vehicle.name}
        activeVehicleId={vehicle.id}
        ownedCars={save.ownedCars}
        playerListedVehicleIds={playerListedVehicleIds}
        marketCars={save.marketCars}
        onNavigate={navigate}
        onBuy={buyCar}
        onNegotiate={negotiateCar}
        onSell={sellCar}
        onCancelListing={cancelListing}
        onSelectVehicle={selectVehicle}
        listings={save.listings}
        history={save.history}
        totalProfit={save.totalProfit}
        level={save.level}
        galleryLevel={save.galleryLevel}
        employees={save.employees}
        onExpandGallery={expandGallery}
        onHireEmployee={hireEmployee}
        onRepairPart={repairPart}
        onBuyPart={buyPart}
        partsInventory={save.partsInventory}
        onPaint={paintCar}
        onUpgrade={upgradeCar}
        onCosmetic={modifyCosmetic}
        worldPreferences={worldPreferences}
        onWorldPreferences={changeWorldPreferences}
        onRefuel={refuel}
        onNextDay={nextDay}
        onNewGame={startNewGame}
        onExit={() => setNotice('Oyundan çıkmak için tarayıcı sekmesini kapatabilirsin.')}
        onPause={() => {
          setPaused((value) => !value);
          setSpeed(0);
          setThrottle(false);
        }}
        hasExistingSave={hasExistingSave}
        paused={paused}
        onSave={saveNow}
      >
        <GameWorld
          multiplayer={multiplayer.bridge}
          characterId={profileQuery.data?.profile?.characterId ?? 'm08'}
          vehicle={vehicle}
          marketCars={save.marketCars}
          ownedCars={save.ownedCars}
          playerListedVehicleIds={playerListedVehicleIds}
          onPlayerListingIds={updatePlayerListingIds}
          listings={save.listings}
          worldParking={save.worldParking ?? {}}
          onPark={(id, pose) => setSave((current) => current.ownedCars.some((car) => car.id === id)
            ? { ...current, worldParking: { ...current.worldParking, [id]: pose } } : current)}
          onSelect={selectVehicle}
          onList={sellCar}
          onCancelListing={cancelListing}
          buyerOffers={Object.fromEntries(Object.keys(save.listings).map((id) => [id, buyerOffer(save, id)]))}
          onAcceptBuyer={(id, offer) => setSave((current) => {
            const next = acceptWorldBuyer(current, id, offer);
            setNotice(next === current ? 'Teklif artık geçerli değil.' : 'Araç satıldı. %4 komisyon düşülerek bakiye güncellendi.');
            return next;
          })}
          onNegotiate={negotiateCar}
          onBuy={buyCar}
          onPreparePlayerMarket={() => cloudAccountRef.current?.prepareForMarket() ?? Promise.resolve(null)}
          onApplyPlayerMarketSave={(remoteSave, revision) => {
            const validated = validateSave(remoteSave);
            if (!validated || !cloudAccountRef.current?.adoptMarketSave(validated, revision)) return false;
            setSave(validated);
            setNotice('Oyuncu pazarı işlemi bulut kaydına eşitlendi.');
            return true;
          }}
          onOpenMarket={() => navigate('market')}
          active={screen === 'drive' && !paused}
          day={save.day}
          preferences={worldPreferences}
          onSpeed={(value, inputThrottle = false) => {
            setSpeed(value);
            setThrottle(inputThrottle);
          }}
          onFuelUse={useFuel}
          money={save.money}
          onBuyFuel={buyFuelChunk}
          onWash={washActiveCar}
          onBuyShopItem={(id) => setSave((current) => {
            const result = buyFuelShopItem(current, id);
            setNotice(result.message);
            return result.save;
          })}
          onCrash={() => {
            updateVehicle(vehicle.id, (car) => ({
              ...car,
              condition: Math.max(0, car.condition - 2),
              partHealth: {
                ...car.partHealth,
                body: Math.max(0, (car.partHealth?.body ?? car.condition) - 5),
              } as Vehicle['partHealth'],
            }));
            setNotice('Çarpışma! Aracın kondisyonu düştü.');
          }}
        />
      </GameHud>
      {notice && (
        <div className="game-notice" role="status" data-testid="status-notice">
          {notice}
        </div>
      )}
      {saveWarning && (
        <div className="save-warning" role="alert" data-testid="status-save-warning">
          Kayıt dosyası okunamadı; güvenli bir yeni oyun başlatıldı.
          <button
            type="button"
            data-testid="button-dismiss-save-warning"
            onClick={() => setSaveWarning(false)}
          >
            Kapat
          </button>
        </div>
      )}
      <span className="sr-only" data-testid="status-storage">
        {hasSave
        ? 'Kayıt bu cihazda da tutulur; hesabınla buluta aktarabilirsin.'
          : 'Bu tarayıcı yerel kayıt desteği sağlamıyor.'}
      </span>
      <span className="sr-only" data-testid="text-vehicle-value">
        Tahmini araç değeri {formatLira(vehicleValue)}
      </span>
    </main>
  );
}

const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
const clerkPubKey = publishableKeyFromHost(
  window.location.hostname,
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
);
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;

function stripBase(path: string) {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || '/'
    : path;
}

const clerkAppearance = {
  theme: shadcn,
  cssLayerName: 'clerk',
  options: {
    logoPlacement: 'inside' as const,
    logoLinkUrl: basePath || '/',
    logoImageUrl: `${window.location.origin}${basePath}/logo.svg`,
  },
  variables: {
    colorPrimary: '#31544a',
    colorForeground: '#263c36',
    colorMutedForeground: '#697a70',
    colorDanger: '#a34435',
    colorBackground: '#fbfcf7',
    colorInput: '#ffffff',
    colorInputForeground: '#263c36',
    colorNeutral: '#263c36',
    fontFamily: 'Barlow, sans-serif',
    borderRadius: '3px',
  },
  elements: {
    rootBox: 'w-full flex justify-center',
    cardBox: 'bg-[#fbfcf7] rounded-sm w-[440px] max-w-full overflow-hidden',
    card: '!shadow-none !border-0 !bg-transparent !rounded-none',
    footer: '!shadow-none !border-0 !bg-transparent !rounded-none',
    headerTitle: 'text-[#263c36]',
    headerSubtitle: 'text-[#697a70]',
    socialButtonsBlockButtonText: 'text-[#263c36]',
    formFieldLabel: 'text-[#40594d]',
    footerActionLink: 'text-[#31544a]',
    footerActionText: 'text-[#697a70]',
    dividerText: 'text-[#697a70]',
    formButtonPrimary: 'bg-[#31544a] text-white hover:bg-[#254239]',
    formFieldInput: 'bg-white text-[#263c36]',
  },
};

function SignInPage() {
  return (
    <div className="clerk-page">
      <SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} />
    </div>
  );
}

function SignUpPage() {
  return (
    <div className="clerk-page">
      <SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} />
    </div>
  );
}

function PlayerQueries() {
  const [client] = useState(() => new QueryClient());
  useEffect(() => () => client.clear(), [client]);
  return (
    <QueryClientProvider client={client}>
      <Switch>
        <Route path="/" component={GameHome} />
        <Route path="/sign-in/*?" component={SignInPage} />
        <Route path="/sign-up/*?" component={SignUpPage} />
      </Switch>
    </QueryClientProvider>
  );
}

function AccountQueryScope() {
  const { userId } = useAuth();
  // A fresh cache per identity avoids clearing queries while their new
  // observers are mounting during Clerk's sign-in notification.
  return <PlayerQueries key={userId ?? 'guest'} />;
}

function ClerkProviderWithRoutes() {
  const [, setLocation] = useLocation();
  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      appearance={clerkAppearance}
      localization={trTR}
      signInUrl={`${basePath}/sign-in`}
      signUpUrl={`${basePath}/sign-up`}
      routerPush={(to) => setLocation(stripBase(to))}
      routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
    >
      <AccountQueryScope />
    </ClerkProvider>
  );
}

function GameHome() {
  const { userId, isLoaded } = useAuth();
  if (!isLoaded) return <div className="auth-page" role="status">Oyun hesabı hazırlanıyor…</div>;
  return <GameApp key={userId ?? 'guest'} />;
}

export default function App() {
  return (
    <WouterRouter base={basePath}>
      <ClerkProviderWithRoutes />
    </WouterRouter>
  );
}
