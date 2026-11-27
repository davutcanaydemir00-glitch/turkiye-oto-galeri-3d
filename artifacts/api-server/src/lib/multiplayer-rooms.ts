export type MultiplayerMode = "world" | "race";
export type MultiplayerMotion = {
  x: number; z: number; yaw: number; speed: number; steer: number; wheel: number;
  onFoot: boolean; walking: boolean; running: boolean;
};
export type MultiplayerIdentity = {
  userId: string;
  username: string;
  characterId: string;
  vehicle: { id: string; category: string; visualProfile: string; color: string };
};
export type MultiplayerPeer = MultiplayerIdentity & {
  playerId: string;
  motion: MultiplayerMotion;
  updatedAt: number;
};
export type RoomSummary = {
  id: string; mode: MultiplayerMode; title: string; players: number;
  capacity: 8; inviteCode: string; status: "waiting" | "countdown" | "racing" | "finished";
  countdownEndsAt?: number;
  finishers: Array<{ playerId: string; username: string; place: number }>;
};
type Room = RoomSummary & {
  members: Map<string, MultiplayerPeer>;
  nextCheckpoint: Map<string, number>;
  chatTimes: Map<string, number[]>;
  finishOrder: string[];
  emptyAt?: number;
};
type RoomPacket = { type: string; [key: string]: unknown };

export const ROOM_CAPACITY = 8;
export const MAX_SPEED_MPS = 86;
export const MAX_STATE_RATE_HZ = 12;
export const CHAT_LIMIT = 160;
const GRID_CHECKPOINTS = [
  { x: 120, z: 60 }, { x: 120, z: 0 }, { x: 60, z: 0 }, { x: 60, z: 60 },
] as const;

const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const safeMotion = (value: unknown): MultiplayerMotion | null => {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (![v.x, v.z, v.yaw, v.speed, v.steer, v.wheel].every(finite)) return null;
  if (Math.abs(v.x as number) > 510 || Math.abs(v.z as number) > 510 ||
      Math.abs(v.speed as number) > MAX_SPEED_MPS || Math.abs(v.steer as number) > 1.05 ||
      Math.abs(v.wheel as number) > 1_000_000 || typeof v.onFoot !== "boolean" ||
      typeof v.walking !== "boolean" || typeof v.running !== "boolean") return null;
  return {
    x: v.x as number, z: v.z as number, yaw: Math.atan2(Math.sin(v.yaw as number), Math.cos(v.yaw as number)),
    speed: v.speed as number, steer: v.steer as number, wheel: v.wheel as number,
    onFoot: v.onFoot, walking: v.walking, running: v.running,
  };
};

function distanceToCheckpoint(motion: MultiplayerMotion, index: number) {
  const point = GRID_CHECKPOINTS[index];
  return Math.hypot(motion.x - point.x, motion.z - point.z);
}

export class MultiplayerRooms {
  private readonly rooms = new Map<string, Room>();
  private readonly roomByUser = new Map<string, string>();
  private readonly lastRoomByUser = new Map<string, string>();
  private readonly lastMotionByUser = new Map<string, { x: number; z: number; at: number }>();
  private readonly lastPacketByUser = new Map<string, number>();
  private peerSequence = 0;
  private roomSequence = 0;
  constructor(private readonly now: () => number = Date.now) {
    this.createRoom("world");
    this.createRoom("race");
  }

