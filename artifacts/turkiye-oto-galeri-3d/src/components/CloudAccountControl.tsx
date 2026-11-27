import { useEffect, useRef, useState } from 'react';
import { Link } from 'wouter';
import { useAuth, useClerk } from '@clerk/react';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import {
  getGetGameProfileQueryKey,
  getGetGameSaveQueryKey,
  useCreateGameProfile,
  useGetGameProfile,
  useGetGameSave,
  useImportGameSave,
  useUpdateGameSave,
  type GameSaveData,
} from '@workspace/api-client-react';
import { useQueryClient } from '@tanstack/react-query';
import type { GameSave } from '@/game/types';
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
type PendingSave = { operationId: string; expectedRevision: number; save: GameSave };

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

function readLinkState(userId: string) {
  try {
    const value = localStorage.getItem(`drivex-cloud-link:${userId}`);
    if (!value) return null;
    const parsed = JSON.parse(value) as { revision?: unknown; userId?: unknown };
    return parsed.userId === userId && Number.isInteger(parsed.revision)
      ? { userId, revision: parsed.revision as number }
      : null;
  } catch {
    return null;
  }
}

function writeLinkState(userId: string, revision: number) {
  localStorage.setItem(`drivex-cloud-link:${userId}`, JSON.stringify({ userId, revision }));
}

function readPending(userId: string): PendingSave | null {
  try {
    const raw = localStorage.getItem(`drivex-cloud-pending:${userId}`);
    if (!raw) return null;
    const pending = JSON.parse(raw) as PendingSave;
    if (
      typeof pending.operationId === 'string' &&
      Number.isInteger(pending.expectedRevision) &&
      pending.save &&
      typeof pending.save === 'object'
    ) return pending;
  } catch {
    return null;
  }
  return null;
}

function persistPending(userId: string, pending: PendingSave) {
  localStorage.setItem(`drivex-cloud-pending:${userId}`, JSON.stringify(pending));
}

function clearPending(userId: string) {
  localStorage.removeItem(`drivex-cloud-pending:${userId}`);
}

