import { useAuth } from '@clerk/react';
import { Copy, MessageCircle, Radio, Trophy, Users, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Vehicle } from '@/game/types';
import type { MultiplayerBridge, MultiplayerChatMessage, MultiplayerMode, MultiplayerPlayer, MultiplayerRoom, MultiplayerMotion } from '@/game/multiplayerTypes';
import './multiplayer-control.css';

const LAST_ROOM_KEY = 'drivex-multiplayer-room';
const inviteFromUrl = new URLSearchParams(window.location.search).get('room')?.slice(0, 12) ?? '';
function errorText(value: unknown) {
  return typeof value === 'string' ? value : 'Bağlantı kurulamadı.';
}

export function useMultiplayerControl(profile: { userId: string } | null, vehicle: Vehicle, enabled = true) {
  const { isLoaded, isSignedIn, userId, getToken } = useAuth();
  const [bridge] = useState<MultiplayerBridge>(() => ({
    remotePlayersRef: { current: [] },
    selfPlayerIdRef: { current: '' },
    connectedRef: { current: false },
    roomModeRef: { current: null },
    checkpointRef: { current: null },
    publish: () => {},
  }));
  const [vehicleRef] = useState(() => ({ current: vehicle }));
  vehicleRef.current = vehicle;
  const socketRef = useRef<WebSocket | null>(null);
  const authRef = useRef(false);
  const disposedRef = useRef(false);
  const reconnectRef = useRef<number | null>(null);
  const reconnectDelayRef = useRef(500);
  const publishAtRef = useRef(0);
  const modeRef = useRef<MultiplayerMode>('world');
  const roomIdRef = useRef(userId ? localStorage.getItem(`${LAST_ROOM_KEY}:${userId}`) ?? '' : '');
  const inviteRef = useRef(inviteFromUrl);
  const [status, setStatus] = useState('Çevrimdışı');
  const [error, setError] = useState('');
  const [rooms, setRooms] = useState<MultiplayerRoom[]>([]);
  const [room, setRoom] = useState<MultiplayerRoom | null>(null);
  const [players, setPlayers] = useState<MultiplayerPlayer[]>([]);
  const [messages, setMessages] = useState<MultiplayerChatMessage[]>([]);
  const [open, setOpen] = useState(false);
  const [chatDraft, setChatDraft] = useState('');
  const [inviteDraft, setInviteDraft] = useState('');
  const [copied, setCopied] = useState(false);

  const send = useCallback((message: Record<string, unknown>) => {
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }, []);
  bridge.publish = useCallback((motion: MultiplayerMotion) => {
    const now = performance.now();
    if (now - publishAtRef.current < 95 || !bridge.connectedRef.current) return;
    publishAtRef.current = now;
    send({ type: 'move', motion, vehicle: {
      id: vehicleRef.current.id, category: vehicleRef.current.category,
      visualProfile: vehicleRef.current.visualProfile, color: vehicleRef.current.color,
    } });
  }, [bridge, send]);

  useEffect(() => {
    if (!enabled || !isLoaded || !isSignedIn || !userId || !profile) {
      setStatus(!enabled ? 'İstanbul bölgesinde bağlanır' : !isLoaded ? 'Hesap bekleniyor' : isSignedIn ? 'Oyuncu profili gerekli' : 'Hesapla giriş yap');
      bridge.connectedRef.current = false;
      bridge.remotePlayersRef.current = [];
      bridge.roomModeRef.current = null;
      bridge.checkpointRef.current = null;
      return;
    }
    disposedRef.current = false;
    roomIdRef.current = localStorage.getItem(`${LAST_ROOM_KEY}:${userId}`) ?? '';
    if (!roomIdRef.current) modeRef.current = 'world';
    let closedByEffect = false;
    const connect = async () => {
      if (disposedRef.current || closedByEffect) return;
      setStatus('Bağlanıyor');
      try {
        const token = await getToken();
        if (!token) throw new Error('Giriş oturumunu yenile ve tekrar dene.');
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const socket = new WebSocket(`${protocol}//${window.location.host}${import.meta.env.BASE_URL}ws/multiplayer`);
        socketRef.current = socket;
        socket.onopen = () => socket.send(JSON.stringify({
          type: 'authenticate', token,
          vehicle: {
            id: vehicleRef.current.id, category: vehicleRef.current.category,
            visualProfile: vehicleRef.current.visualProfile, color: vehicleRef.current.color,
          },
        }));
        socket.onmessage = (event) => {
          let packet: Record<string, unknown>;
          try { packet = JSON.parse(String(event.data)) as Record<string, unknown>; } catch { return; }
          if (packet.type === 'authenticated') {
            authRef.current = true;
            reconnectDelayRef.current = 500;
            setStatus('Bağlandı');
            bridge.connectedRef.current = true;
            setError('');
            const inviteCode = inviteRef.current;
            const remembered = roomIdRef.current;
            send(inviteCode ? { type: 'join', inviteCode, vehicle: vehicleRef.current } :
              remembered ? { type: 'join', roomId: remembered, vehicle: vehicleRef.current } :
                { type: 'join', mode: modeRef.current, vehicle: vehicleRef.current });
            inviteRef.current = '';
          } else if (packet.type === 'rooms' && Array.isArray(packet.rooms)) {
            setRooms(packet.rooms as MultiplayerRoom[]);
          } else if (packet.type === 'joined' && packet.room) {
            const joined = packet.room as MultiplayerRoom;
            if (roomIdRef.current && roomIdRef.current !== joined.id) setMessages([]);
            bridge.selfPlayerIdRef.current = String(packet.playerId ?? '');
            bridge.roomModeRef.current = joined.mode;
            bridge.checkpointRef.current = joined.mode === 'race' ? 0 : null;
            roomIdRef.current = joined.id;
            modeRef.current = joined.mode;
            localStorage.setItem(`${LAST_ROOM_KEY}:${userId}`, joined.id);
            setRoom(joined);
            setStatus(joined.mode === 'race' ? 'Yarış odasında' : 'İstanbul odasında');
            setError('');
          } else if (packet.type === 'snapshot' && Array.isArray(packet.players)) {
            const current = packet.players as MultiplayerPlayer[];
            setPlayers(current);
            bridge.remotePlayersRef.current = current.filter((item) => item.playerId !== bridge.selfPlayerIdRef.current);
            const self = current.find((item) => item.playerId === bridge.selfPlayerIdRef.current);
            bridge.checkpointRef.current = bridge.roomModeRef.current === 'race' && self
              ? self.checkpointIndex ?? 0 : null;
            if (packet.room) setRoom(packet.room as MultiplayerRoom);
          } else if (packet.type === 'chat' && packet.message) {
            setMessages((current) => [...current.slice(-29), packet.message as MultiplayerChatMessage]);
          } else if (packet.type === 'error') {
            setError(errorText(packet.message));
          } else if (packet.type === 'moveRejected') {
            setError('Hareket doğrulanamadı; bağlantı tazeleniyor.');
          }
        };
        socket.onerror = () => setStatus('Bağlantı sorunu');
        socket.onclose = () => {
          authRef.current = false;
          bridge.connectedRef.current = false;
          bridge.remotePlayersRef.current = [];
          bridge.roomModeRef.current = null;
          bridge.checkpointRef.current = null;
          setPlayers([]);
          if (socketRef.current === socket) socketRef.current = null;
          if (closedByEffect || disposedRef.current) return;
          setStatus('Yeniden bağlanıyor');
          reconnectRef.current = window.setTimeout(() => {
            reconnectDelayRef.current = Math.min(8000, reconnectDelayRef.current * 1.7);
            void connect();
          }, reconnectDelayRef.current);
        };
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'Bağlantı kurulamadı.');
        setStatus('Yeniden bağlanıyor');
        reconnectRef.current = window.setTimeout(() => {
          reconnectDelayRef.current = Math.min(8000, reconnectDelayRef.current * 1.7);
          void connect();
        }, reconnectDelayRef.current);
      }
    };
    void connect();
    return () => {
      closedByEffect = true;
      disposedRef.current = true;
      if (reconnectRef.current !== null) window.clearTimeout(reconnectRef.current);
      socketRef.current?.close();
      socketRef.current = null;
      authRef.current = false;
      bridge.connectedRef.current = false;
      bridge.roomModeRef.current = null;
      bridge.checkpointRef.current = null;
    };
  }, [bridge, enabled, getToken, isLoaded, isSignedIn, profile, send, userId]);
  const joinRoom = (nextMode: MultiplayerMode, roomId?: string, inviteCode?: string) => {
    modeRef.current = nextMode;
    send({ type: 'join', mode: nextMode, ...(roomId ? { roomId } : {}), ...(inviteCode ? { inviteCode } : {}), vehicle: vehicleRef.current });
  };
  const sendChat = () => {
    const text = chatDraft.trim();
    if (!text) return;
    send({ type: 'chat', text });
    setChatDraft('');
  };
  const joinByInviteCode = () => {
    const inviteCode = inviteDraft.trim().toUpperCase();
    if (!inviteCode) return;
    send({ type: 'join', inviteCode });
    setInviteDraft('');
  };
  const copyInvite = async () => {
    if (!room) return;
    try {
      const link = new URL(window.location.href);
      link.searchParams.set('room', room.inviteCode);
      await navigator.clipboard.writeText(link.toString());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError(`Davet kodu: ${room.inviteCode}`);
    }
  };

  return {
    bridge,
    control: (
      <div className="multiplayer-control">
        <button className={`multiplayer-trigger ${bridge.connectedRef.current ? 'is-connected' : ''}`} type="button"
          data-testid="button-multiplayer-open" aria-expanded={open} aria-label="Çok oyunculu odaları aç" onClick={() => setOpen((value) => !value)}>
          <Radio size={15} /><span>Çok oyunculu</span><i className="multiplayer-dot" />
          {room && <b>{room.players}/8</b>}
        </button>
        {open && <section className="multiplayer-panel" data-testid="panel-multiplayer" aria-label="Çok oyunculu odalar">
          <header><div><span>TURBORA ÇEVRİMİÇİ</span><strong>{room?.title ?? 'Odalar'}</strong></div>
            <button type="button" data-testid="button-multiplayer-close" aria-label="Paneli kapat" onClick={() => setOpen(false)}><X size={16} /></button></header>
          <div className="multiplayer-status" data-testid="status-multiplayer"><i className={bridge.connectedRef.current ? 'online' : ''} />{status}
            {room && <span data-testid="text-room-player-count"><Users size={13} />{room.players}/{room.capacity}</span>}
          </div>
          {room && <div className="multiplayer-invite">
            <span><small>DAVET KODU</small><strong>{room.inviteCode}</strong></span>
            <button type="button" data-testid="button-multiplayer-share" onClick={() => void copyInvite()} aria-label="Davet bağlantısını kopyala"><Copy size={14} />{copied ? 'Kopyalandı' : 'Paylaş'}</button>
          </div>}
          {room?.mode === 'race' && <div className={`multiplayer-race race-${room.status}`}>
            <Trophy size={14} /><span>{room.status === 'countdown' ? 'Yarış 5 saniye içinde başlıyor' :
              room.status === 'racing' ? `Yarış başladı · ${Math.min(bridge.checkpointRef.current ?? 0, 4) === 4 ? 'Bitiş çizgisi' : `Kontrol noktası ${(bridge.checkpointRef.current ?? 0) + 1}/4`}` :
                room.status === 'finished' ? 'Yarış tamamlandı' : 'Yarışçı bekleniyor'}</span>
            {room.finishers.map((finisher) => <small key={finisher.playerId}>{finisher.place}. {finisher.username}</small>)}
          </div>}
          <div className="multiplayer-join-actions">
            <button type="button" data-testid="button-join-world-room" onClick={() => joinRoom('world')}>İstanbul odasına katıl</button>
            <button type="button" data-testid="button-join-race-room" onClick={() => joinRoom('race')}>Yarış başlat / katıl</button>
          </div>
          <form className="multiplayer-invite-join" onSubmit={(event) => { event.preventDefault(); joinByInviteCode(); }}>
            <input data-testid="input-invite-code" value={inviteDraft} onChange={(event) => setInviteDraft(event.target.value.slice(0, 12))}
              maxLength={12} placeholder="Davet kodu gir" aria-label="Davet kodu" />
            <button type="submit" data-testid="button-join-invite" disabled={!bridge.connectedRef.current || !inviteDraft.trim()}>Kodu kullan</button>
          </form>
          <div className="multiplayer-room-list">
            <div className="multiplayer-section-title"><Users size={13} />Açık odalar</div>
            {rooms.filter((item) => item.players < item.capacity).slice(0, 6).map((item) => (
              <button key={item.id} type="button" data-testid={`button-join-room-${item.id}`} onClick={() => joinRoom(item.mode, item.id)}>
                <span><strong>{item.title}</strong><small>{item.mode === 'race' ? 'Yarış' : 'Serbest sürüş'} · {item.players}/{item.capacity}</small></span>
                <b>Katıl</b>
              </button>
            ))}
            {!rooms.length && <small className="multiplayer-muted">Oda listesi yükleniyor…</small>}
          </div>
          <div className="multiplayer-chat">
            <div className="multiplayer-section-title"><MessageCircle size={13} />Oda sohbeti</div>
            <div className="multiplayer-chat-lines" role="log" aria-live="polite">
              {messages.slice(-12).map((item, index) => <p key={`${item.sentAt}-${index}`}><strong>{item.username}</strong> {item.text}</p>)}
              {!messages.length && <small>Odana katılanlarla kısa mesajlaş.</small>}
            </div>
            <form onSubmit={(event) => { event.preventDefault(); sendChat(); }}>
              <input data-testid="input-room-chat" value={chatDraft} onChange={(event) => setChatDraft(event.target.value)} maxLength={160} placeholder="Mesaj yaz…" aria-label="Sohbet mesajı" />
              <button type="submit" data-testid="button-send-room-chat" disabled={!bridge.connectedRef.current || !chatDraft.trim()}>Gönder</button>
            </form>
          </div>
          {error && <p className="multiplayer-error" data-testid="text-multiplayer-error" role="status">{error}</p>}
        </section>}
      </div>
    ),
  };
}

