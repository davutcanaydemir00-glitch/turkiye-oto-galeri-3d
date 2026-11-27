import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import {
  ArrowUpRight,
  Banknote,
  BriefcaseBusiness,
  CalendarDays,
  CarFront,
  Check,
  ChevronRight,
  CircleGauge,
  ClipboardList,
  Clock3,
  Fuel,
  Gauge,
  House,
  LogOut,
  Map,
  MapPin,
  Pause,
  Paintbrush,
  Play,
  RotateCcw,
  Save,
  Search,
  Settings,
  Shield,
  Sparkles,
  Store,
  TrendingUp,
  Warehouse,
  Wrench,
} from 'lucide-react';
import {
  formatLira,
  getDailyLedger,
  getVehicleValue,
  DEFAULT_VISUAL_PROFILE,
  GALLERY_EXPANSION_COST,
  galleryCapacity,
  REPAIR_PARTS,
  STAFF_HIRE_COST,
  STAFF_ROLES,
  UPGRADE_BASE_COST,
} from '@/game/types';
import type {
  NegotiationResult,
  RepairPart,
  SaleRecord,
  StaffRole,
  UpgradeKind,
  VehicleClass,
  VehicleVisualProfile,
} from '@/game/types';
import './game-hud.css';
import VehiclePreview from './VehiclePreview';
import { getFleetProfileLabel } from '@/game/fleetAssets';
import type { WorldPreferences, WorldRegion, WeatherMode, GraphicsQuality } from '@/game/worldPreferences';
import { getEngineTelemetry } from '@/game/vehicleDynamics';

type Screen =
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

type Vehicle = {
  id: string;
  name: string;
  category: string;
  visualProfile?: VehicleVisualProfile;
  price: number;
  year: number;
  km: number;
  color: string;
  condition: number;
  fuel: number;
  engine: number;
  repairCost?: number;
  modValue?: number;
  topSpeed: number;
  acceleration: number;
  engineUpgrade?: number;
  tiresUpgrade?: number;
  brakesUpgrade?: number;
  suspensionUpgrade?: number;
  partHealth?: Record<RepairPart, number>;
  cosmetics?: { wheelStyle?: 'alloy' | 'sport' | 'offroad'; spoiler?: 'none' | 'touring' | 'track'; bodyKit?: 'none' | 'street' | 'track' };
};

type GameHudProps = {
  accountControl?: ReactNode;
  multiplayerControl?: ReactNode;
  screen: Screen;
  money: number;
  day: number;
  speed: number;
  throttle: boolean;
  fuel: number;
  condition: number;
  vehicleName: string;
  activeVehicleId: string;
  ownedCars: Vehicle[];
  playerListedVehicleIds: string[];
  marketCars: Vehicle[];
  listings: Record<string, number>;
  history: SaleRecord[];
  totalProfit: number;
  level: number;
  partsInventory: Record<RepairPart, number>;
  galleryLevel: number;
  employees: Record<StaffRole, number>;
  onNavigate: (screen: Screen) => void;
  onBuy: (id: string, price?: number) => void;
  onNegotiate: (id: string, offer: number) => NegotiationResult;
  onSell: (id: string, price: number) => void;
  onCancelListing: (id: string) => void;
  onSelectVehicle: (id: string) => void;
  onRepairPart: (id: string, part: RepairPart) => void;
  onBuyPart: (part: RepairPart) => void;
  onExpandGallery: () => void;
  onHireEmployee: (role: StaffRole) => void;
  onPaint: (id: string, color: string) => void;
  onUpgrade: (id: string, kind: UpgradeKind) => void;
  onCosmetic: (id: string, key: 'wheelStyle' | 'spoiler' | 'bodyKit', value: 'alloy' | 'sport' | 'offroad' | 'none' | 'touring' | 'track' | 'street') => void;
  worldPreferences: WorldPreferences;
  onWorldPreferences: (update: Partial<WorldPreferences>) => void;
  onRefuel: () => void;
  onNextDay: () => void;
  onNewGame: () => void;
  onExit: () => void;
  onPause: () => void;
  hasExistingSave: boolean;
  paused: boolean;
  onSave: () => void;
  children: ReactNode;
};

const navigation: { id: Screen; label: string; icon: typeof CarFront }[] = [
  { id: 'menu', label: 'Ana Menü', icon: House },
  { id: 'drive', label: 'Sürüş', icon: CarFront },
  { id: 'market', label: 'Pazar', icon: Store },
  { id: 'garage', label: 'Garaj', icon: Warehouse },
  { id: 'service', label: 'Servis', icon: Wrench },
  { id: 'parts', label: 'Parça', icon: Store },
  { id: 'customize', label: 'Modifiye', icon: Paintbrush },
  { id: 'business', label: 'İşletme', icon: BriefcaseBusiness },
  { id: 'map', label: 'Harita', icon: Map },
  { id: 'stats', label: 'İstatistik', icon: TrendingUp },
  { id: 'settings', label: 'Ayarlar', icon: Settings },
];

const screenTitles: Record<Screen, { eyebrow: string; title: string; detail: string }> = {
  menu: { eyebrow: 'DRIVEX', title: 'Yolculuğa hazır.', detail: 'Bir şehir, bir garaj ve senin kuracağın bir hikâye.' },
  drive: { eyebrow: 'İSTANBUL · SERBEST SÜRÜŞ', title: 'Yola çık.', detail: 'Şehrin ritmi senin ellerinde.' },
  market: { eyebrow: 'ARAÇ PAZARI', title: 'Fırsatı yakala.', detail: 'Galerine değer katacak araçları keşfet.' },
  garage: { eyebrow: 'ARAÇ ENVANTERİ', title: 'Garajın.', detail: 'Araçlarını yönet, doğru fiyata ilana koy.' },
  service: { eyebrow: 'USTA İŞİ', title: 'Bakım zamanı.', detail: 'Aracını hazırla, yola güvenle devam et.' },
  parts: { eyebrow: 'YEDEK PARÇA TEDARİĞİ', title: 'Doğru parça.', detail: 'Stok durumunu gör, onarımlar için gerekli parçaları al.' },
  customize: { eyebrow: 'KİŞİSELLEŞTİRME', title: 'Tarzını yansıt.', detail: 'Yeni bir renk, yeni bir başlangıç.' },
  business: { eyebrow: 'GALERİ YÖNETİMİ', title: 'İşin başında.', detail: 'Pazar hareketleniyor. Takvimi ilerlet.' },
  map: { eyebrow: 'ŞEHİR REHBERİ', title: 'İstanbul seni bekliyor.', detail: 'Sokaklar, pazarlar ve yeni rotalar.' },
  stats: { eyebrow: 'YOL GÜNLÜĞÜ', title: 'İlerleyişin.', detail: 'Her karar, galerinin hikâyesini yazıyor.' },
  settings: { eyebrow: 'OYUN MENÜSÜ', title: 'Kontrol sende.', detail: 'Kaydını güvenceye al, tercihlerini düzenle.' },
};

const paintOptions = [
  { name: 'Kıyı turkuazı', value: '#67c7b2' },
  { name: 'Mercan kırmızısı', value: '#df6b57' },
  { name: 'Gece laciverti', value: '#35485e' },
  { name: 'Kum beji', value: '#c5a67d' },
  { name: 'Fildişi', value: '#e8e1d0' },
  { name: 'Grafit', value: '#555a5d' },
];

