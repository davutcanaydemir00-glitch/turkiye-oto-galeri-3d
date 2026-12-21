import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Link } from 'wouter';
import { useAuth, useClerk } from '@clerk/react';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import {
  getGetGameProfileQueryKey,
  getGetGameSaveQueryKey,
  getGetPlayerMarketQueryKey,
  getGetPlayerTradeHistoryQueryKey,
  useCreateGameProfile,
  useGetGameProfile,
  useGetGameSave,
  useGetPlayerMarket,
  useGetPlayerTradeHistory,
  useImportGameSave,
  updateGameSave,
  type GameSaveData,
} from '@workspace/api-client-react';
import { useQueryClient } from '@tanstack/react-query';
import { SAVE_KEY, type GameSave } from '@/game/types';
import {
  acknowledgeSnapshot, cacheOwnerKey, enqueueSnapshot, freezeHeadRequest, readJournal,
  storeJournal, type CloudJournal,
} from '@/game/cloudSaveJournal';
import './cloud-account.css';

const characters = [
  { id: 'm08', label: 'Mert', detail: 'Şehirli' },
  { id: 'm02', label: 'Arda', detail: 'Gezgin' },
  { id: 'm05', label: 'Emir', detail: 'Usta sürücü' },
  { id: 'm14', label: 'Can', detail: 'Klasikçi' },
  { id: 'f04', label: 'Ece', detail: 'Şehirli' },
  { id: 'f05', label: 'Duru', detail: 'Gezgin' },
  { id: 'f14', label: 'Ada', detail: 'Yol arkadaşı' },
] as const;
const profileSchema = z.object({
  username: z.string().trim().min(3, 'En az 3 karakter yaz.').max(20, 'En fazla 20 karakter yaz.')
    .regex(/^[\p{L}\p{N}_]+$/u, 'Harf, sayı ve alt çizgi kullan.'),
  characterId: z.enum(['m08', 'm02', 'm05', 'm14', 'f04', 'f05', 'f14']),
});
type ProfileValues = z.infer<typeof profileSchema>;

export type CloudAccountControlHandle = {
  prepareForMarket: () => Promise<number | null>;
  adoptMarketSave: (save: GameSave, revision: number) => boolean;
};