  private createRoom(mode: MultiplayerMode): Room {
    const sequence = ++this.roomSequence;
    const id = `${mode}-${sequence}`;
    const inviteCode = `${(0xA00000 + sequence * 7919).toString(36).slice(-6)}`.toUpperCase();
    const room: Room = {
      id, mode, title: mode === "world" ? `İstanbul ${sequence}` : `Yarış ${sequence}`,
      players: 0, capacity: ROOM_CAPACITY, inviteCode, status: "waiting", members: new Map(),
      nextCheckpoint: new Map(), chatTimes: new Map(), finishers: [], finishOrder: [], emptyAt: this.now(),
    };
    this.rooms.set(id, room);
    return room;
  }
  private summary(room: Room): RoomSummary {
    return {
      id: room.id, mode: room.mode, title: room.title, players: room.members.size,
      capacity: ROOM_CAPACITY, inviteCode: room.inviteCode, status: room.status,
      ...(room.countdownEndsAt ? { countdownEndsAt: room.countdownEndsAt } : {}),
      finishers: room.finishers,
    };
  }
  listRooms(): RoomSummary[] {
    for (const mode of ["world", "race"] as const) {
      if (![...this.rooms.values()].some((room) => room.mode === mode && room.members.size < ROOM_CAPACITY)) this.createRoom(mode);
    }
    return [...this.rooms.values()].map((room) => this.summary(room));
  }
  getRoomForUser(userId: string) {
    const id = this.roomByUser.get(userId);
    return id ? this.rooms.get(id) : undefined;
  }
  peers(room: Room, excludeUserId?: string) {
    return [...room.members.values()].filter((peer) => peer.userId !== excludeUserId);
  }
  updateVehicle(userId: string, vehicle: MultiplayerIdentity["vehicle"]) {
    const peer = this.getRoomForUser(userId)?.members.get(userId);
    if (!peer || !vehicle || typeof vehicle.id !== "string" || typeof vehicle.color !== "string") return false;
    if (peer.vehicle.id === vehicle.id && peer.vehicle.color === vehicle.color &&
        peer.vehicle.visualProfile === vehicle.visualProfile && peer.vehicle.category === vehicle.category) return false;
    peer.vehicle = vehicle;
    return true;
  }
  join(identity: MultiplayerIdentity, options: { mode?: MultiplayerMode; roomId?: string; inviteCode?: string } = {}) {
    const mode = options.mode === "race" ? "race" : "world";
    const existing = this.getRoomForUser(identity.userId);
    let room = options.inviteCode
      ? [...this.rooms.values()].find((candidate) => candidate.inviteCode === options.inviteCode?.toUpperCase())
      : options.roomId ? this.rooms.get(options.roomId) : undefined;
    if (!room && !options.inviteCode && !options.roomId) {
      const previous = this.rooms.get(this.lastRoomByUser.get(identity.userId) ?? "");
      if (previous?.mode === mode && previous.members.size < ROOM_CAPACITY) room = previous;
    }
    if (!room && !options.inviteCode && !options.roomId) {
      room = this.listRooms().map(({ id }) => this.rooms.get(id)!)
        .find((candidate) => candidate.mode === mode && candidate.members.size < ROOM_CAPACITY);
    }
    if (!room || room.members.size - (existing?.id === room.id ? 1 : 0) >= ROOM_CAPACITY) return null;
    if (options.mode && room.mode !== options.mode) return null;
    if (room.mode === "race" && room.status === "finished") {
      room.status = "waiting"; room.finishOrder = []; room.finishers = [];
      delete room.countdownEndsAt;
      room.members.forEach((_, userId) => room.nextCheckpoint.set(userId, 0));
    }
    this.leave(identity.userId);
    const peer: MultiplayerPeer = {
      ...identity, playerId: `p-${++this.peerSequence}`,
      motion: { x: 65, z: 60, yaw: 0, speed: 0, steer: 0, wheel: 0, onFoot: false, walking: false, running: false },
      updatedAt: this.now(),
    };
    delete room.emptyAt;
    room.members.set(identity.userId, peer);
    room.nextCheckpoint.set(identity.userId, 0);
    this.roomByUser.set(identity.userId, room.id);
    this.lastRoomByUser.set(identity.userId, room.id);
    if (room.mode === "race" && room.members.size >= 2 && room.status === "waiting") {
      room.status = "countdown";
      room.countdownEndsAt = this.now() + 5_000;
    }
    this.listRooms();
    return { room, peer, peers: this.peers(room, identity.userId) };
  }
  leave(userId: string) {
    const roomId = this.roomByUser.get(userId);
    const room = roomId ? this.rooms.get(roomId) : undefined;
    if (!room) return null;
    const peer = room.members.get(userId) ?? null;
    room.members.delete(userId);
    if (room.members.size === 0) room.emptyAt = this.now();
    room.nextCheckpoint.delete(userId);
    room.chatTimes.delete(userId);
    this.roomByUser.delete(userId);
    this.lastMotionByUser.delete(userId);
    this.lastPacketByUser.delete(userId);
    if (room.status === "countdown" && room.members.size < 2) {
      room.status = "waiting"; delete room.countdownEndsAt;
    }
    if (room.status === "racing" && room.members.size === 0) {
      room.status = "finished";
    }
    return { room, peer };
  }
  updateMotion(userId: string, raw: unknown) {
    const room = this.getRoomForUser(userId);
    const peer = room?.members.get(userId);
    const motion = safeMotion(raw);
    if (!room || !peer || !motion) return { accepted: false as const, reason: "invalid" as const };
    const at = this.now();
    const priorPacket = this.lastPacketByUser.get(userId) ?? 0;
    if (at - priorPacket < 1000 / MAX_STATE_RATE_HZ) return { accepted: false as const, reason: "rate" as const };
    const previous = this.lastMotionByUser.get(userId);
    const initializing = !previous;
    if (previous) {
      const elapsed = Math.max(.08, (at - previous.at) / 1000);
      const maxDistance = Math.min(35, Math.max(4, (motion.onFoot ? 8 : Math.max(Math.abs(motion.speed), Math.abs(peer.motion.speed)) + 5) * elapsed * 1.6 + 2));
      if (Math.hypot(motion.x - previous.x, motion.z - previous.z) > maxDistance) {
        return { accepted: false as const, reason: "teleport" as const };
      }
    }
    this.lastPacketByUser.set(userId, at);
    this.lastMotionByUser.set(userId, { x: motion.x, z: motion.z, at });
    peer.motion = motion;
    peer.updatedAt = at;
    if (room.status === "countdown" && at >= (room.countdownEndsAt ?? Infinity)) room.status = "racing";
    if (!initializing && room.mode === "race" && room.status === "racing" && !room.finishOrder.includes(userId)) {
      const next = room.nextCheckpoint.get(userId) ?? 0;
      if (next < GRID_CHECKPOINTS.length && distanceToCheckpoint(motion, next) < 13) {
        const nextIndex = next + 1;
        room.nextCheckpoint.set(userId, nextIndex);
        if (nextIndex === GRID_CHECKPOINTS.length) {
          room.finishOrder.push(userId);
          room.finishers = room.finishOrder.map((id, index) => ({
            playerId: room.members.get(id)?.playerId ?? "", username: room.members.get(id)?.username ?? "Oyuncu", place: index + 1,
          }));
          if (room.finishOrder.length === room.members.size) room.status = "finished";
        }
      }
    }
    return { accepted: true as const, room, peer };
  }
  tick() {
    const at = this.now();
    for (const room of this.rooms.values()) {
      if (room.status === "countdown" && at >= (room.countdownEndsAt ?? Infinity)) room.status = "racing";
    }
    for (const mode of ["world", "race"] as const) {
      const empty = [...this.rooms.values()].filter((room) => room.mode === mode && room.members.size === 0)
        .sort((a, b) => (b.emptyAt ?? 0) - (a.emptyAt ?? 0));
      for (const room of empty.slice(1)) {
        if (at - (room.emptyAt ?? at) > 5 * 60_000) this.rooms.delete(room.id);
      }
    }
  }
  chat(userId: string, raw: unknown) {
    const room = this.getRoomForUser(userId);
    const peer = room?.members.get(userId);
    if (!room || !peer || typeof raw !== "string") return null;
    const text = raw.trim();
    if (!text || text.length > CHAT_LIMIT) return null;
    const at = this.now();
    const recent = (room.chatTimes.get(userId) ?? []).filter((stamp) => at - stamp < 10_000);
    if (recent.length >= 4) return null;
    recent.push(at);
    room.chatTimes.set(userId, recent);
    return { room, message: { playerId: peer.playerId, username: peer.username, text, sentAt: at } };
  }
}