export default function CloudAccountControl({
  save,
  onApplyCloudSave,
}: {
  save: GameSave;
  onApplyCloudSave: (save: GameSave) => void;
}) {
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
  const revisionRef = useRef(0);
  const lastSyncedSaveRef = useRef('');
  const inFlightRef = useRef(false);

  const profileQuery = useGetGameProfile({
    query: { enabled: Boolean(isLoaded && isSignedIn), queryKey: getGetGameProfileQueryKey() },
  });
  const profile = profileQuery.data?.profile ?? null;
  const cloudQuery = useGetGameSave({
    query: { enabled: Boolean(isLoaded && isSignedIn && profile), queryKey: getGetGameSaveQueryKey() },
  });
  const createProfile = useCreateGameProfile();
  const importSave = useImportGameSave();
  const updateSave = useUpdateGameSave();
  const form = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { username: '', characterId: 'm08' },
  });

  useEffect(() => {
    if (!userId || !profile || !cloudQuery.data) return;
    const snapshot = cloudQuery.data.snapshot;
    const localLink = readLinkState(userId);
    if (!snapshot) {
      setSyncMode('unlinked');
      return;
    }
    if (!localLink) {
      setSyncMode('unlinked');
      setSyncStatus('Bulut kaydı hazır; bu cihaza henüz bağlanmadı');
      return;
    }
    if (localLink.revision !== snapshot.revision) {
      setSyncMode('unlinked');
      setBlocked(true);
      setOnlineRevision(snapshot.revision);
      setSyncStatus('Başka bir cihazda kayıt değişmiş');
      setSyncError('Yerel ve bulut kayıtları farklı. Veri kaybını önlemek için bulut kaydını inceleyip bu cihaza yükle.');
      return;
    }
    revisionRef.current = snapshot.revision;
    lastSyncedSaveRef.current = JSON.stringify(snapshot.save);
    setSyncMode('linked');
    setSyncStatus(navigator.onLine ? 'Bulut kaydı eşitleniyor' : 'Çevrimdışı; değişiklikler sıraya alınıyor');
  }, [userId, profile, cloudQuery.data, connectionTick]);

  useEffect(() => {
    const onOnline = () => setConnectionTick((tick) => tick + 1);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOnline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOnline);
    };
  }, []);

  useEffect(() => {
    if (!userId || !profile || syncMode !== 'linked' || blocked) return;
    const next = JSON.stringify(save);
    if (next === lastSyncedSaveRef.current) return;
    const previousPending = readPending(userId);
    const pending: PendingSave = previousPending &&
      previousPending.expectedRevision === revisionRef.current &&
      JSON.stringify(previousPending.save) === next
      ? previousPending
      : {
          operationId: newOperationId(),
          expectedRevision: revisionRef.current,
          save,
        };
    persistPending(userId, pending);
    if (!navigator.onLine) {
      setSyncStatus('Çevrimdışı; kayıt bu cihazda tutuluyor');
      return;
    }
    const timer = window.setTimeout(() => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      setSyncStatus('Bulut kaydı güncelleniyor');
      setSyncError('');
      void updateSave.mutateAsync({
        data: {
          operationId: pending.operationId,
          expectedRevision: pending.expectedRevision,
          save: pending.save as unknown as GameSaveData,
        },
      }).then((result) => {
        revisionRef.current = result.revision;
        lastSyncedSaveRef.current = next;
        writeLinkState(userId, result.revision);
        clearPending(userId);
        setOnlineRevision(result.revision);
        setSyncStatus('Bulut kaydı güncel');
      }).catch((error: unknown) => {
        const message = errorMessage(error);
        setSyncError(message);
        if (/başka bir cihaz|bulut kaydı|para veya araç/i.test(message)) {
          setBlocked(true);
          setSyncMode('unlinked');
          setSyncStatus('Eşitleme durdu; kayıtlar korunuyor');
        } else {
          setSyncStatus(navigator.onLine ? 'Sunucuya ulaşılamadı; tekrar denenecek' : 'Çevrimdışı; değişiklikler sıraya alındı');
        }
      }).finally(() => {
        inFlightRef.current = false;
        queryClient.invalidateQueries({ queryKey: getGetGameSaveQueryKey() });
      });
    }, 900);
    return () => window.clearTimeout(timer);
  }, [save, syncMode, profile, userId, blocked, connectionTick, updateSave, queryClient]);

  const beginImport = () => {
    if (!userId) return;
    setSyncError('');
    setSyncStatus('Mevcut kayıt buluta aktarılıyor');
    importSave.mutate({
      data: { operationId: newOperationId(), save: save as unknown as GameSaveData },
    }, {
      onSuccess: (result) => {
        revisionRef.current = result.revision;
        lastSyncedSaveRef.current = JSON.stringify(save);
        writeLinkState(userId, result.revision);
        clearPending(userId);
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
    onApplyCloudSave(snapshot.save as unknown as GameSave);
    revisionRef.current = snapshot.revision;
    lastSyncedSaveRef.current = JSON.stringify(snapshot.save);
    writeLinkState(userId, snapshot.revision);
    clearPending(userId);
    setOnlineRevision(snapshot.revision);
    setBlocked(false);
    setSyncMode('linked');
    setSyncStatus('Bulut kaydı yüklendi');
    setSyncError('');
    setOpen(false);
  };

  const submitProfile = form.handleSubmit((values) => {
    setSyncError('');
    createProfile.mutate({ data: values }, {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: getGetGameProfileQueryKey() });
        setSyncStatus('Profil oluşturuldu');
      },
      onError: (error) => setSyncError(errorMessage(error)),
    });
  });

  const buttonLabel = !isLoaded
    ? 'Hesap…'
    : isSignedIn
      ? profile?.username ?? 'Profili tamamla'
      : 'Hesap aç';

  return (
    <div className="cloud-account">
      <button
        className={`cloud-account-trigger ${isSignedIn ? 'cloud-account-trigger-signed' : ''}`}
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
              <span className="account-kicker">DRIVEX HESABI</span>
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
          {isLoaded && isSignedIn && !profileQuery.isLoading && !profile && (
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
}
