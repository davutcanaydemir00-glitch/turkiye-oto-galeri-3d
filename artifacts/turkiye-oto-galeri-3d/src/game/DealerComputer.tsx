import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '@clerk/react';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetPlayerMarketQueryKey,
  getGetPlayerTradeHistoryQueryKey,
  useCancelPlayerListing,
  useCreatePlayerListing,
  useGetPlayerMarket,
  useGetPlayerTradeHistory,
  usePurchasePlayerListing,
  useUpdatePlayerListing,
} from '@workspace/api-client-react';
import VehiclePreview from '@/components/VehiclePreview';
import { formatLira, getVehicleValue, type GameSave, type NegotiationResult, type Vehicle } from './types';
import type { WorldParking, WorldParkingPose } from './worldTrading';
import { dealershipPlaceOf, FRONT_SHOWROOM_COUNT, freeDealershipPose, INDOOR_SHOWROOM_COUNT, SHOWROOM_SLOTS, showroomAreaOf } from './dealership';

type Props = {
  money: number;
  activeVehicleId: string;
  marketCars: Vehicle[];
  ownedCars: Vehicle[];
  playerListedVehicleIds: string[];
  onPlayerListingIds: (ids: string[]) => void;
  onPreparePlayerMarket: () => Promise<number | null>;
  onApplyPlayerMarketSave: (save: GameSave, revision: number) => boolean;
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

type Tab = 'market' | 'mine' | 'players';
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

function apiErrorMessage(error: unknown) {
  if (typeof error === 'object' && error !== null && 'data' in error) {
    const data = (error as { data?: unknown }).data;
    if (typeof data === 'object' && data !== null && 'error' in data &&
      typeof (data as { error: unknown }).error === 'string') {
      return (data as { error: string }).error;
    }
  }
  return error instanceof Error ? error.message : 'İşlem tamamlanamadı.';
}

const operationId = () => globalThis.crypto?.randomUUID?.() ??
  `market-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;

function PlayerMarketPanel({
  money,
  activeVehicleId,
  marketCars,
  ownedCars,
  listings,
  playerListedVehicleIds,
  onPlayerListingIds,
  onPreparePlayerMarket,
  onApplyPlayerMarketSave,
}: Pick<Props, 'money' | 'activeVehicleId' | 'marketCars' | 'ownedCars' | 'listings' |
  'playerListedVehicleIds' | 'onPlayerListingIds' | 'onPreparePlayerMarket' | 'onApplyPlayerMarketSave'>) {
  const { isLoaded, isSignedIn } = useAuth();
  const queryClient = useQueryClient();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [sort, setSort] = useState<Sort>('price-asc');
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState('');
  const marketQuery = useGetPlayerMarket({
    query: {
      enabled: Boolean(isLoaded && isSignedIn),
      queryKey: getGetPlayerMarketQueryKey(),
      refetchInterval: 5000,
    },
  });
  const historyQuery = useGetPlayerTradeHistory({
    query: {
      enabled: Boolean(isLoaded && isSignedIn),
      queryKey: getGetPlayerTradeHistoryQueryKey(),
      refetchInterval: 7000,
    },
  });
  const createListing = useCreatePlayerListing();
  const updateListing = useUpdatePlayerListing();
  const cancelListing = useCancelPlayerListing();
  const purchaseListing = usePurchasePlayerListing();
  const marketListings = marketQuery.data?.listings ?? [];
  const ownListings = marketListings.filter((item) => item.isOwn);
  const ownedListingIds = useMemo(() => ownListings.map((item) => item.vehicleId), [ownListings]);

  useEffect(() => {
    onPlayerListingIds(ownedListingIds);
  }, [ownedListingIds, onPlayerListingIds]);

  const visibleListings = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('tr-TR');
    const matches = marketListings.filter((listing) => {
      const car = listing.vehicle as unknown as Vehicle;
      return (category === 'all' || car.category === category) &&
        (!needle || `${car.name} ${car.category} ${car.year} ${listing.sellerUsername}`
          .toLocaleLowerCase('tr-TR').includes(needle));
    });
    return [...matches].sort((a, b) => {
      const carA = a.vehicle as unknown as Vehicle;
      const carB = b.vehicle as unknown as Vehicle;
      return sort === 'price-asc' ? a.price - b.price
        : sort === 'price-desc' ? b.price - a.price
          : Number(carB.year) - Number(carA.year);
    });
  }, [marketListings, query, category, sort]);

  const prepare = async () => {
    const revision = await onPreparePlayerMarket();
    if (revision === null) {
      setNotice('İşlem için giriş yap, kaydını buluta aktar ve eşitlemenin tamamlanmasını bekle.');
    }
    return revision;
  };

  const refreshMarket = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: getGetPlayerMarketQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getGetPlayerTradeHistoryQueryKey() }),
    ]);
  };

  const handleCreateListing = async (car: Vehicle) => {
    const price = Math.floor(Number(prices[car.id] || Math.round(getVehicleValue(car) / 1_000) * 1_000));
    if (!Number.isSafeInteger(price) || price < 1) {
      setNotice('İlan fiyatı tam sayı ve sıfırdan büyük olmalı.');
      return;
    }
    const expectedRevision = await prepare();
    if (expectedRevision === null) return;
    try {
      await createListing.mutateAsync({
        data: { operationId: operationId(), expectedRevision, vehicleId: car.id, price },
      });
      if (!playerListedVehicleIds.includes(car.id)) {
        onPlayerListingIds([...playerListedVehicleIds, car.id]);
      }
      setNotice(`${car.name} oyuncu pazarına eklendi.`);
      setPrices((current) => ({ ...current, [car.id]: '' }));
      await refreshMarket();
    } catch (error) {
      setNotice(apiErrorMessage(error));
    }
  };

  const handleUpdateListing = async (listingId: string, currentPrice: number) => {
    const currentRevision = await prepare();
    if (currentRevision === null) return;
    const price = Math.floor(Number(prices[listingId] || currentPrice));
    if (!Number.isSafeInteger(price) || price < 1) {
      setNotice('İlan fiyatı tam sayı ve sıfırdan büyük olmalı.');
      return;
    }
    try {
      await updateListing.mutateAsync({
        listingId,
        data: { operationId: operationId(), price },
      });
      setPrices((current) => ({ ...current, [listingId]: String(price) }));
      setNotice('İlan fiyatı güncellendi.');
      await refreshMarket();
    } catch (error) {
      setNotice(apiErrorMessage(error));
    }
  };

  const handleCancelListing = async (listingId: string, vehicleId: string) => {
    const currentRevision = await prepare();
    if (currentRevision === null) return;
    try {
      await cancelListing.mutateAsync({ listingId });
      onPlayerListingIds(playerListedVehicleIds.filter((id) => id !== vehicleId));
      setPrices((current) => {
        const updated = { ...current };
        delete updated[listingId];
        return updated;
      });
      setNotice('Oyuncu pazarı ilanı geri çekildi.');
      await refreshMarket();
    } catch (error) {
      setNotice(apiErrorMessage(error));
    }
  };

  const handlePurchase = async (listingId: string) => {
    const expectedRevision = await prepare();
    if (expectedRevision === null) return;
    try {
      const result = await purchaseListing.mutateAsync({
        listingId,
        data: { operationId: operationId(), expectedRevision },
      });
      const applied = onApplyPlayerMarketSave(result.save as unknown as GameSave, result.revision);
      setNotice(applied
        ? 'Satın alma tamamlandı. Alışverişte %10 komisyon kesildi.'
        : 'Satın alma sunucuda tamamlandı; bu cihazın bulut eşitlemesi bekliyor.');
      await refreshMarket();
    } catch (error) {
      setNotice(apiErrorMessage(error));
    }
  };

  const busy = createListing.isPending || updateListing.isPending || cancelListing.isPending || purchaseListing.isPending;

  return (
    <div className="dealer-site-body">
      <div className="dealer-site-toolbar">
        <input
          type="search"
          placeholder="Model, kategori veya satıcı ara"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Oyuncu ilanlarında ara"
          data-testid="input-player-market-search"
        />
        <select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Araç kategorisi" data-testid="select-player-market-category">
          <option value="all">Tüm kategoriler</option>
          {[...new Set(marketListings.map((item) => String((item.vehicle as Record<string, unknown>).category ?? '')))]
            .filter(Boolean).sort().map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <select value={sort} onChange={(event) => setSort(event.target.value as Sort)} aria-label="Oyuncu ilanı sıralama" data-testid="select-player-market-sort">
          <option value="price-asc">Fiyat: düşükten yükseğe</option>
          <option value="price-desc">Fiyat: yüksekten düşüğe</option>
          <option value="year-desc">Yıl: en yeni</option>
        </select>
        <small>İşlem sunucuda güvenle tamamlanır. Alışverişte %10 komisyon uygulanır.</small>
      </div>
      {!isLoaded || marketQuery.isLoading ? (
        <p className="dealer-site-empty" role="status" data-testid="status-player-market-loading">Oyuncu ilanları yükleniyor…</p>
      ) : !isSignedIn ? (
        <p className="dealer-site-empty" role="status" data-testid="status-player-market-signin">Oyuncu pazarını kullanmak için giriş yap.</p>
      ) : (
        <>
          {marketQuery.isError && (
            <div className="dealer-player-notice" role="alert" data-testid="status-player-market-error">
              {apiErrorMessage(marketQuery.error)}
              <button type="button" className="secondary" onClick={() => void marketQuery.refetch()} data-testid="button-player-market-retry">Yeniden dene</button>
            </div>
          )}
          {notice && <p className="dealer-player-notice" role="status" data-testid="status-player-market-action">{notice}</p>}
          <div className="dealer-site-grid">
            {visibleListings.map((listing) => {
              const car = listing.vehicle as unknown as Vehicle;
              return (
                <article className="dealer-site-card" key={listing.id} data-testid={`player-listing-${listing.id}`}>
                  <CarPhoto car={{ ...car, id: `player-${listing.id}` }} />
                  <div className="dealer-site-card-body">
                    <strong>{car.name}</strong>
                    <span>{car.year} · {Number(car.km).toLocaleString('tr-TR')} km · {car.category}</span>
                    <span>Kondisyon %{Math.round(Number(car.condition))} · Yakıt %{Math.round(Number(car.fuel))}</span>
                    <span>Satıcı: {listing.sellerUsername}</span>
                    <b>{formatLira(listing.price)}</b>
                    <div className="dealer-site-actions">
                      {listing.isOwn ? (
                        <span className="dealer-site-listed">Senin ilanında</span>
                      ) : (
                        <button
                          type="button"
                          disabled={busy || money < listing.price}
                          onClick={() => void handlePurchase(listing.id)}
                          data-testid={`button-player-buy-${listing.id}`}
                        >
                          Satın al · {formatLira(listing.price)}
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
            {!marketQuery.isError && visibleListings.length === 0 && (
              <p className="dealer-site-empty" data-testid="text-player-market-empty">Aramana uyan oyuncu ilanı yok.</p>
            )}
          </div>
          <section className="dealer-site-list" aria-label="Oyuncu pazarındaki araçların">
            <h3 className="dealer-player-section-title">Kendi araçların</h3>
            {ownedCars.map((car) => {
              const listing = ownListings.find((item) => item.vehicleId === car.id);
              const blocked = car.id === activeVehicleId || ownedCars.length <= 1 || listings[car.id] !== undefined;
              return (
                <article className="dealer-site-row" key={car.id} data-testid={`player-owned-${car.id}`}>
                  <CarPhoto car={car} />
                  <div className="dealer-site-row-info">
                    <strong>{car.name}</strong>
                    <span>{car.year} · {car.km.toLocaleString('tr-TR')} km · {car.category}</span>
                    {listing && (
                      <span className="dealer-site-listed">
                        Net tahsilat {formatLira(listing.price - Math.round(listing.price * 0.1))} · %10 komisyon
                      </span>
                    )}
                    {!listing && car.id === activeVehicleId && <span>Kullandığın aracı önce değiştir.</span>}
                    {!listing && ownedCars.length <= 1 && <span>Son araç ilana konamaz.</span>}
                    {!listing && listings[car.id] !== undefined && <span>Galerinin ilanını önce geri çek.</span>}
                  </div>
                  <div className="dealer-site-row-actions">
                    {listing ? (
                      <>
                        <input
                          type="number"
                          min="1"
                          aria-label={`${car.name} oyuncu ilanı fiyatı`}
                          value={prices[listing.id] ?? String(listing.price)}
                          onChange={(event) => setPrices((current) => ({ ...current, [listing.id]: event.target.value }))}
                          data-testid={`input-player-price-${listing.id}`}
                        />
                        <button type="button" disabled={busy} onClick={() => void handleUpdateListing(listing.id, listing.price)} data-testid={`button-player-edit-${listing.id}`}>Fiyatı güncelle</button>
                        <button type="button" className="secondary" disabled={busy} onClick={() => void handleCancelListing(listing.id, car.id)} data-testid={`button-player-cancel-${listing.id}`}>İlanı geri çek</button>
                      </>
                    ) : (
                      <>
                        <input
                          type="number"
                          min="1"
                          placeholder={String(Math.round(getVehicleValue(car) / 1_000) * 1_000)}
                          aria-label={`${car.name} oyuncu pazarında satış fiyatı`}
                          value={prices[car.id] ?? ''}
                          onChange={(event) => setPrices((current) => ({ ...current, [car.id]: event.target.value }))}
                          data-testid={`input-player-list-price-${car.id}`}
                        />
                        <button
                          type="button"
                          disabled={busy || blocked}
                          onClick={() => void handleCreateListing(car)}
                          data-testid={`button-player-list-${car.id}`}
                        >
                          Oyuncu pazarına koy
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </section>
          <section className="dealer-player-history" aria-label="Oyuncu pazarı işlem geçmişi">
            <h3 className="dealer-player-section-title">Son işlemler</h3>
            {historyQuery.isLoading && <small>İşlem geçmişi yükleniyor…</small>}
            {(historyQuery.data?.trades ?? []).slice(0, 8).map((trade) => {
              const vehicleName = String((trade.vehicle as Record<string, unknown>).name ?? 'Araç');
              return (
                <div key={trade.id} data-testid={`player-trade-${trade.id}`}>
                  <span>{trade.side === 'buy' ? 'Satın aldın' : 'Sattın'} · {vehicleName}</span>
                  <strong>{formatLira(trade.price)}</strong>
                  <small>{trade.otherUsername} · Komisyon {formatLira(trade.commission)}{trade.side === 'sell' ? ` · Net ${formatLira(trade.sellerProceeds)}` : ''}</small>
                </div>
              );
            })}
            {!historyQuery.isLoading && !(historyQuery.data?.trades.length) && <small>Henüz oyuncu pazarı işlemi yok.</small>}
          </section>
        </>
      )}
    </div>
  );
}

export default function DealerComputer(props: Props) {
  const {
    money, activeVehicleId, marketCars, ownedCars, listings, buyerOffers, worldParking,
    playerListedVehicleIds, onPlayerListingIds, onPreparePlayerMarket, onApplyPlayerMarketSave,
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
        aria-label="turbora ilan sitesi"
        data-testid="dealer-computer"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="dealer-site-header">
          <div className="dealer-site-brand"><b>turbora</b><span>ilan</span></div>
          <nav>
            <button type="button" className={tab === 'market' ? 'active' : ''} onClick={() => setTab('market')} data-testid="tab-site-market">
              Satılık araçlar <em>{marketCars.length}</em>
            </button>
            <button type="button" className={tab === 'mine' ? 'active' : ''} onClick={() => setTab('mine')} data-testid="tab-site-mine">
              Galerim <em>{ownedCars.length}</em>
            </button>
            <button type="button" className={tab === 'players' ? 'active' : ''} onClick={() => setTab('players')} data-testid="tab-site-players">
              Oyuncu pazarı <em>{playerListedVehicleIds.length}</em>
            </button>
          </nav>
          <div className="dealer-site-balance"><small>Bakiye</small><strong>{formatLira(money)}</strong></div>
          <button type="button" className="dealer-site-close" onClick={onClose} aria-label="Bilgisayarı kapat" data-testid="button-close-computer">×</button>
        </header>

        {tab === 'players' ? (
          <PlayerMarketPanel
            money={money}
            activeVehicleId={activeVehicleId}
            marketCars={marketCars}
            ownedCars={ownedCars}
            listings={listings}
            playerListedVehicleIds={playerListedVehicleIds}
            onPlayerListingIds={onPlayerListingIds}
            onPreparePlayerMarket={onPreparePlayerMarket}
            onApplyPlayerMarketSave={onApplyPlayerMarketSave}
          />
        ) : tab === 'market' ? (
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
                      {playerListedVehicleIds.includes(car.id) ? (
                        <span className="dealer-site-listed">Oyuncu pazarında satışta</span>
                      ) : asking ? (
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