const upgradeOptions: {
  id: UpgradeKind;
  title: string;
  detail: string;
  levelKey: 'engineUpgrade' | 'tiresUpgrade' | 'brakesUpgrade' | 'suspensionUpgrade';
}[] = [
  { id: 'engine', title: 'Motor performansı', detail: 'Hızlanma ve azami hız', levelKey: 'engineUpgrade' },
  { id: 'tires', title: 'Lastik ve jant', detail: 'Direksiyon tutuşu', levelKey: 'tiresUpgrade' },
  { id: 'brakes', title: 'Fren sistemi', detail: 'Daha kısa fren mesafesi', levelKey: 'brakesUpgrade' },
  { id: 'suspension', title: 'Süspansiyon', detail: 'Daha dengeli sürüş', levelKey: 'suspensionUpgrade' },
];

const moneyText = (value: number) =>
  new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(value);

function ConditionMeter({ value, label = 'Durum' }: { value: number; label?: string }) {
  const safeValue = Math.max(0, Math.min(100, value));
  return (
    <div className="hud-meter" data-testid={`status-${label.toLowerCase()}-${safeValue}`}>
      <div className="hud-meter-label"><span>{label}</span><strong>{safeValue}%</strong></div>
      <div className="hud-meter-track"><i style={{ width: `${safeValue}%` }} /></div>
    </div>
  );
}

