import assert from "node:assert/strict";
import test from "node:test";
import { MultiplayerRooms, ROOM_CAPACITY } from "./multiplayer-rooms";

const player = (userId: string) => ({
  userId, username: `user_${userId}`, characterId: "m08",
  vehicle: { id: "starter-01", category: "Sedan", visualProfile: "sedan-stock", color: "#ffffff" },
});
const motion = (x: number, z: number, speed = 0) => ({
  x, z, yaw: 0, speed, steer: 0, wheel: 0,
  onFoot: false, walking: false, running: false,
});

test("two players share a world room and receive server-assigned identities", () => {
  const rooms = new MultiplayerRooms();
  const first = rooms.join(player("one"), { mode: "world" })!;
  const second = rooms.join(player("two"), { mode: "world" })!;
  assert.equal(first.room.id, second.room.id);
  assert.notEqual(first.peer.playerId, second.peer.playerId);
  assert.equal(second.peers.length, 1);
  assert.equal(rooms.listRooms().find((room) => room.id === first.room.id)?.players, 2);
});

test("eight players fit one room and the next player gets a fresh room", () => {
  const rooms = new MultiplayerRooms();
  const joined = Array.from({ length: ROOM_CAPACITY }, (_, index) => rooms.join(player(`p${index}`), { mode: "world" }));
  assert.ok(joined.every(Boolean));
  assert.equal(new Set(joined.map((result) => result!.room.id)).size, 1);
  assert.equal(rooms.join(player("p8"), { mode: "world" })!.room.id === joined[0]!.room.id, false);
  assert.equal(rooms.listRooms().find((room) => room.id === joined[0]!.room.id)?.players, 8);
});

test("rejects impossible teleports and caps state update rate", () => {
  let now = 1000;
  const rooms = new MultiplayerRooms(() => now);
  rooms.join(player("driver"), { mode: "world" });
  assert.equal(rooms.updateMotion("driver", motion(65, 60)).accepted, true);
  now += 100;
  assert.equal(rooms.updateMotion("driver", motion(400, 400, 80)).reason, "teleport");
  now += 100;
  assert.equal(rooms.updateMotion("driver", motion(66, 60, 10)).accepted, true);
  assert.equal(rooms.updateMotion("driver", motion(66, 60, 10)).reason, "rate");
});

test("chat is bounded, rate limited, and reconnect returns the same room", () => {
  let now = 1000;
  const rooms = new MultiplayerRooms(() => now);
  const joined = rooms.join(player("chat"), { mode: "world" })!;
  assert.equal(rooms.chat("chat", "merhaba")?.message.username, "user_chat");
  assert.equal(rooms.chat("chat", "x".repeat(161)), null);
  for (let i = 0; i < 3; i++) { now += 100; assert.ok(rooms.chat("chat", `mesaj ${i}`)); }
  now += 100;
  assert.equal(rooms.chat("chat", "fazla mesaj"), null);
  rooms.leave("chat");
  const reconnected = rooms.join(player("chat"), { mode: "world" })!;
  assert.equal(reconnected.room.id, joined.room.id);
});

test("the first race position establishes a baseline without skipping checkpoints", () => {
  let now = 1000;
  const rooms = new MultiplayerRooms(() => now);
  const race = rooms.join(player("baseline"), { mode: "race" })!;
  rooms.join(player("opponent"), { mode: "race" });
  now += 5001;
  rooms.tick();
  assert.equal(rooms.updateMotion("baseline", motion(120, 60)).accepted, true);
  assert.equal(race.room.nextCheckpoint.get("baseline"), 0);
});

test("an invalid room invite does not drop a player from their current room", () => {
  const rooms = new MultiplayerRooms();
  const current = rooms.join(player("steady"), { mode: "world" })!;
  assert.equal(rooms.join(player("steady"), { inviteCode: "NOTREAL" }), null);
  assert.equal(rooms.getRoomForUser("steady")?.id, current.room.id);
});

test("vehicle appearance updates only the active room peer", () => {
  const rooms = new MultiplayerRooms();
  const joined = rooms.join(player("appearance"), { mode: "world" })!;
  assert.equal(rooms.updateVehicle("appearance", {
    id: "car-2", category: "SUV", visualProfile: "suv-stock", color: "#123456",
  }), true);
  assert.equal(joined.peer.vehicle.color, "#123456");
  assert.equal(rooms.updateVehicle("appearance", joined.peer.vehicle), false);
});

test("race countdown advances on tick and finishers are ordered by checkpoints", () => {
  let now = 1000;
  const rooms = new MultiplayerRooms(() => now);
  const first = rooms.join(player("racer1"), { mode: "race" })!;
  const second = rooms.join(player("racer2"), { mode: "race" })!;
  assert.equal(first.room.status, "countdown");
  now += 5001;
  rooms.tick();
  assert.equal(first.room.status, "racing");
  const route = [[120, 60], [120, 0], [60, 0], [60, 60]] as const;
  const moveTo = (userId: string, from: [number, number], to: [number, number]) => {
    const steps = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 3);
    for (let step = 1; step <= steps; step++) {
      now += 100;
      const t = step / steps;
      rooms.updateMotion(userId, motion(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t));
    }
  };
  rooms.updateMotion("racer1", motion(65, 60));
  rooms.updateMotion("racer2", motion(65, 60));
  let position: [number, number] = [65, 60];
  for (const point of route) { moveTo("racer1", position, [...point]); position = [...point]; }
  assert.equal(first.room.finishers[0].username, "user_racer1");
  position = [65, 60];
  for (const point of route) { moveTo("racer2", position, [...point]); position = [...point]; }
  assert.equal(first.room.status, "finished");
  assert.deepEqual(first.room.finishers.map((entry) => entry.place), [1, 2]);
  assert.equal(second.room.id, first.room.id);
  const nextRace = rooms.join(player("racer3"), { mode: "race" })!;
  assert.equal(nextRace.room.id, first.room.id);
  assert.equal(nextRace.room.status, "countdown");
  assert.equal(nextRace.room.nextCheckpoint.get("racer1"), 0);
});
