export type MultiplayerMode = 'world' | 'race';
export type MultiplayerMotion = {
  x: number; z: number; yaw: number; speed: number; steer: number; wheel: number;
  onFoot: boolean; walking: boolean; running: boolean;
};
export type MultiplayerPlayer = {
  playerId: string; username: string; characterId: string;
  vehicle: { id: string; category: string; visualProfile: string; color: string };
  motion: MultiplayerMotion; updatedAt: number; checkpointIndex?: number;
};
export type MultiplayerRoom = {
  id: string; mode: MultiplayerMode; title: string; players: number; capacity: number;
  inviteCode: string; status: 'waiting' | 'countdown' | 'racing' | 'finished';
  countdownEndsAt?: number;
  finishers: Array<{ playerId: string; username: string; place: number }>;
};
export type MultiplayerChatMessage = { playerId: string; username: string; text: string; sentAt: number };
export type MultiplayerBridge = {
  remotePlayersRef: { current: MultiplayerPlayer[] };
  selfPlayerIdRef: { current: string };
  connectedRef: { current: boolean };
  roomModeRef: { current: MultiplayerMode | null };
  checkpointRef: { current: number | null };
  publish: (motion: MultiplayerMotion) => void;
};
export const MULTIPLAYER_RACE_CHECKPOINTS = [
  { x: 120, z: 60 }, { x: 120, z: 0 }, { x: 60, z: 0 }, { x: 60, z: 60 },
] as const;

export type InterpolatedPose = { x: number; z: number; yaw: number; speed: number; steer: number; wheel: number };
export function interpolateMotion(a: MultiplayerMotion, b: MultiplayerMotion, alpha: number): InterpolatedPose {
  const t = Math.max(0, Math.min(1, alpha));
  const yawDelta = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
  return {
    x: a.x + (b.x - a.x) * t,
    z: a.z + (b.z - a.z) * t,
    yaw: a.yaw + yawDelta * t,
    speed: a.speed + (b.speed - a.speed) * t,
    steer: a.steer + (b.steer - a.steer) * t,
    wheel: a.wheel + (b.wheel - a.wheel) * t,
  };
}

