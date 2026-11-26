import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import VehiclePreview from '@/components/VehiclePreview';
import { formatLira, getVehicleValue, type NegotiationResult, type Vehicle } from './types';
import type { WorldParking, WorldParkingPose } from './worldTrading';
import { dealershipPlaceOf, FRONT_SHOWROOM_COUNT, freeDealershipPose, INDOOR_SHOWROOM_COUNT, SHOWROOM_SLOTS, showroomAreaOf } from './dealership';

type Props = {
  money: number;
  activeVehicleId: string;
  marketCars: Vehicle[];
  ownedCars: Vehicle[];
  listings: Record<string, number>;
  buyerOffers: Record<string, number>;
  worldParking: WorldParking;
  onBuy: (id: string, price?: number, pose?: WorldParkingPose) => void;
  onNegotiate: (id: string, price: number) => NegotiationResult;
  onList: (id: string, price: number) => void;
  onCancelListing: (id: string) => void;
  onAcceptBuyer: (id: string, price: number) => void;
  onPark: (id: string, pose: WorldParkingPose) => void;
  onClose: () => void;
};

type Tab = 'market' | 'mine';
type Sort = 'price-asc' | 'price-desc' | 'year-desc';

/** Same tinted 3D render the rest of the game uses, so the photo matches the paint. */
function CarPhoto({ car }: { car: Vehicle }) {
  return (
    <div className="dealer-site-photo">
      <VehiclePreview category={car.category} visualProfile={car.visualProfile} color={car.color} label={car.name} id={`site-${car.id}`} cosmetics={car.cosmetics} />
    </div>
  );
}

function placeLabel(pose: WorldParkingPose | undefined, active: boolean) {
  if (active) return 'Şu an kullanıyorsun';
  const place = dealershipPlaceOf(pose);
  if (place.kind === 'showroom') {
    const area = showroomAreaOf(place.index);
    if (area === 'indoor') return `İç vitrin ${place.index + 1}`;
    if (area === 'front') return `Ön vitrin ${place.index - INDOOR_SHOWROOM_COUNT + 1}`;
    return `Açık vitrin ${place.index - INDOOR_SHOWROOM_COUNT - FRONT_SHOWROOM_COUNT + 1}`;
  }
  if (place.kind === 'parking') return `Otopark ${place.index + 1}`;
  return 'Şehirde park halinde';
}