const newOperationId = () => globalThis.crypto?.randomUUID?.() ??
  `save-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;

function errorMessage(error: unknown) {
  if (typeof error === 'object' && error !== null && 'data' in error) {
    const data = (error as { data?: unknown }).data;
    if (typeof data === 'object' && data !== null && 'error' in data &&
      typeof (data as { error: unknown }).error === 'string') {
      return (data as { error: string }).error;
    }
  }
  return error instanceof Error ? error.message : 'İşlem tamamlanamadı.';
}

type Props = {
  save: GameSave;
  onApplyCloudSave: (save: GameSave) => boolean;
  localOnly: boolean;
  onResumeCloud: () => void;
  onPlayerListingIds?: (ids: string[]) => void;
};

const CloudAccountControl = forwardRef<CloudAccountControlHandle, Props>(function CloudAccountControl({
  save,
  onApplyCloudSave,
  localOnly,
  onResumeCloud,
  onPlayerListingIds,
}, ref) {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const { signOut } = useClerk();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [syncMode, setSyncMode] = useState<'unlinked' | 'linked'>('unlinked');
  const [syncStatus, setSyncStatus] = useState('Çevrimdışı kayıt açık');
  const [syncError, setSyncError] = useState('');
  const [onlineRevision, setOnlineRevision] = useState(0);
  const [connectionTick, setConnectionTick] = useState(0);
  const [blocked, setBlocked] = useState(false);
  const journalRef = useRef<CloudJournal | null>(null);
  const inFlightRef = useRef(false);
  const sendingIdRef = useRef<string | undefined>(undefined);
  const [queueTick, setQueueTick] = useState(0);
  const lastPlayerListingIdsRef = useRef('');

  const profileQuery = useGetGameProfile({
    query: { enabled: Boolean(isLoaded && isSignedIn), queryKey: getGetGameProfileQueryKey() },
  });
  const profile = profileQuery.data?.profile ?? null;
  const cloudQuery = useGetGameSave({
    query: {
      enabled: Boolean(isLoaded && isSignedIn && profile),
      queryKey: getGetGameSaveQueryKey(),
      refetchInterval: isSignedIn && profile ? 8000 : false,
    },
  });
  const marketQuery = useGetPlayerMarket({
    query: {
      enabled: Boolean(isLoaded && isSignedIn),
      queryKey: getGetPlayerMarketQueryKey(),
      refetchInterval: isSignedIn ? 8000 : false,
    },
  });
  const tradeHistoryQuery = useGetPlayerTradeHistory({
    query: {
      enabled: Boolean(isLoaded && isSignedIn),
      queryKey: getGetPlayerTradeHistoryQueryKey(),
      refetchInterval: isSignedIn ? 8000 : false,
    },
  });
  const createProfile = useCreateGameProfile();
  const importSave = useImportGameSave();
  const form = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { username: '', characterId: 'm08' },
  });

  const adoptMarketSave = useCallback((remoteSave: GameSave, revision: number) => {
    const journal = journalRef.current;
    if (!userId || !journal || syncMode !== 'linked' || blocked || localOnly) return false;
    if (revision <= journal.revision) return true;
    if (journal.entries.length || inFlightRef.current) return false;
    if (!onApplyCloudSave(remoteSave)) return false;
    const updated = { revision, base: remoteSave, entries: [] };
    try {
      storeJournal(userId, updated);
    } catch {
      setBlocked(true);
      setSyncError('Pazar işlemi buluta yansıdı ancak cihaz eşitleme kuyruğu güncellenemedi.');
      return false;
    }
    journalRef.current = updated;
    setOnlineRevision(revision);
    setSyncError('');
    setSyncStatus('Pazar işlemi diğer cihazlarla eşitlendi');
    void queryClient.invalidateQueries({ queryKey: getGetGameSaveQueryKey() });
    return true;
  }, [userId, syncMode, blocked, localOnly, onApplyCloudSave, queryClient]);

  const prepareForMarket = useCallback(async () => {
    const deadline = Date.now() + 6000;
    while (Date.now() < deadline) {
      if (!userId || !profile || syncMode !== 'linked' || blocked || localOnly || !navigator.onLine) return null;
      const journal = journalRef.current;
      if (journal && !journal.entries.length && !inFlightRef.current) return journal.revision;
      await new Promise((resolve) => window.setTimeout(resolve, 100));
    }
    return null;
  }, [userId, profile, syncMode, blocked, localOnly]);

  useImperativeHandle(ref, () => ({ prepareForMarket, adoptMarketSave }), [prepareForMarket, adoptMarketSave]);

  useEffect(() => {
    if (!onPlayerListingIds) return;
    if (!isLoaded || !isSignedIn) {
      if (lastPlayerListingIdsRef.current !== '') {
        lastPlayerListingIdsRef.current = '';
        onPlayerListingIds([]);
      }
      return;
    }
    if (!marketQuery.data) return;
    const ids = marketQuery.data.listings.filter((listing) => listing.isOwn)
      .map((listing) => listing.vehicleId).sort();
    const key = ids.join('|');
    if (key !== lastPlayerListingIdsRef.current) {
      lastPlayerListingIdsRef.current = key;
      onPlayerListingIds(ids);
    }
  }, [isLoaded, isSignedIn, marketQuery.data, onPlayerListingIds]);

  useEffect(() => {
    const journal = journalRef.current;
    const snapshot = cloudQuery.data?.snapshot;
    if (!journal || !snapshot || journal.entries.length || inFlightRef.current) return;
    const unseenTrade = (tradeHistoryQuery.data?.trades ?? []).find((trade) => {
      const tradeRevision = trade.side === 'sell' ? trade.sellerRevision : trade.buyerRevision;
      return tradeRevision > journal.revision && snapshot.revision >= tradeRevision;
    });
    if (unseenTrade) adoptMarketSave(snapshot.save as unknown as GameSave, snapshot.revision);
  }, [cloudQuery.data, tradeHistoryQuery.data, adoptMarketSave, queueTick, onlineRevision]);

  useEffect(() => {
    if (localOnly) {
      setSyncMode('unlinked');
      setSyncStatus('Yeni oyun yalnızca bu cihazda');
      return;
    }
    if (!userId) return;
    if (journalRef.current) return;
    let localJournal: CloudJournal | null;
    try {
      // The journal is already scoped to this authenticated identity. Restoring
      // it must not wait for profile/save requests, which fail when offline.
      localJournal = readJournal(userId);
    } catch (error) {
      setSyncError(errorMessage(error));
      return;
    }
    if (!localJournal) {
      setSyncMode('unlinked');
      return;
    }
    journalRef.current = localJournal;
    setOnlineRevision(localJournal.revision);
    setSyncMode('linked');
    setSyncStatus(navigator.onLine ? 'Bulut kaydı eşitleniyor' : 'Çevrimdışı; değişiklikler sıraya alınıyor');
  }, [userId, localOnly]);

  useEffect(() => {
    if (!userId || localOnly || !cloudQuery.data?.snapshot) return;
    const snapshot = cloudQuery.data.snapshot;
    const localJournal = journalRef.current;
    if (!localJournal) {
      setSyncStatus('Bulut kaydı hazır; bu cihaza henüz bağlanmadı');
      return;
    }
    // An earlier GET may complete after our own PUT; do not treat that stale
    // response as another device's newer save.
    if (localJournal.revision < snapshot.revision && !localJournal.entries.length) {
      setSyncMode('unlinked');
      setBlocked(true);
      setOnlineRevision(snapshot.revision);
      setSyncStatus('Başka bir cihazda kayıt değişmiş');
      setSyncError('Yerel ve bulut kayıtları farklı. Veri kaybını önlemek için bulut kaydını inceleyip bu cihaza yükle.');
      return;
    }
  }, [userId, cloudQuery.data, localOnly]);

  useEffect(() => {
    const onOnline = () => setConnectionTick((tick) => tick + 1);
    const retryTimer = window.setInterval(onOnline, 5000);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOnline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOnline);
      window.clearInterval(retryTimer);
    };
  }, []);

  useEffect(() => {
    if (!userId || syncMode !== 'linked' || blocked || localOnly) return;
    const journal = journalRef.current;
    if (!journal) return;
    try {
      const updated = enqueueSnapshot(journal, save, sendingIdRef.current);
      if (updated !== journal) {
        storeJournal(userId, updated);
        journalRef.current = updated;
        setQueueTick((tick) => tick + 1);
      }
    } catch {
      setBlocked(true);
      setSyncError('Cihazda eşitleme kuyruğu saklanamadı. Bulut kaydı korunuyor; depolama alanını kontrol et.');
    }
  }, [save, syncMode, userId, blocked, localOnly]);

  useEffect(() => {
    if (!userId || syncMode !== 'linked' || blocked || localOnly || inFlightRef.current) return;
    const pending = journalRef.current;
    if (!pending?.entries.length) return;
    if (!navigator.onLine) {
      setSyncStatus('Çevrimdışı; kayıt bu cihazda tutuluyor');
      return;
    }
    const journal = freezeHeadRequest(pending);
    try {
      storeJournal(userId, journal);
      journalRef.current = journal;
    } catch {
      setBlocked(true);
      setSyncError('Gönderilecek işlem cihazda sabitlenemedi. Kayıt gönderilmedi; depolama alanını kontrol et.');
      return;
    }
    const entry = journal.entries[0];
    inFlightRef.current = true;
    sendingIdRef.current = entry.id;
    setSyncStatus('Bulut kaydı güncelleniyor');
    void updateGameSave({
      operationId: entry.id,
      expectedRevision: entry.attemptedRevision!,
      save: { ...journal.base, ...entry.patch } as unknown as GameSaveData,
    }).then((result) => {
      const current = journalRef.current!;
      const updated = acknowledgeSnapshot(current, entry.id, result.revision);
      storeJournal(userId, updated);
      journalRef.current = updated;
      setOnlineRevision(result.revision);
      setSyncError('');
      setSyncStatus(updated.entries.length ? 'Bekleyen değişiklikler yükleniyor' : 'Bulut kaydı güncel');
    }).catch((error: unknown) => {
      const status = (error as { status?: number }).status;
      setSyncError(errorMessage(error));
      if (status === 400 || status === 409 || status === 413) {
        setBlocked(true);
        setSyncMode('unlinked');
        setSyncStatus('Eşitleme durdu; kayıtlar korunuyor');
        void queryClient.invalidateQueries({ queryKey: getGetGameSaveQueryKey() });
      } else {
        setSyncStatus('Bağlantı bekleniyor; yerel kayıt korunuyor');
      }
    }).finally(() => {
      inFlightRef.current = false;
      sendingIdRef.current = undefined;
      // Only another successful acknowledgement or the retry clock starts the next send.
    });
  }, [syncMode, userId, blocked, localOnly, connectionTick, queueTick, onlineRevision, queryClient]);

  const beginImport = () => {
    if (!userId) return;
    const pendingKey = `drivex-pending-import:${userId}`;
    let intent: { operationId: string; save: GameSave };
    try {
      const stored = localStorage.getItem(pendingKey);
      intent = stored ? JSON.parse(stored) : { operationId: newOperationId(), save };
      if (!intent?.operationId || intent.save?.version !== 1) throw new Error('invalid pending import');
      // Retain both payload and id if the server commits but its response is lost.
      localStorage.setItem(pendingKey, JSON.stringify(intent));
    } catch {
      setSyncError('Aktarım hazırlığı cihazda saklanamadı. Yerel kayıt değiştirilmedi.');
      return;
    }
    setSyncError('');
    setSyncStatus('Mevcut kayıt buluta aktarılıyor');
    importSave.mutate({
      data: { operationId: intent.operationId, save: intent.save as unknown as GameSaveData },
    }, {
      onSuccess: (result) => {
        const journal = { revision: result.revision, base: intent.save, entries: [] };
        try {
          storeJournal(userId, journal);
          localStorage.setItem(cacheOwnerKey, userId);
          localStorage.removeItem(pendingKey);
          journalRef.current = journal;
          onResumeCloud();
        } catch {
          setSyncError('Bulut aktarımı tamamlandı fakat cihazdaki eşitleme kuyruğu saklanamadı. Depolama alanını kontrol et.');
          setBlocked(true);
          void queryClient.invalidateQueries({ queryKey: getGetGameSaveQueryKey() });
          return;
        }
        setSyncMode('linked');
        setBlocked(false);
        setSyncStatus('Bulut kaydı güncel');
        setOnlineRevision(result.revision);
        void queryClient.invalidateQueries({ queryKey: getGetGameSaveQueryKey() });
      },
      onError: (error) => {
        setSyncStatus('Buluta aktarım başarısız');
        setSyncError(errorMessage(error));
      },
    });
  };

  const loadCloudSave = () => {
    if (!userId || !cloudQuery.data?.snapshot) return;
    const snapshot = cloudQuery.data.snapshot;
    try {
      // Keep a recoverable copy before the explicit replacement.
      localStorage.setItem('drivex-before-cloud-load', localStorage.getItem(SAVE_KEY) ?? JSON.stringify(save));
      if (!onApplyCloudSave(snapshot.save as unknown as GameSave)) return;
      const journal = { revision: snapshot.revision, base: snapshot.save as unknown as GameSave, entries: [] };
      storeJournal(userId, journal);
      localStorage.setItem(cacheOwnerKey, userId);
      journalRef.current = journal;
    } catch {
      setSyncError('Yerel yedek saklanamadı; bulut kaydı yüklenmedi.');
      return;
    }
    setOnlineRevision(snapshot.revision);
    setBlocked(false);
    setSyncMode('linked');
    setSyncStatus('Bulut kaydı yüklendi');
    setSyncError('');
    onResumeCloud();
    setOpen(false);
  };

  const submitProfile = form.handleSubmit(async (values) => {
    setSyncError('');
    try {
      const created = await createProfile.mutateAsync({ data: values });
      queryClient.setQueryData(getGetGameProfileQueryKey(), { profile: created });
      setSyncStatus('Profil oluşturuldu');
    } catch (error) {
      setSyncError(errorMessage(error));
    }
  });

  const buttonLabel = !isLoaded
    ? 'Hesap…'
    : isSignedIn
      ? profile?.username ?? 'Profili tamamla'
      : 'Hesap aç';

  return (
    <div className="cloud-account">
      <button
        className={`cloud-account-trigger ${isSignedIn ? 'cloud-account-trigger-signed' : ''} ${syncError ? 'cloud-account-trigger-warning' : ''}`}
        title={syncError || syncStatus}
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        data-testid="button-account"
        onClick={() => setOpen((value) => !value)}
      >
        <span className="account-presence" />
        <span>{buttonLabel}</span>
      </button>
      {open && (
        <section className="cloud-account-panel" role="dialog" aria-label="Oyuncu hesabı" data-testid="panel-account">
          <header className="cloud-account-heading">
            <div>
              <span className="account-kicker">TURBORA HESABI</span>
              <h2>{isSignedIn ? profile?.username ?? 'Oyuncu profilin' : 'İlerlemeni koru'}</h2>
            </div>
            <button type="button" className="account-close" aria-label="Hesap panelini kapat" onClick={() => setOpen(false)} data-testid="button-close-account">×</button>
          </header>

          {!isLoaded && <p className="account-status" role="status">Hesap bilgileri yükleniyor…</p>}
          {isLoaded && !isSignedIn && (
            <>
              <p>Kaydını hesabına bağla ve başka cihazlarda sürdür. İstersen oyuna çevrimdışı devam edebilirsin.</p>
              <div className="account-actions">
                <Link className="account-primary" href="/sign-in" data-testid="link-account-sign-in">Giriş yap</Link>
                <Link className="account-secondary" href="/sign-up" data-testid="link-account-sign-up">Hesap oluştur</Link>
              </div>
            </>
          )}
          {isLoaded && isSignedIn && profileQuery.isLoading && (
            <p className="account-status" role="status">Profil kontrol ediliyor…</p>
          )}
          {profileQuery.isError && <p className="account-error" role="alert">{errorMessage(profileQuery.error)}</p>}
          {isLoaded && isSignedIn && !profileQuery.isLoading && !profileQuery.isError && !profile && (
            <form className="account-profile-form" onSubmit={submitProfile}>
              <p>Bir oyuncu adı seç ve karakterini belirle. Mevcut kayıt bundan sonra ayrıca buluta aktarılır.</p>
              <label htmlFor="account-username">Oyuncu adı</label>
              <input id="account-username" autoComplete="nickname" maxLength={20} {...form.register('username')} data-testid="input-account-username" />
              {form.formState.errors.username?.message && <small className="account-error">{form.formState.errors.username.message}</small>}
              <label htmlFor="account-character">Karakter</label>
              <select id="account-character" {...form.register('characterId')} data-testid="select-account-character">
                {characters.map((character) => (
                  <option key={character.id} value={character.id}>{character.label} · {character.detail}</option>
                ))}
              </select>
              <button className="account-primary" type="submit" disabled={createProfile.isPending} data-testid="button-create-account-profile">
                {createProfile.isPending ? 'Oluşturuluyor…' : 'Oyuncu profilini oluştur'}
              </button>
            </form>
          )}
          {syncError && !profile && <p className="account-error" role="alert">{syncError}</p>}
          {isLoaded && isSignedIn && profile && (
            <div className="account-cloud-content">
              <div className="account-character-card">
                <span className="account-character-avatar">{characters.find((item) => item.id === profile.characterId)?.label.slice(0, 1) ?? 'D'}</span>
                <span><strong>{characters.find((item) => item.id === profile.characterId)?.label ?? 'Oyuncu'}</strong><small>Oyuncu karakteri</small></span>
              </div>
              {cloudQuery.isLoading && <p className="account-status">Bulut kaydı kontrol ediliyor…</p>}
              {cloudQuery.isError && <p className="account-error" role="alert">{errorMessage(cloudQuery.error)}</p>}
              {!cloudQuery.isLoading && cloudQuery.data?.snapshot === null && (
                <>
                  <p className="account-status">Henüz bulut kaydı yok. Bu işlem mevcut yerel kaydının bir kopyasını hesaba taşır; telefondaki kayıt silinmez.</p>
                  <button className="account-primary" type="button" onClick={beginImport} disabled={importSave.isPending} data-testid="button-import-local-save">
                    {importSave.isPending ? 'Aktarılıyor…' : 'Bu cihazdaki kaydı buluta aktar'}
                  </button>
                </>
              )}
              {!cloudQuery.isLoading && cloudQuery.data?.snapshot && syncMode === 'unlinked' && (
                <>
                  <p className="account-status">Bulutta kayıtlı bir ilerleme var. Yüklemek bu cihazdaki ilerlemenin yerini alır; önce mevcut yerel kayıt tarayıcıda kalır.</p>
                  <button className="account-primary" type="button" onClick={loadCloudSave} data-testid="button-load-cloud-save">Bulut kaydını bu cihaza yükle</button>
                </>
              )}
              {syncMode === 'linked' && (
                <>
                  <p className="account-status" role="status" data-testid="status-cloud-save">{syncStatus}{onlineRevision ? ` · kayıt ${onlineRevision}` : ''}</p>
                  <p className="account-small-note">Oyun yerel olarak da kaydedilir. Bağlantı yoksa değişiklikler cihazında bekler.</p>
                </>
              )}
              {syncError && <p className="account-error" role="alert" data-testid="status-cloud-error">{syncError}</p>}
              <button className="account-secondary account-signout" type="button" onClick={() => void signOut()} data-testid="button-account-sign-out">Hesaptan çık</button>
            </div>
          )}
        </section>
      )}
    </div>
  );
});

export default CloudAccountControl;
