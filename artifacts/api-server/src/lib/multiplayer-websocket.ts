import type { Server } from "node:http";
import { verifyToken } from "@clerk/backend";
import { and, eq } from "drizzle-orm";
import { WebSocket, WebSocketServer, type RawData } from "ws";
import { db, gameAccountsTable, gameSaveSnapshotsTable } from "@workspace/db";
import { logger } from "./logger";
import { parseGameSnapshot } from "./game-account-rules";
import {
  MultiplayerRooms, type MultiplayerIdentity, type MultiplayerMode,
  type RoomSummary,
} from "./multiplayer-rooms";

type Client = { userId: string | null; playerId: string | null; roomId: string | null };
const ROOM_PATH = "/ws/multiplayer";
const CHARACTER_IDS = new Set(["m08", "m02", "m05", "m14", "f04", "f05", "f14"]);
const CATEGORIES = new Set(["Şehir otomobili", "Sedan", "Hatchback", "SUV", "Pickup", "Spor otomobil", "Lüks otomobil", "Klasik", "Hafif ticari", "Performans"]);
const VISUAL_PROFILES = new Set([
  "hatch-city", "sedan-stock", "hatch-sport", "suv-stock", "pickup-open", "sport-gt", "sedan-luxury",
  "classic-stock", "van-cargo", "sport-track", "hatch-touring", "sedan-touring", "sedan-sport",
  "suv-adventure", "suv-tour", "pickup-offroad", "pickup-work", "pickup-covered", "van-passenger",
  "van-adventure", "classic-restomod", "hypercar-road", "hypercar-track", "pickup-covered-adventure",
  "estate-stock", "estate-touring", "coupe-stock", "coupe-sport", "jdm-stock", "jdm-track",
  "grand-tourer-stock", "grand-tourer-sport", "compact-suv-stock", "compact-suv-adventure",
]);
const DEFAULT_VEHICLE = { id: "starter-01", category: "Şehir otomobili", visualProfile: "hatch-city", color: "#5b8374" };
const rooms = new MultiplayerRooms();
const peersBySocket = new WeakMap<WebSocket, Client>();
const socketsByUser = new Map<string, WebSocket>();
const userIdsByRoom = new Map<string, Set<string>>();
type Snapshot = { type: string; [key: string]: unknown };