function VehicleCard({
  vehicle,
  action,
  actionLabel,
  actionIcon,
  testPrefix,
  children,
}: {
  vehicle: Vehicle;
  action?: () => void;
  actionLabel?: string;
  actionIcon?: ReactNode;
  testPrefix: string;
  children?: ReactNode;
}) {
  return (
    <article className="vehicle-card" data-testid={`card-${testPrefix}-${vehicle.id}`}>
      <div className="vehicle-card-art">
        <div className="vehicle-art-grid" />
        <span className="vehicle-category">{vehicle.category}</span>
        <VehiclePreview category={vehicle.category} visualProfile={vehicle.visualProfile} color={vehicle.color} label={vehicle.name} id={vehicle.id} cosmetics={vehicle.cosmetics} />
        <div className="vehicle-color-chip" style={{ backgroundColor: vehicle.color }} />
      </div>
      <div className="vehicle-card-body">
        <div className="vehicle-card-heading">
          <div><span className="vehicle-year">{vehicle.year} MODEL</span><h3>{vehicle.name}</h3></div>
          <span className={`condition-tag ${vehicle.condition < 55 ? 'condition-low' : ''}`}>{vehicle.condition}%</span>
        </div>
        <div className="vehicle-facts">
          <span><Gauge size={14} /> {moneyText(vehicle.km)} km</span>
          <span><Fuel size={14} /> %{vehicle.fuel}</span>
        </div>
        <div className="vehicle-profile-label">{getFleetProfileLabel(vehicle.visualProfile ?? DEFAULT_VISUAL_PROFILE[vehicle.category as VehicleClass])}</div>
        {children}
        <div className="vehicle-card-footer">
          <div><small>İstenen fiyat</small><strong>{moneyText(vehicle.price)} <em>₺</em></strong></div>
          {action && actionLabel && (
            <button className="button button-primary button-small" onClick={action} data-testid={`button-${testPrefix}-${vehicle.id}`}>
              {actionIcon}{actionLabel}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

export default function GameHud({
  accountControl,
  multiplayerControl,
  screen,
  money,
  day,
  speed,
  throttle,
  fuel,
  condition,
  vehicleName,
  activeVehicleId,
  ownedCars,
  playerListedVehicleIds,
  marketCars,
  listings,
  history,
  totalProfit,
  level,
  partsInventory,
  galleryLevel,
  employees,
  onNavigate,
  onBuy,
  onNegotiate,
  onSell,
  onCancelListing,
  onSelectVehicle,
  onRepairPart,
  onBuyPart,
  onExpandGallery,
  onHireEmployee,
  onPaint,
  onUpgrade,
  onCosmetic,
  worldPreferences,
  onWorldPreferences,
  onRefuel,
  onNextDay,
  onNewGame,
  onExit,
  onPause,
  hasExistingSave,
  paused,
  onSave,
  children,
}: GameHudProps) {
  const [selectedCarId, setSelectedCarId] = useState(activeVehicleId);
  const [sellPrices, setSellPrices] = useState<Record<string, string>>({});
  const [selectedColor, setSelectedColor] = useState(paintOptions[0].value);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | VehicleClass>('all');
  const [negotiatingCarId, setNegotiatingCarId] = useState('');
  const [offerValue, setOfferValue] = useState('');
  const [offerResult, setOfferResult] = useState<NegotiationResult | null>(null);
  const selectedCar = ownedCars.find((car) => car.id === selectedCarId) ?? ownedCars[0];
  const negotiatingCar = marketCars.find((car) => car.id === negotiatingCarId);
  const regionNames: Record<WorldRegion, string> = { city: 'İstanbul · Şehir', village: 'Safranbolu · Köy', mountain: 'Kaçkarlar · Dağ yolu', highway: 'Anadolu · Otoyol' };
  const weatherNames: Record<WeatherMode, string> = { clear: 'Açık', cloudy: 'Bulutlu', rain: 'Yağmur', fog: 'Sis' };
  const title = screen === 'drive'
    ? { eyebrow: `${regionNames[worldPreferences.region]} · ${weatherNames[worldPreferences.weather]}`, title: 'Yola çık.', detail: 'Bölge, yol yüzeyi ve hava koşulları sürüş hissini değiştirir.' }
    : screen === 'map'
      ? { eyebrow: 'BÖLGE SEÇİMİ · DÖRT AYRI SÜRÜŞ SAHNESİ', title: 'Rotanı seç.', detail: 'Şehir, köy, dağ geçidi ve otoyol arasında istediğin an geç.' }
      : screenTitles[screen];
  const filteredCars = useMemo(
    () => marketCars.filter((car) =>
      car.name.toLocaleLowerCase('tr-TR').includes(search.toLocaleLowerCase('tr-TR')) &&
      (categoryFilter === 'all' || car.category === categoryFilter)),
    [marketCars, search, categoryFilter],
  );
  const totalWorth = ownedCars.reduce((sum, car) => sum + getVehicleValue(car), 0);
  const dailyLedger = getDailyLedger(galleryLevel, employees);
  const staffLimits: Record<StaffRole, number> = { sales: 5, mechanic: 5, manager: 2 };
  const drivingCar = ownedCars.find((car) => car.id === activeVehicleId) ?? selectedCar;
  const engineTelemetry = drivingCar
    ? getEngineTelemetry(drivingCar as Parameters<typeof getEngineTelemetry>[0], speed, throttle)
    : { rpm: 0, gear: 0 };
  const rpm = engineTelemetry.rpm;
  const gear = engineTelemetry.gear < 0 ? 'R' : engineTelemetry.gear === 0 ? 'N' : String(engineTelemetry.gear);

  useEffect(() => {
    setSelectedCarId(activeVehicleId);
  }, [activeVehicleId]);

  return (
    <div className={`game-hud ${screen === 'drive' ? 'game-hud-drive' : ''}`} data-testid="game-hud">
      <aside className="hud-sidebar">
        <button className="brand-lockup" onClick={() => onNavigate('drive')} data-testid="button-navigate-drive" aria-label="Sürüş ekranına git">
          <span className="brand-mark"><CarFront size={23} /></span>
          <span className="brand-copy"><strong>DRIVE<span>X</span></strong><small>OTO GALERİ · SİMÜLASYON</small></span>
        </button>
        <div className="sidebar-caption">OYUN MENÜSÜ</div>
        <nav className="hud-nav" aria-label="Oyun menüsü">
          {navigation.map(({ id, label, icon: Icon }, index) => (
            <button
              key={id}
              className={`nav-link ${screen === id ? 'nav-link-active' : ''}`}
              onClick={() => onNavigate(id)}
              data-testid={`button-navigate-${id}`}
            >
              <span className="nav-index">{String(index + 1).padStart(2, '0')}</span>
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
              {screen === id && <span className="nav-active-mark" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="side-weather"><span className="live-dot" /> {regionNames[worldPreferences.region]} <span>·</span> {weatherNames[worldPreferences.weather].toLocaleUpperCase('tr-TR')}</div>
          <div className="sidebar-hint"><span>OYUN GÜNÜ</span><strong>{String(day).padStart(2, '0')}</strong></div>
        </div>
      </aside>

      <div className="hud-main">
        <header className="hud-topbar">
          <div className="mobile-brand"><CarFront size={19} /><strong>DRIVEX</strong></div>
          <div className="topbar-location"><MapPin size={15} /><span>{regionNames[worldPreferences.region]}, Türkiye</span><i /></div>
          <div className="topbar-meta">
            <div className="topbar-stat"><CalendarDays size={16} /><span>GÜN <strong>{day}</strong></span></div>
            <div className="topbar-stat topbar-cash"><Banknote size={17} /><span><strong>{moneyText(money)} ₺</strong></span></div>
          </div>
          {(multiplayerControl || accountControl) && <div className="topbar-tools">{multiplayerControl}{accountControl}</div>}
        </header>

        <main className={`screen-content screen-${screen}`} data-testid={`screen-${screen}`}>
          <div className="page-heading">
            <div><div className="eyebrow"><span />{title.eyebrow}</div><h1>{title.title}</h1><p>{title.detail}</p></div>
            {screen !== 'drive' && <div className="heading-day"><CalendarDays size={15} /><span>GÜN {String(day).padStart(2, '0')}</span></div>}
          </div>

          {screen === 'menu' && (
            <section className="main-menu-panel" data-testid="main-menu">
              <div className="menu-copy">
                <span className="section-kicker">İSTANBUL · GALERİ YÖNETİMİ · SERBEST SÜRÜŞ</span>
                <h2>Her yol bir fırsat.</h2>
                <p>Şehri keşfet, araçları alıp sat ve kendi oto galerini büyüt.</p>
                <div className="menu-actions">
                  <button className="button button-primary" onClick={() => onNavigate('drive')} data-testid="button-continue-game" disabled={!hasExistingSave}><Play size={16} /> Devam et</button>
                  <button className="button button-outline" onClick={onNewGame} data-testid="button-menu-new-game"><RotateCcw size={16} /> Yeni oyun</button>
                  <button className="button button-outline" onClick={() => onNavigate('settings')} data-testid="button-menu-settings"><Settings size={16} /> Ayarlar</button>
                  <button className="button button-quiet" onClick={onExit} data-testid="button-exit-game"><LogOut size={15} /> Çıkış</button>
                </div>
                <div className="menu-local-note"><Save size={14} /> Kayıt bu cihazda da tutulur. Hesabını bağlayarak buluta aktar.</div>
              </div>
              <div className="menu-stat-grid">
                <div><span>MEVCUT GÜN</span><strong>{String(day).padStart(2, '0')}</strong></div>
                <div><span>GALERİ BAKİYESİ</span><strong>{moneyText(money)} ₺</strong></div>
                <div><span>GARAJDAKİ ARAÇ</span><strong>{ownedCars.length}</strong></div>
              </div>
            </section>
          )}

          {screen === 'drive' && (
            <section className="drive-layout">
              <div className="drive-scene" data-testid="world-scene">
                <div className="scene-skyline"><span>{worldPreferences.region === 'city' ? 'GALATA' : worldPreferences.region === 'village' ? 'SAFRANBOLU' : worldPreferences.region === 'mountain' ? 'KAÇKARLAR' : 'ANADOLU'}</span><span>{regionNames[worldPreferences.region].toLocaleUpperCase('tr-TR')}</span></div>
                <div className="scene-vignette" />
                <div className="scene-content">{children}</div>
                <div className="scene-topline"><span className="scene-live"><i /> CANLI SÜRÜŞ</span><span>{weatherNames[worldPreferences.weather].toLocaleUpperCase('tr-TR')} · GÖRSEL ZAMAN AKIYOR</span></div>
                <button className="game-pause-button" onClick={onPause} data-testid="button-pause-game" aria-label={paused ? 'Oyuna devam et' : 'Oyunu duraklat'}>{paused ? <Play size={15} /> : <Pause size={15} />}</button>
                {paused && <div className="game-pause-overlay" data-testid="game-pause-overlay"><span className="section-kicker">OYUN DURAKLATILDI</span><strong>Mola ver.</strong><button className="button button-primary" onClick={onPause} data-testid="button-resume-game"><Play size={15} /> Devam et</button><button className="button button-outline" onClick={() => onNavigate('menu')} data-testid="button-pause-menu"><House size={15} /> Ana menü</button></div>}
                <div className="drive-car-label"><span className="drive-car-icon"><CarFront size={19} /></span><span><small>AKTİF ARAÇ</small><strong>{vehicleName}</strong></span></div>
                <div className="speedometer">
                  <div className="speed-ring"><div><strong>{Math.round(speed)}</strong><span>KM/SA</span></div></div>
                  <div className="speed-fuel"><Fuel size={15} /><div><span>YAKIT</span><strong>%{Math.round(fuel)}</strong></div><i><b style={{ width: `${Math.max(0, Math.min(100, fuel))}%` }} /></i></div>
                </div>
                <div className="drive-engine-readout" aria-label={`Motor devri ${rpm} devir, vites ${gear}`}>
                  <span><small>DEVİR</small><b>{rpm.toLocaleString('tr-TR')} rpm</b></span>
                  <i />
                  <span><small>VİTES</small><b>{gear}</b></span>
                </div>
                <div className="drive-condition"><Shield size={15} /><span>ARAÇ DURUMU</span><strong>%{Math.round(condition)}</strong><div><i style={{ width: `${Math.max(0, Math.min(100, condition))}%` }} /></div></div>
                <div className="drive-controls"><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> SÜRÜŞ</span><span><kbd>SPACE</kbd> EL FRENİ</span></div>
              </div>
              <div className="drive-quickbar">
                <button className="quick-action" onClick={() => onNavigate('market')} data-testid="button-drive-market"><span><Store size={18} /></span><b>Pazara göz at</b><ChevronRight size={16} /></button>
                <button className="quick-action" onClick={() => onNavigate('garage')} data-testid="button-drive-garage"><span><Warehouse size={18} /></span><b>Garajını yönet</b><ChevronRight size={16} /></button>
                <button className="quick-action" onClick={() => onNavigate('map')} data-testid="button-drive-map"><span><Map size={18} /></span><b>Rotayı keşfet</b><ChevronRight size={16} /></button>
              </div>
            </section>
          )}

          {screen === 'market' && (
            <section className="market-layout">
              <div className="market-toolbar">
                 <div className="section-intro"><span className="section-kicker">BUGÜNÜN İLANLARI</span><h2>Doğru araç, doğru başlangıç.</h2><p>{filteredCars.length} ilan listeleniyor</p><small className="catalogue-scale-note">Gerçek GLB kaynakları · seçili araç modeline göre</small></div>
                <div className="market-search-controls">
                  <label className="search-field"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Marka veya model ara" data-testid="input-market-search" /><span>/</span></label>
                  <label className="select-label market-class-filter">SINIF
                    <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value as 'all' | VehicleClass)} data-testid="select-market-category">
                      <option value="all">Tüm sınıflar</option>
                      <option>Şehir otomobili</option><option>Sedan</option><option>Hatchback</option><option>SUV</option><option>Pickup</option><option>Spor otomobil</option><option>Lüks otomobil</option><option>Klasik</option><option>Hafif ticari</option><option>Performans</option>
                    </select>
                  </label>
                </div>
              </div>
              <div className="market-content">
                <div className="vehicle-grid">
                  {filteredCars.map((car) => (
                    <VehicleCard
                      key={car.id}
                      vehicle={car}
                      testPrefix="market"
                      action={() => {
                        setNegotiatingCarId(car.id);
                        setOfferValue(String(Math.round((car.price * 0.9) / 1_000) * 1_000));
                        setOfferResult(null);
                      }}
                      actionLabel="Pazarlık yap"
                      actionIcon={<ArrowUpRight size={15} />}
                    />
                  ))}
                  {filteredCars.length === 0 && <div className="empty-state"><Search size={22} /><strong>Bu arama için ilan yok.</strong><span>Başka bir marka veya model deneyin.</span></div>}
                </div>
                <aside className="market-aside">
                  <div className="aside-card market-tip"><span className="aside-icon"><Sparkles size={17} /></span><span className="section-kicker">GALERİ NOTU</span><h3>Fiyatı değil, hikâyesini de incele.</h3><p>Bakım durumu ve kilometre, doğru pazarlığın ilk adımı.</p><div className="tip-footer"><Shield size={15} /> Her ilan ayrı değerlendirilir</div></div>
                  <div className="aside-card balance-card"><span className="section-kicker">KULLANILABİLİR BAKİYE</span><strong>{moneyText(money)} <em>₺</em></strong><div className="balance-divider" /><span><CarFront size={15} /> Garajında {ownedCars.length} araç var</span></div>
                </aside>
              </div>
              {negotiatingCar && (
                <div className="deal-backdrop" role="presentation" onClick={() => setNegotiatingCarId('')}>
                  <section className="deal-dialog" role="dialog" aria-modal="true" aria-labelledby="deal-title" data-testid="vehicle-negotiation" onClick={(event) => event.stopPropagation()}>
                    <button className="deal-close" onClick={() => setNegotiatingCarId('')} aria-label="Pazarlığı kapat">×</button>
                    <span className="section-kicker">SATICIYLA PAZARLIK</span>
                    <h2 id="deal-title">{negotiatingCar.name}</h2>
                    <div className="deal-asking-price"><span>İlan fiyatı</span><strong>{moneyText(negotiatingCar.price)} ₺</strong></div>
                    <div className="deal-condition-report">
                      <span><small>Kaporta</small><b>%{negotiatingCar.condition}</b></span>
                      <span><small>Motor</small><b>%{negotiatingCar.engine}</b></span>
                      <span><small>Kilometre</small><b>{moneyText(negotiatingCar.km)} km</b></span>
                      <span><small>Yakıt</small><b>%{negotiatingCar.fuel}</b></span>
                    </div>
                    <label className="deal-offer-label">TEKLİFİN (₺)<input type="number" min="1" max={negotiatingCar.price} step="1000" value={offerValue} onChange={(event) => { setOfferValue(event.target.value); setOfferResult(null); }} data-testid="input-negotiation-offer" /></label>
                    {offerResult && <div className={`deal-response deal-response-${offerResult.outcome}`} role="status" data-testid="negotiation-result">{offerResult.message}</div>}
                    {offerResult && offerResult.outcome !== 'rejected' ? (
                      <button className="button button-primary deal-submit" onClick={() => { onBuy(negotiatingCar.id, offerResult.price); setNegotiatingCarId(''); }} data-testid="button-accept-deal">
                        <ArrowUpRight size={15} /> {offerResult.outcome === 'counter' ? 'Karşı teklifi kabul et' : 'Kabul edilen fiyatla al'} · {moneyText(offerResult.price)} ₺
                      </button>
                    ) : (
                      <button className="button button-primary deal-submit" onClick={() => setOfferResult(onNegotiate(negotiatingCar.id, Number(offerValue)))} data-testid="button-submit-offer">
                        <ArrowUpRight size={15} /> Teklif gönder
                      </button>
                    )}
                    <small className="deal-footnote">Satıcı teklifini kabul edebilir, reddedebilir veya karşı fiyat sunabilir.</small>
                  </section>
                </div>
              )}
            </section>
          )}

          {screen === 'garage' && (
            <section className="garage-layout">
              <div className="section-toolbar"><div><span className="section-kicker">SENİN FİLOLUN</span><h2>{ownedCars.length} araç garajda</h2></div><div className="worth-chip"><Banknote size={16} /><span>Yaklaşık değer</span><strong>{moneyText(totalWorth)} ₺</strong></div></div>
              <div className="garage-grid">
                {ownedCars.map((car) => (
                  <VehicleCard key={car.id} vehicle={car} testPrefix="garage">
                    <button
                      className={`vehicle-drive-select ${activeVehicleId === car.id ? 'vehicle-drive-selected' : ''}`}
                      onClick={() => onSelectVehicle(car.id)}
                      disabled={activeVehicleId === car.id || playerListedVehicleIds.includes(car.id)}
                      data-testid={`button-drive-vehicle-${car.id}`}
                    >
                      <CarFront size={14} />
                      {playerListedVehicleIds.includes(car.id)
                        ? 'Oyuncu pazarında ilanda'
                        : activeVehicleId === car.id ? 'Şu an kullanıyorsun' : 'Bu araca geç'}
                    </button>
                    <label className="price-input-label">İlan fiyatı <span>₺</span><input
                      type="number"
                      min="1"
                      disabled={listings[car.id] !== undefined || playerListedVehicleIds.includes(car.id)}
                      value={sellPrices[car.id] ?? String(getVehicleValue(car))}
                      onChange={(event) => setSellPrices((current) => ({ ...current, [car.id]: event.target.value }))}
                      data-testid={`input-sell-price-${car.id}`}
                    /></label>
                    <div className="garage-trade-summary" data-testid={`trade-summary-${car.id}`}>
                      <span><small>Alış maliyeti</small><b>{moneyText(car.price)} ₺</b></span>
                      <span><small>Tamir masrafı</small><b>{moneyText(car.repairCost ?? 0)} ₺</b></span>
                      <span><small>Modifiye masrafı</small><b>{moneyText(car.modValue ?? 0)} ₺</b></span>
                      <span className="trade-profit"><small>Beklenen net kâr · %4 komisyon sonrası</small><b>{formatLira(Number(sellPrices[car.id] ?? getVehicleValue(car)) * 0.96 - car.price - (car.repairCost ?? 0) - (car.modValue ?? 0))}</b></span>
                    </div>
                    {playerListedVehicleIds.includes(car.id) ? (
                      <div className="listed-status" data-testid={`status-player-listed-${car.id}`}>
                        Oyuncu pazarında ilanda · kaldırmak için bilgisayarı aç
                      </div>
                    ) : listings[car.id] !== undefined ? (
                      <button className="button button-outline list-button" onClick={() => onCancelListing(car.id)} data-testid={`button-cancel-listing-${car.id}`}><RotateCcw size={15} /> İlanı geri çek</button>
                    ) : (
                      <button className="button button-outline list-button" onClick={() => onSell(car.id, Number(sellPrices[car.id] ?? getVehicleValue(car)))} data-testid={`button-sell-${car.id}`}><ArrowUpRight size={15} /> Satışa ilan ver</button>
                    )}
                    {listings[car.id] !== undefined && <div className="listed-status" data-testid={`status-listed-${car.id}`}>Müşterilere açık · {formatLira(listings[car.id])}</div>}
                  </VehicleCard>
                ))}
                {ownedCars.length === 0 && <div className="empty-state"><Warehouse size={25} /><strong>Garajın şimdilik boş.</strong><span>Pazara uğra, ilk aracını bul.</span><button className="button button-primary" onClick={() => onNavigate('market')} data-testid="button-empty-market"><Store size={16} /> Pazara git</button></div>}
              </div>
              {ownedCars.length > 0 && <div className="garage-footnote"><ClipboardList size={16} /><span>İlanlar bir sonraki oyun gününde müşteri tekliflerine açılır. Son aracını satışa çıkaramazsın.</span></div>}
            </section>
          )}

          {screen === 'service' && (
            <section className="service-layout">
              <div className="service-main">
                <div className="service-status-card">
                  <div className="service-car-icon">
                    <VehiclePreview category={selectedCar?.category ?? 'Sedan'} visualProfile={selectedCar?.visualProfile} color={selectedCar?.color ?? '#648479'} label={selectedCar?.name ?? vehicleName} id={`service-${selectedCar?.id ?? 'active'}`} cosmetics={selectedCar?.cosmetics} />
                  </div>
                  <div className="service-car-info"><span className="section-kicker">AKTİF ARAÇ</span><h2>{vehicleName}</h2><span>Güvenli sürüş için aracını hazır tut.</span></div>
                  <div className="service-state"><span className="live-dot" /> SERVİSE HAZIR</div>
                </div>
                <div className="service-grid">
                  <article className="service-card repair-card">
                    <span className="service-symbol"><Wrench size={20} /></span><span className="section-kicker">PARÇA PARÇA BAKIM</span>
                    <h3>Arızayı seç.</h3><p>Stoktaki parçayı ve işçilik bedelini kullanarak onarımı tamamla.</p>
                    <label className="select-label service-car-select">TAMİR EDİLECEK ARAÇ<select value={selectedCar?.id ?? ''} onChange={(event) => setSelectedCarId(event.target.value)} data-testid="select-repair-car">
                      {ownedCars.length === 0 && <option value="">Araç bulunamadı</option>}
                      {ownedCars.map((car) => <option key={car.id} value={car.id}>{car.name}</option>)}
                    </select></label>
                    {selectedCar ? (
                      <div className="service-part-list">
                        {REPAIR_PARTS.map((part) => {
                          const health = selectedCar.partHealth?.[part.id] ?? 100;
                          const stock = partsInventory[part.id] ?? 0;
                          const needsRepair = health < 100;
                          return (
                            <article className="service-part-row" key={part.id} data-testid={`service-part-${part.id}`}>
                              <div className="service-part-copy"><strong>{part.name}</strong><small>{part.detail} · stok {stock}</small><div><i style={{ width: `${health}%` }} /></div></div>
                              <span className={`part-health ${health < 45 ? 'part-health-low' : ''}`}>{Math.round(health)}%</span>
                              <button className="button button-outline button-small" disabled={!needsRepair} onClick={() => stock > 0 ? onRepairPart(selectedCar.id, part.id) : onNavigate('parts')} data-testid={`button-service-part-${part.id}`}>
                                {!needsRepair ? 'Sağlam' : stock > 0 ? `Onar · ${moneyText(part.labor)} ₺` : 'Parça al'}
                              </button>
                            </article>
                          );
                        })}
                      </div>
                    ) : <span className="service-muted">Tamir edilecek araç bulunamadı.</span>}
                  </article>
                  <article className="service-card fuel-card">
                    <span className="service-symbol"><Fuel size={20} /></span><span className="section-kicker">YAKIT İKMALİ</span>
                    <h3>Depoyu doldur.</h3><p>Şehirde yeni rotalara çıkmak için yakıtını tazele.</p>
                    <div className="fuel-readout"><span>Mevcut yakıt</span><strong>%{Math.round(fuel)}</strong><div><i style={{ width: `${Math.max(0, Math.min(100, fuel))}%` }} /></div></div>
                    <button className="button button-dark" onClick={onRefuel} data-testid="button-refuel"><Fuel size={16} /> Yakıt al</button>
                  </article>
                </div>
                <div className="service-condition"><div><CircleGauge size={17} /><strong>Genel araç kondisyonu</strong></div><ConditionMeter value={selectedCar?.condition ?? condition} /></div>
              </div>
              <aside className="service-note"><span className="note-number">01</span><span className="section-kicker">USTANIN TAVSİYESİ</span><h3>Bakımı erteleme.</h3><p>İyi durumda bir araç, hem yolda hem de pazarlık masasında değerini korur.</p><div className="note-signature">OTO ROTA <span>· SERVİS</span></div></aside>
            </section>
          )}

          {screen === 'parts' && (
            <section className="parts-layout" data-testid="parts-store">
              <div className="parts-overview">
                <div><span className="section-kicker">YEDEK PARÇA MAĞAZASI</span><h2>Atölyeyi hazır tut.</h2><p>Parça fiyatları araç onarımında ayrıca işçilik bedeliyle birlikte hesaplanır.</p></div>
                <div className="parts-cash"><span>MEVCUT BAKİYE</span><strong>{moneyText(money)} ₺</strong><span>{Object.values(partsInventory).reduce((sum, count) => sum + count, 0)} parça stokta</span></div>
              </div>
              <div className="parts-grid">
                {REPAIR_PARTS.map((part) => (
                  <article className="parts-card" key={part.id} data-testid={`parts-card-${part.id}`}>
                    <span className="parts-card-icon"><Wrench size={18} /></span>
                    <div className="parts-card-title"><strong>{part.name}</strong><small>{part.detail}</small></div>
                    <span className="parts-stock-count">STOK <b>{partsInventory[part.id] ?? 0}</b></span>
                    <div className="parts-price"><span>Parça</span><b>{moneyText(part.price)} ₺</b></div>
                    <button className="button button-primary" onClick={() => onBuyPart(part.id)} data-testid={`button-buy-part-${part.id}`}><Store size={15} /> Bir adet al</button>
                  </article>
                ))}
              </div>
            </section>
          )}

          {screen === 'customize' && (
            <section className="customize-layout">
              <div className="customize-preview">
                <div className="preview-topline"><span className="section-kicker">BOYA ATÖLYESİ</span><span><Sparkles size={14} /> KENDİ TARZIN</span></div>
                <div className="preview-vehicle" style={{ '--paint-color': selectedColor } as CSSProperties}>
                  <div className="preview-car-glow" />
                  <VehiclePreview category={selectedCar?.category ?? 'Sedan'} visualProfile={selectedCar?.visualProfile} color={selectedColor} label={selectedCar?.name ?? vehicleName} id={`customize-${selectedCar?.id ?? 'active'}-${selectedColor.slice(1)}`} cosmetics={selectedCar?.cosmetics} />
                  <span>{selectedCar?.name ?? vehicleName}</span>
                </div>
                <div className="preview-foot"><span>RENK ÖNİZLEMESİ</span><span className="selected-color-name">{paintOptions.find((color) => color.value === selectedColor)?.name}</span></div>
              </div>
              <div className="customize-panel">
                <span className="section-kicker">BİR RENK SEÇ</span><h2>Yeni bir imza.</h2><p>Galerideki araçlardan birini seç ve rengine karar ver.</p>
                <label className="select-label">BOYANACAK ARAÇ<select value={selectedCar?.id ?? ''} onChange={(event) => setSelectedCarId(event.target.value)} data-testid="select-paint-car">
                  {ownedCars.length === 0 && <option value="">Araç bulunamadı</option>}
                  {ownedCars.map((car) => <option key={car.id} value={car.id}>{car.name}</option>)}
                </select></label>
                <div className="paint-swatches" role="group" aria-label="Boya rengi">
                  {paintOptions.map((color) => <button key={color.value} className={`paint-swatch ${selectedColor === color.value ? 'paint-swatch-active' : ''}`} onClick={() => setSelectedColor(color.value)} style={{ '--swatch': color.value } as CSSProperties} aria-label={color.name} title={color.name} data-testid={`button-color-${color.value.slice(1)}`}>{selectedColor === color.value && <Check size={16} />}</button>)}
                </div>
                <div className="paint-selected"><span>SEÇİLEN TON</span><strong>{paintOptions.find((color) => color.value === selectedColor)?.name}</strong></div>
                <button className="button button-primary paint-apply" disabled={!selectedCar} onClick={() => selectedCar && onPaint(selectedCar.id, selectedColor)} data-testid="button-apply-paint"><Paintbrush size={16} /> Bu rengi uygula <ChevronRight size={16} /></button>
                {selectedCar && (
                  <div className="selected-car-performance" data-testid="selected-car-performance">
                    <span>{selectedCar.topSpeed} km/sa azami hız</span>
                    <span>0–100 km/sa · {selectedCar.acceleration.toFixed(1)} sn</span>
                  </div>
                )}
                <section className="tuning-section">
                  <div className="tuning-heading"><span className="section-kicker">PERFORMANS ATÖLYESİ</span><h3>Aracını geliştir.</h3></div>
                  <div className="tuning-grid">
                    {upgradeOptions.map((option) => {
                      const level = selectedCar?.[option.levelKey] ?? 0;
                      const maxed = level >= 3;
                      const cost = UPGRADE_BASE_COST[option.id] * (level + 1);
                      return (
                        <article className="tuning-card" key={option.id} data-testid={`tuning-card-${option.id}`}>
                          <span className="tuning-level">{level}/3</span>
                          <strong>{option.title}</strong>
                          <small>{option.detail}</small>
                          <button
                            className="button button-outline"
                            disabled={!selectedCar || maxed}
                            onClick={() => selectedCar && onUpgrade(selectedCar.id, option.id)}
                            data-testid={`button-upgrade-${option.id}`}
                          >
                            {maxed ? 'En üst seviye' : `Yükselt · ${moneyText(cost)} ₺`}
                          </button>
                        </article>
                      );
                    })}
                  </div>
                  <div className="cosmetic-options" data-testid="cosmetic-options">
                    <div><strong>Jant stili</strong><small>Gerçek tekerlek donanımı</small><select aria-label="Jant stili" value={selectedCar?.cosmetics?.wheelStyle ?? 'alloy'} disabled={!selectedCar} onChange={(event) => selectedCar && onCosmetic(selectedCar.id, 'wheelStyle', event.target.value as 'alloy' | 'sport' | 'offroad')} data-testid="select-cosmetic-wheel"><option value="alloy">Alaşım · standart</option><option value="sport">Spor jant · 18.000 ₺</option><option value="offroad">Arazi jantı · 24.000 ₺</option></select></div>
                    <div><strong>Spoiler</strong><small>Bagaj üstü gerçek parça</small><select aria-label="Spoiler" value={selectedCar?.cosmetics?.spoiler ?? 'none'} disabled={!selectedCar} onChange={(event) => selectedCar && onCosmetic(selectedCar.id, 'spoiler', event.target.value as 'none' | 'touring' | 'track')} data-testid="select-cosmetic-spoiler"><option value="none">Yok</option><option value="touring">Touring · 16.000 ₺</option><option value="track">Pist · 28.000 ₺</option></select></div>
                    <div><strong>Gövde kiti</strong><small>Ön/yan etek ve tampon eklentisi</small><select aria-label="Gövde kiti" value={selectedCar?.cosmetics?.bodyKit ?? 'none'} disabled={!selectedCar} onChange={(event) => selectedCar && onCosmetic(selectedCar.id, 'bodyKit', event.target.value as 'none' | 'street' | 'track')} data-testid="select-cosmetic-bodykit"><option value="none">Standart gövde</option><option value="street">Sokak kiti · 22.000 ₺</option><option value="track">Pist kiti · 38.000 ₺</option></select></div>
                  </div>
                </section>
                <div className="customize-disclaimer"><Shield size={15} /> Görünüm değişikliği seçilen araca uygulanır.</div>
              </div>
            </section>
          )}

          {screen === 'business' && (
            <section className="business-layout">
              <div className="business-hero">
                <div className="business-copy"><span className="section-kicker">OTO ROTA GALERİSİ · İSTANBUL</span><h2>Her gün yeni bir<br /><em>fırsat.</em></h2><p>Şehrin pazarı durmaz. Yeni ilanlar ve müşteri hareketi için günü ilerlet.</p><button className="button button-primary" onClick={onNextDay} data-testid="button-next-day"><CalendarDays size={16} /> Sonraki güne geç <ArrowUpRight size={15} /></button></div>
                <div className="business-illustration"><div className="sun-disc" /><div className="building building-back" /><div className="building building-front"><span>OTO ROTA</span><i /><i /><i /></div><div className="business-road"><CarFront size={36} /></div><span className="building-caption">GALERİN · İSTANBUL</span></div>
                <div className="business-day"><small>BUGÜN</small><strong>{String(day).padStart(2, '0')}</strong><span>GÜN</span></div>
              </div>
              <div className="business-metrics">
                <div className="business-metric"><span className="metric-icon"><Banknote size={18} /></span><span className="section-kicker">TOPLAM VARLIK</span><strong>{moneyText(money + totalWorth)} <em>₺</em></strong><small>Nakit + garaj değeri</small></div>
                <div className="business-metric"><span className="metric-icon"><Warehouse size={18} /></span><span className="section-kicker">GALERİ SEVİYESİ · {galleryLevel}</span><strong>{ownedCars.length}<em> / {galleryCapacity(galleryLevel)} araç</em></strong><small>Mevcut sergileme kapasitesi</small></div>
                <div className="business-metric"><span className="metric-icon"><TrendingUp size={18} /></span><span className="section-kicker">PAZAR HAREKETİ</span><strong>Gün {day}<em> / devam</em></strong><small>Yeni günle fırsatlar yenilenir</small></div>
              </div>
              <section className="business-management" data-testid="business-management">
                <article className="business-expansion">
                  <span className="metric-icon"><Warehouse size={18} /></span>
                  <span className="section-kicker">GALERİ ALANI</span>
                  <strong>{galleryLevel >= 3 ? 'En geniş alan' : `Seviye ${galleryLevel} → ${galleryLevel + 1}`}</strong>
                  <small>Kapasite: {galleryCapacity(galleryLevel)} → {galleryCapacity(galleryLevel + 1)} araç</small>
                  <button className="button button-primary button-small" onClick={onExpandGallery} disabled={galleryLevel >= 3} data-testid="button-expand-gallery">
                    {galleryLevel >= 3 ? 'Maksimum seviye' : `Büyüt · ${moneyText(GALLERY_EXPANSION_COST[galleryLevel])} ₺`}
                  </button>
                </article>
                <div className="business-staff">
                  <div className="business-staff-heading"><span className="section-kicker">EKİP YÖNETİMİ</span><span>Günlük maaş giderlerine eklenir.</span></div>
                  <div className="business-staff-list">
                    {STAFF_ROLES.map((role) => {
                      const count = employees[role.id];
                      return (
                        <article className="business-staff-row" key={role.id} data-testid={`business-staff-${role.id}`}>
                          <div><strong>{role.name} <span>× {count}</span></strong><small>{role.detail}</small></div>
                          <button className="button button-outline button-small" disabled={count >= staffLimits[role.id]} onClick={() => onHireEmployee(role.id)} data-testid={`button-hire-${role.id}`}>
                            {count >= staffLimits[role.id] ? 'Kadro dolu' : `İşe al · ${moneyText(STAFF_HIRE_COST[role.id])} ₺`}
                          </button>
                        </article>
                      );
                    })}
                  </div>
                </div>
              </section>
              <div className="business-ledger" data-testid="business-daily-report">
                <div><span>Günlük müşteri geliri</span><strong>{moneyText(dailyLedger.income)} ₺</strong></div>
                <div><span>Galeri kirası</span><strong>−{moneyText(dailyLedger.rent)} ₺</strong></div>
                <div><span>Çalışan maaşları</span><strong>−{moneyText(dailyLedger.wages)} ₺</strong></div>
                <p><Clock3 size={14} /> Günlük net {dailyLedger.net >= 0 ? 'gelir' : 'gider'} {moneyText(Math.abs(dailyLedger.net))} ₺. Uygun fiyatlı ilanlar sonraki günde satışa döner.</p>
              </div>
              <div className="business-reminder"><Clock3 size={17} /><span><strong>Bekleyen ilanlar</strong> {Object.keys(listings).length} araç müşteri tekliflerini bekliyor.</span><button onClick={() => onNavigate('garage')} data-testid="button-business-garage">İlanları yönet <ChevronRight size={15} /></button></div>
            </section>
          )}

          {screen === 'map' && (
            <section className="map-layout">
              <div className="map-canvas" data-testid="map-overview">
                <div className="map-grid-lines" />
                <svg className="map-roads" viewBox="0 0 900 490" preserveAspectRatio="none" aria-hidden="true"><path d="M-40 365 C130 290 190 430 340 340 S580 190 940 290" /><path d="M90 -40 C170 110 300 160 410 520" /><path d="M530 -30 C450 120 600 230 520 520" /><path d="M-20 150 C170 230 250 95 460 135 S750 90 940 155" /><path d="M720 -20 C650 120 780 220 940 410" /></svg>
                <div className="district district-one">KARAKÖY<small>PAZAR · 2.4 KM</small></div><div className="district district-two">GALATA<small>ŞEHİR MERKEZİ</small></div><div className="district district-three">KADIKÖY<small>GALERİLER · 6.8 KM</small></div><div className="district district-four">ÜSKÜDAR<small>SAHİL ROTASI</small></div>
                <div className="map-marker marker-gallery"><Warehouse size={17} /><span>GALERİN</span></div><div className="map-marker marker-player"><span className="player-dot" /><span>KONUMUN</span></div><div className="map-compass"><ArrowUpRight size={20} /><span>K</span></div>
                <div className="map-legend"><span><i className="legend-gallery" /> Galerin</span><span><i className="legend-market" /> Araç pazarı</span><span><i className="legend-you" /> Konumun</span></div>
              </div>
              <aside className="map-aside"><span className="section-kicker">DÖRT AYRI SÜRÜŞ BÖLGESİ</span><h2>Rotanı seç.</h2><p>Bölge değişimi galeri bakiyeni, araçlarını ve oyun gününü etkilemez.</p>
                <div className="region-selector" role="group" aria-label="Sürüş bölgesi">
                  {(['city', 'village', 'mountain', 'highway'] as WorldRegion[]).map((region) => <button type="button" key={region} className={worldPreferences.region === region ? 'region-choice region-choice-active' : 'region-choice'} aria-pressed={worldPreferences.region === region} onClick={() => onWorldPreferences({ region })} data-testid={`button-region-${region}`}><strong>{regionNames[region]}</strong><small>{region === 'city' ? 'Kavşak ve şehir trafiği' : region === 'village' ? 'Köy evleri ve dar asfalt' : region === 'mountain' ? 'Yükselti, viraj ve bariyer' : 'Geniş şeritli bölünmüş yol'}</small></button>)}
                </div>
                <button className="map-destination" onClick={() => onNavigate('market')} data-testid="button-map-market"><span className="destination-icon"><Store size={17} /></span><span><strong>Karaköy araç pazarı</strong><small>İlanları keşfet · 2.4 km</small></span><ChevronRight size={16} /></button>
                <button className="map-destination" onClick={() => onNavigate('garage')} data-testid="button-map-garage"><span className="destination-icon"><Warehouse size={17} /></span><span><strong>Kendi galerinin</strong><small>Envanterini yönet</small></span><ChevronRight size={16} /></button>
                <button className="map-destination" onClick={() => onNavigate('service')} data-testid="button-map-service"><span className="destination-icon"><Wrench size={17} /></span><span><strong>Usta servisi</strong><small>Bakım ve yakıt</small></span><ChevronRight size={16} /></button>
                <div className="map-route-note"><MapPin size={15} /><span>Şehir seni bekliyor.<br /><b>Direksiyona geçmek için sürüşe dön.</b></span><button onClick={() => onNavigate('drive')} data-testid="button-map-drive">Sürüşe dön</button></div>
              </aside>
            </section>
          )}

          {screen === 'stats' && (
            <section className="stats-layout">
              <div className="stats-lead"><div><span className="section-kicker">GALERİ DEFTERİ</span><h2>Yolun güzel<br />ilerliyor.</h2><p>Bugüne kadar kurduğun düzenin kısa bir özeti.</p></div><div className="stats-emblem"><TrendingUp size={32} /><span>GÜN<br /><strong>{day}</strong></span></div></div>
              <div className="stats-cards">
                <article className="stats-card stats-card-highlight"><span className="stats-icon"><Banknote size={20} /></span><span className="section-kicker">TOPLAM SERMAYE</span><strong>{moneyText(money + totalWorth)} <em>₺</em></strong><small><ArrowUpRight size={14} /> Nakit ve araç varlığı</small><div className="stats-line"><i /></div></article>
                <article className="stats-card"><span className="stats-icon"><CarFront size={20} /></span><span className="section-kicker">GARAJINDAKİ ARAÇLAR</span><strong>{ownedCars.length}<em> adet</em></strong><small>Aktif araç envanterin</small><div className="stat-mini-visual">{ownedCars.slice(0, 6).map((car) => <i key={car.id} style={{ backgroundColor: car.color }} />)}{ownedCars.length === 0 && <span>İlk aracını pazardan al.</span>}</div></article>
                <article className="stats-card"><span className="stats-icon"><CalendarDays size={20} /></span><span className="section-kicker">İŞLETME GÜNÜ</span><strong>{day}<em>. gün</em></strong><small>İstanbul'daki yolculuğun</small><div className="day-pips">{Array.from({ length: Math.min(Math.max(day, 1), 7) }, (_, index) => <i key={index} />)}</div></article>
                <article className="stats-card"><span className="stats-icon"><CircleGauge size={20} /></span><span className="section-kicker">AKTİF ARAÇ DURUMU</span><strong>%{Math.round(condition)}<em> kondisyon</em></strong><small>{vehicleName}</small><ConditionMeter value={condition} label="Kondisyon" /></article>
              </div>
              <section className="sales-history" data-testid="sales-history">
                <div className="sales-history-heading"><div><span className="section-kicker">İŞLEM GEÇMİŞİ</span><h3>Son satışlar</h3></div><span>{history.length} işlem</span></div>
                {history.length ? history.slice(0, 4).map((sale) => (
                  <div className="sales-history-row" key={sale.id} data-testid={`sale-record-${sale.id}`}>
                    <span className="history-car-mark"><CarFront size={16} /></span>
                    <span className="history-car-name"><strong>{sale.vehicleName}</strong><small>Gün {sale.day} · Alış {moneyText(sale.purchasePrice)} ₺ · Tamir {moneyText(sale.repairCost)} ₺ · Modifiye {moneyText(sale.upgradeCost)} ₺ · Komisyon {moneyText(sale.commission)} ₺</small></span>
                    <span className="history-sale-amount"><strong>{moneyText(sale.price)} ₺</strong><small className={sale.profit >= 0 ? 'profit-positive' : 'profit-negative'}>{sale.profit >= 0 ? '+' : ''}{moneyText(sale.profit)} ₺</small></span>
                  </div>
                )) : <div className="sales-history-empty">Henüz satış yok. Garajından araç ilanı ver, sonraki günde müşteri tekliflerini karşıla.</div>}
              </section>
              <section className="achievement-panel" data-testid="achievement-panel">
                <div className="achievement-heading"><div><span className="section-kicker">GALERİ SEVİYESİ · {level}</span><h3>Başarımlar</h3></div><span>{[
                  history.length > 0,
                  day >= 5,
                  ownedCars.length >= 3,
                  totalProfit >= 100_000,
                  Object.keys(listings).length > 0,
                ].filter(Boolean).length} / 5 açıldı</span></div>
                <div className="achievement-list">
                  {[
                    { title: 'İlk satış', detail: 'İlk aracını sat', unlocked: history.length > 0, icon: ArrowUpRight },
                    { title: 'Şehirde yeni yüz', detail: 'Beş oyun gününü tamamla', unlocked: day >= 5, icon: MapPin },
                    { title: 'Küçük filo', detail: 'Üç araç sahibi ol', unlocked: ownedCars.length >= 3, icon: Warehouse },
                    { title: 'Kârlı galerici', detail: 'Satışlardan 100.000 ₺ net kâr et', unlocked: totalProfit >= 100_000, icon: TrendingUp },
                    { title: 'İlk ilan', detail: 'Bir aracı satışa çıkar', unlocked: Object.keys(listings).length > 0 || history.length > 0, icon: ClipboardList },
                  ].map(({ title: achievement, detail, unlocked, icon: Icon }) => (
                    <div key={achievement} className={`achievement-item ${unlocked ? 'achievement-unlocked' : ''}`} data-testid={`achievement-${unlocked ? 'unlocked' : 'locked'}-${achievement.toLowerCase().replaceAll(' ', '-')}`}>
                      <span><Icon size={16} /></span><div><strong>{achievement}</strong><small>{detail}</small></div>
                      <b>{unlocked ? 'AÇILDI' : 'KİLİTLİ'}</b>
                    </div>
                  ))}
                </div>
              </section>
              <div className="stats-bottom"><div><span className="section-kicker">TOPLAM SATIŞ KÂRI</span><strong>{moneyText(totalProfit)} ₺ · Seviye {level}</strong></div><button className="button button-outline" onClick={() => onNavigate('market')} data-testid="button-stats-market">Pazarı keşfet <ChevronRight size={16} /></button></div>
            </section>
          )}

          {screen === 'settings' && (
            <section className="settings-layout">
              <div className="settings-main">
                <div className="settings-heading"><span className="section-kicker">KAYIT VE OYUN</span><h2>Yolculuğunu<br />güvenceye al.</h2><p>İlerlemeni kaydet veya yeni bir hikâyeye başla.</p></div>
                <div className="setting-row preference-setting"><span className="setting-icon"><Map size={19} /></span><div><strong>Sürüş bölgesi</strong><small>Aktif: {regionNames[worldPreferences.region]}</small></div><select aria-label="Sürüş bölgesi" value={worldPreferences.region} onChange={(event) => onWorldPreferences({ region: event.target.value as WorldRegion })} data-testid="select-world-region"><option value="city">İstanbul · Şehir</option><option value="village">Safranbolu · Köy</option><option value="mountain">Kaçkarlar · Dağ yolu</option><option value="highway">Anadolu · Otoyol</option></select></div>
                <div className="setting-row preference-setting"><span className="setting-icon"><Sparkles size={19} /></span><div><strong>Hava durumu</strong><small>Görsel zaman oyun günü muhasebesinden bağımsızdır.</small></div><select aria-label="Hava durumu" value={worldPreferences.weather} onChange={(event) => onWorldPreferences({ weather: event.target.value as WeatherMode })} data-testid="select-world-weather">{Object.entries(weatherNames).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></div>
                <div className="setting-row preference-setting"><span className="setting-icon"><Settings size={19} /></span><div><strong>Grafik kalitesi</strong><small>Otomatik seçim düşük bellekli telefonlarda düşük profili seçer.</small></div><select aria-label="Grafik kalitesi" value={worldPreferences.quality} onChange={(event) => onWorldPreferences({ quality: event.target.value as GraphicsQuality })} data-testid="select-graphics-quality"><option value="automatic">Otomatik</option><option value="low">Düşük</option><option value="medium">Orta</option><option value="high">Yüksek</option></select></div>
                <div className="setting-row preference-setting"><span className="setting-icon"><Play size={19} /></span><div><strong>Motor sesi</strong><small>Sentezlenmiş araç sınıfı ve yüke duyarlı ses</small></div><label className="audio-setting-control"><input type="checkbox" checked={worldPreferences.soundEnabled} onChange={(event) => onWorldPreferences({ soundEnabled: event.target.checked })} data-testid="toggle-world-audio" /><span>{worldPreferences.soundEnabled ? 'Ses açık' : 'Ses kapalı'}</span><input aria-label="Ses seviyesi" type="range" min="0" max="100" value={Math.round(worldPreferences.volume * 100)} onChange={(event) => onWorldPreferences({ volume: Number(event.target.value) / 100 })} data-testid="range-world-volume" /></label></div>
                <div className="setting-row"><span className="setting-icon"><Save size={19} /></span><div><strong>Oyunu kaydet</strong><small>Mevcut ilerlemeni kaydet.</small></div><button className="button button-primary button-small" onClick={onSave} data-testid="button-save"><Save size={15} /> Kaydet</button></div>
                <div className="setting-row setting-danger"><span className="setting-icon"><RotateCcw size={19} /></span><div><strong>Yeni oyun başlat</strong><small>Yeni bir galeri kurarak baştan başla.</small></div><button className="button button-outline button-small" onClick={onNewGame} data-testid="button-new-game"><RotateCcw size={15} /> Yeni oyun</button></div>
                <div className="settings-footnote" role="note" data-testid="text-local-save-note"><Shield size={16} /><span>Kayıt bu cihazda tutulur ve başka cihazlarla otomatik eşitlenmez. Görsel ve ses tercihleri kayıt dosyasından ayrı saklanır.</span></div>
              </div>
              <div className="settings-art"><div className="settings-art-orbit orbit-one" /><div className="settings-art-orbit orbit-two" /><div className="settings-art-core"><CarFront size={54} strokeWidth={1.2} /></div><span className="settings-art-label">İSTANBUL<br /><strong>34°</strong></span><div className="settings-art-caption"><span>OTO ROTA</span><span>HER YOL BİR HİKÂYE</span></div></div>
            </section>
          )}

          {screen !== 'drive' && (
            <aside className="world-peek" data-testid="world-preview">
              <div className="world-peek-scene">{children}<div className="world-peek-shade" /><div className="world-peek-label"><span className="live-dot" /> {regionNames[worldPreferences.region].toLocaleUpperCase('tr-TR')} ÖNİZLEMESİ</div><button onClick={() => onNavigate('drive')} data-testid="button-preview-drive"><CarFront size={15} /> Sürüşe geç</button></div>
              <div className="world-peek-caption"><span>{vehicleName}</span><span><Fuel size={13} /> %{Math.round(fuel)} yakıt</span></div>
            </aside>
          )}
        </main>

        {screen !== 'menu' && <nav className="mobile-nav" aria-label="Mobil oyun menüsü">
          {navigation.map(({ id, label, icon: Icon }) => <button key={id} className={screen === id ? 'mobile-nav-active' : ''} onClick={() => onNavigate(id)} data-testid={`mobile-navigate-${id}`}><Icon size={18} /><span>{label}</span></button>)}
        </nav>}
      </div>
    </div>
  );
}