export default function DealerComputer(props: Props) {
  const {
    money, activeVehicleId, marketCars, ownedCars, listings, buyerOffers, worldParking,
    onBuy, onNegotiate, onList, onCancelListing, onAcceptBuyer, onPark, onClose,
  } = props;
  const [tab, setTab] = useState<Tab>('market');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('price-asc');
  const [offers, setOffers] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Record<string, NegotiationResult>>({});
  const [askPrices, setAskPrices] = useState<Record<string, string>>({});

  const ownedParking = useMemo(() => {
    const ids = new Set(ownedCars.map((car) => car.id));
    return Object.fromEntries(Object.entries(worldParking).filter(([id]) => ids.has(id)));
  }, [ownedCars, worldParking]);
  const showroomCount = ownedCars.filter((car) => car.id !== activeVehicleId && dealershipPlaceOf(ownedParking[car.id]).kind === 'showroom').length;

  const visibleMarket = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('tr-TR');
    const filtered = marketCars.filter((car) =>
      !needle || `${car.name} ${car.category} ${car.year}`.toLocaleLowerCase('tr-TR').includes(needle));
    return [...filtered].sort((a, b) =>
      sort === 'price-asc' ? a.price - b.price : sort === 'price-desc' ? b.price - a.price : b.year - a.year);
  }, [marketCars, query, sort]);

  const deliveryPose = freeDealershipPose(ownedParking);

  return createPortal(
    <div className="dealer-site-backdrop" role="presentation" onClick={onClose}>
      <section
        className="dealer-site"
        role="dialog"
        aria-modal="true"
        aria-label="drivex ilan sitesi"
        data-testid="dealer-computer"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="dealer-site-header">
          <div className="dealer-site-brand"><b>drivex</b><span>ilan</span></div>
          <nav>
            <button type="button" className={tab === 'market' ? 'active' : ''} onClick={() => setTab('market')} data-testid="tab-site-market">
              Satılık araçlar <em>{marketCars.length}</em>
            </button>
            <button type="button" className={tab === 'mine' ? 'active' : ''} onClick={() => setTab('mine')} data-testid="tab-site-mine">
              Galerim <em>{ownedCars.length}</em>
            </button>
          </nav>
          <div className="dealer-site-balance"><small>Bakiye</small><strong>{formatLira(money)}</strong></div>
          <button type="button" className="dealer-site-close" onClick={onClose} aria-label="Bilgisayarı kapat" data-testid="button-close-computer">×</button>
        </header>

        {tab === 'market' ? (
          <div className="dealer-site-body">
            <div className="dealer-site-toolbar">
              <input
                type="search"
                placeholder="Marka, model, yıl ara"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="İlan ara"
                data-testid="input-site-search"
              />
              <select value={sort} onChange={(event) => setSort(event.target.value as Sort)} aria-label="Sıralama">
                <option value="price-asc">Fiyat: düşükten yükseğe</option>
                <option value="price-desc">Fiyat: yüksekten düşüğe</option>
                <option value="year-desc">Yıl: en yeni</option>
              </select>
              <small>
                Teslimat: {deliveryPose ? placeLabel(deliveryPose, false) : 'yer yok, aracı galerinin önüne bırakılır'} · Vitrin {showroomCount}/{SHOWROOM_SLOTS.length}
              </small>
            </div>
            <div className="dealer-site-grid">
              {visibleMarket.map((car) => {
                const result = results[car.id];
                return (
                  <article className="dealer-site-card" key={car.id} data-testid={`site-listing-${car.id}`}>
                    <CarPhoto car={car} />
                    <div className="dealer-site-card-body">
                      <strong>{car.name}</strong>
                      <span>{car.year} · {car.km.toLocaleString('tr-TR')} km · {car.category}</span>
                      <span>Kondisyon %{car.condition} · Yakıt %{car.fuel}</span>
                      <b>{formatLira(car.price)}</b>
                      <div className="dealer-site-actions">
                        <button type="button" onClick={() => onBuy(car.id, undefined, deliveryPose)} disabled={money < car.price} data-testid={`button-site-buy-${car.id}`}>
                          Satın al
                        </button>
                        <input
                          type="number"
                          min="1"
                          placeholder="Teklif ₺"
                          aria-label={`${car.name} için teklif`}
                          value={offers[car.id] ?? ''}
                          onChange={(event) => setOffers((current) => ({ ...current, [car.id]: event.target.value }))}
                        />
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => setResults((current) => ({ ...current, [car.id]: onNegotiate(car.id, Number(offers[car.id])) }))}
                        >
                          Pazarlık
                        </button>
                      </div>
                      {result && <small className={`dealer-site-result ${result.outcome}`}>{result.message}</small>}
                      {result && result.outcome !== 'rejected' && (
                        <button type="button" className="dealer-site-deal" onClick={() => onBuy(car.id, result.price, deliveryPose)} disabled={money < result.price}>
                          {formatLira(result.price)} ile al
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
              {visibleMarket.length === 0 && <p className="dealer-site-empty">Aramana uyan ilan yok.</p>}
            </div>
          </div>
        ) : (
          <div className="dealer-site-body">
            <div className="dealer-site-toolbar">
              <small>Vitrinde {showroomCount}/{SHOWROOM_SLOTS.length} araç. Satışa çıkardığın araçlara gelen teklifleri buradan kabul edebilirsin; satışta %4 komisyon kesilir.</small>
            </div>
            <div className="dealer-site-list">
              {ownedCars.map((car) => {
                const active = car.id === activeVehicleId;
                const pose = ownedParking[car.id];
                const place = dealershipPlaceOf(pose);
                const asking = listings[car.id];
                const offer = buyerOffers[car.id] ?? 0;
                const value = getVehicleValue(car);
                const showroomPose = freeDealershipPose(ownedParking, 'showroom', car.id);
                const parkingPose = freeDealershipPose(ownedParking, 'parking', car.id);
                return (
                  <article className="dealer-site-row" key={car.id} data-testid={`site-owned-${car.id}`}>
                    <CarPhoto car={car} />
                    <div className="dealer-site-row-info">
                      <strong>{car.name}</strong>
                      <span>{car.year} · {car.km.toLocaleString('tr-TR')} km · Kondisyon %{Math.round(car.condition)} · Temizlik %{Math.round(car.cleanliness ?? 100)}</span>
                      <span>Tahmini değer {formatLira(value)} · {placeLabel(pose, active)}</span>
                    </div>
                    <div className="dealer-site-row-actions">
                      {!active && place.kind !== 'showroom' && (
                        <button type="button" className="secondary" disabled={!showroomPose} onClick={() => showroomPose && onPark(car.id, showroomPose)} data-testid={`button-site-showroom-${car.id}`}>
                          {showroomPose ? 'Vitrine koy' : 'Vitrin dolu'}
                        </button>
                      )}
                      {!active && place.kind === 'showroom' && (
                        <button type="button" className="secondary" disabled={!parkingPose} onClick={() => parkingPose && onPark(car.id, parkingPose)}>
                          Otoparka çek
                        </button>
                      )}
                      {asking ? (
                        <>
                          <span className="dealer-site-listed">İlanda: {formatLira(asking)}</span>
                          <button type="button" disabled={offer <= 0} onClick={() => onAcceptBuyer(car.id, offer)} data-testid={`button-site-accept-${car.id}`}>
                            Teklifi kabul et · {formatLira(offer)}
                          </button>
                          <button type="button" className="secondary" onClick={() => onCancelListing(car.id)}>İlanı kaldır</button>
                        </>
                      ) : (
                        <>
                          <input
                            type="number"
                            min="1"
                            placeholder={String(Math.round(value / 1000) * 1000)}
                            aria-label={`${car.name} satış fiyatı`}
                            value={askPrices[car.id] ?? ''}
                            onChange={(event) => setAskPrices((current) => ({ ...current, [car.id]: event.target.value }))}
                          />
                          <button
                            type="button"
                            onClick={() => onList(car.id, Number(askPrices[car.id] || Math.round(value / 1000) * 1000))}
                            data-testid={`button-site-list-${car.id}`}
                          >
                            İlana koy
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>,
    document.fullscreenElement ?? document.body,
  );
}