function send(socket: WebSocket, data: Snapshot) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(data));
}
function members(roomId: string) {
  const roomMembers = userIdsByRoom.get(roomId);
  return [...(roomMembers ?? [])].map((userId) => socketsByUser.get(userId)).filter((socket): socket is WebSocket => !!socket);
}
function broadcastRoom(roomId: string, data: Snapshot) {
  members(roomId).forEach((socket) => send(socket, data));
}
function summary(room: RoomSummary) {
  return room;
}
function broadcastRooms() {
  const packet = { type: "rooms", rooms: rooms.listRooms() };
  for (const socket of socketsByUser.values()) send(socket, packet);
}
function broadcastSnapshot(roomId: string) {
  const room = rooms.listRooms().find((item) => item.id === roomId);
  const roomObj = rooms.getRoomForUser([...members(roomId)].map((socket) => peersBySocket.get(socket)?.userId).find(Boolean) ?? "");
  if (!room || !roomObj) return;
  const players = [...roomObj.members.values()].map((peer) => ({
    playerId: peer.playerId, username: peer.username, characterId: peer.characterId,
    vehicle: peer.vehicle, motion: peer.motion, updatedAt: peer.updatedAt,
    checkpointIndex: roomObj.nextCheckpoint.get(peer.userId) ?? 0,
  }));
  broadcastRoom(roomId, { type: "snapshot", room: summary(room), players });
}
function leaveSocket(socket: WebSocket) {
  const client = peersBySocket.get(socket);
  if (!client?.userId) return;
  const userId = client.userId;
  if (socketsByUser.get(userId) !== socket) return;
  socketsByUser.delete(userId);
  const left = rooms.leave(userId);
  if (!left) return;
  userIdsByRoom.get(left.room.id)?.delete(userId);
  broadcastRoom(left.room.id, { type: "playerLeft", playerId: left.peer?.playerId });
  broadcastSnapshot(left.room.id);
  broadcastRooms();
}
function normalizeVehicle(raw: unknown, saved: unknown) {
  const candidate = (saved && typeof saved === "object" ? saved : raw) as Record<string, unknown> | null;
  if (!candidate || typeof candidate.id !== "string" || typeof candidate.category !== "string" ||
      typeof candidate.visualProfile !== "string" || typeof candidate.color !== "string" ||
      !CATEGORIES.has(candidate.category) || !VISUAL_PROFILES.has(candidate.visualProfile) ||
      !/^#[\da-f]{6}$/i.test(candidate.color)) return DEFAULT_VEHICLE;
  return {
    id: candidate.id.slice(0, 48), category: candidate.category,
    visualProfile: candidate.visualProfile, color: candidate.color.toLowerCase(),
  };
}
async function resolveIdentity(userId: string, requestedVehicle: unknown): Promise<MultiplayerIdentity | null> {
  const [profile] = await db.select().from(gameAccountsTable)
    .where(eq(gameAccountsTable.userId, userId)).limit(1);
  if (!profile || !CHARACTER_IDS.has(profile.characterId)) return null;
  const [snapshot] = await db.select().from(gameSaveSnapshotsTable)
    .where(eq(gameSaveSnapshotsTable.userId, userId)).limit(1);
  const save = snapshot ? parseGameSnapshot(snapshot.save) : null;
  const requestedId = requestedVehicle && typeof requestedVehicle === "object"
    ? (requestedVehicle as Record<string, unknown>).id : undefined;
  const savedCar = save?.ownedCars.find((car) => car.id === requestedId) ??
    save?.ownedCars.find((car) => car.id === save.activeVehicleId);
  return {
    userId, username: profile.username, characterId: profile.characterId,
    vehicle: normalizeVehicle(requestedVehicle, savedCar),
  };
}
function parseMessage(data: RawData): Snapshot | null {
  try {
    const raw = typeof data === "string" ? data : data.toString("utf8");
    if (Buffer.byteLength(raw, "utf8") > 2048) return null;
    const value = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch { return null; }
}

export function attachMultiplayerWebSocket(server: Server) {
  const websocketServer = new WebSocketServer({ noServer: true, maxPayload: 2048, perMessageDeflate: false });
  server.on("upgrade", (request, socket, head) => {
    const path = new URL(request.url ?? "/", "http://localhost").pathname;
    if (path !== ROOM_PATH) { socket.destroy(); return; }
    const origin = request.headers.origin;
    const forwardedHost = request.headers["x-forwarded-host"];
    const allowedHost = (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost)?.split(",")[0]?.trim() ??
      request.headers.host;
    if (origin) {
      try { if (new URL(origin).host !== allowedHost) { socket.destroy(); return; } }
      catch { socket.destroy(); return; }
    }
    websocketServer.handleUpgrade(request, socket, head, (client) => {
      websocketServer.emit("connection", client, request);
    });
  });
  websocketServer.on("connection", (socket) => {
    const client: Client = { userId: null, playerId: null, roomId: null };
    peersBySocket.set(socket, client);
    const authTimer = setTimeout(() => {
      if (!client.userId) {
        send(socket, { type: "error", message: "Oturum doğrulaması zaman aşımına uğradı." });
        socket.close(4401, "authentication timeout");
      }
    }, 7000);
    socket.on("message", async (data) => {
      const message = parseMessage(data);
      if (!message) { send(socket, { type: "error", message: "Geçersiz veya fazla büyük mesaj." }); return; }
      if (!client.userId) {
        if (message.type !== "authenticate" || typeof message.token !== "string" || message.token.length > 8192) {
          socket.close(4401, "authenticate first"); return;
        }
        try {
          const payload = await verifyToken(message.token, { secretKey: process.env.CLERK_SECRET_KEY });
          if (!payload.sub) throw new Error("missing user id");
          const identity = await resolveIdentity(payload.sub, message.vehicle);
          if (!identity) throw new Error("game profile missing");
          const oldSocket = socketsByUser.get(identity.userId);
          if (oldSocket && oldSocket !== socket) oldSocket.close(4001, "reconnected elsewhere");
          client.userId = identity.userId;
          socketsByUser.set(identity.userId, socket);
          clearTimeout(authTimer);
          send(socket, { type: "authenticated", username: identity.username, characterId: identity.characterId });
          send(socket, { type: "rooms", rooms: rooms.listRooms() });
        } catch {
          logger.warn({ reason: "token_or_profile" }, "Multiplayer socket authentication failed");
          send(socket, { type: "error", message: "Çok oyunculu oturumu doğrulanamadı." });
          socket.close(4401, "invalid token");
        }
        return;
      }
      if (message.type === "rooms") { send(socket, { type: "rooms", rooms: rooms.listRooms() }); return; }
      if (message.type === "join") {
        const mode: MultiplayerMode | undefined = message.mode === "race" ? "race" : message.mode === "world" ? "world" : undefined;
        const identity = await resolveIdentity(client.userId, message.vehicle);
        if (!identity) { send(socket, { type: "error", message: "Oyuncu profili bulunamadı." }); return; }
        const previousRoomId = client.roomId;
        const joined = rooms.join(identity, {
          ...(mode ? { mode } : {}),
          ...(typeof message.roomId === "string" ? { roomId: message.roomId } : {}),
          ...(typeof message.inviteCode === "string" ? { inviteCode: message.inviteCode.slice(0, 12) } : {}),
        });
        if (!joined) { send(socket, { type: "error", message: "Oda dolu veya davet kodu geçersiz." }); return; }
        if (previousRoomId && previousRoomId !== joined.room.id) {
          userIdsByRoom.get(previousRoomId)?.delete(client.userId);
          broadcastRoom(previousRoomId, { type: "playerLeft", playerId: client.playerId });
          broadcastSnapshot(previousRoomId);
        }
        client.roomId = joined.room.id;
        client.playerId = joined.peer.playerId;
        const roster = userIdsByRoom.get(joined.room.id) ?? new Set<string>();
        roster.add(client.userId); userIdsByRoom.set(joined.room.id, roster);
        send(socket, { type: "joined", playerId: joined.peer.playerId, room: summary(rooms.listRooms().find((item) => item.id === joined.room.id)!) });
        broadcastRoom(joined.room.id, { type: "playerJoined", player: {
          playerId: joined.peer.playerId, username: joined.peer.username, characterId: joined.peer.characterId,
          vehicle: joined.peer.vehicle, motion: joined.peer.motion, updatedAt: joined.peer.updatedAt,
        } });
        broadcastSnapshot(joined.room.id);
        broadcastRooms();
        return;
      }
      if (message.type === "move") {
        const result = rooms.updateMotion(client.userId, message.motion);
        if (!result.accepted) {
          if (result.reason === "invalid" || result.reason === "teleport") send(socket, { type: "moveRejected", reason: result.reason });
          return;
        }
        const requested = message.vehicle;
        if (requested && typeof requested === "object") {
          const displayVehicle = normalizeVehicle(requested, null);
          rooms.updateVehicle(client.userId, displayVehicle);
        }
        client.roomId = result.room.id;
        broadcastSnapshot(result.room.id);
        return;
      }
      if (message.type === "chat") {
        const result = rooms.chat(client.userId, message.text);
        if (!result) { send(socket, { type: "error", message: "Mesaj boş, uzun veya çok sık gönderildi." }); return; }
        broadcastRoom(result.room.id, { type: "chat", message: result.message });
      }
    });
    socket.on("close", () => { clearTimeout(authTimer); leaveSocket(socket); });
    socket.on("error", (error) => logger.warn({ err: error }, "Multiplayer socket error"));
  });
  const alive = new WeakMap<WebSocket, boolean>();
  websocketServer.on("connection", (socket) => {
    alive.set(socket, true);
    socket.on("pong", () => alive.set(socket, true));
  });
  let lastHeartbeatAt = 0;
  const maintenance = setInterval(() => {
    const before = new Map(rooms.listRooms().map((room) => [room.id, room.status]));
    rooms.tick();
    for (const room of rooms.listRooms()) {
      if (before.get(room.id) !== room.status) broadcastSnapshot(room.id);
    }
    const at = Date.now();
    if (at - lastHeartbeatAt < 20_000) return;
    lastHeartbeatAt = at;
    for (const socket of socketsByUser.values()) {
      if (socket.readyState !== WebSocket.OPEN) continue;
      if (!alive.get(socket)) { socket.terminate(); continue; }
      alive.set(socket, false);
      socket.ping();
    }
  }, 500);
  server.on("close", () => {
    clearInterval(maintenance);
    websocketServer.close();
  });
  return websocketServer;
}
