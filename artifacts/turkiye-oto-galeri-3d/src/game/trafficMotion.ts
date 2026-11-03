import { trafficPositionAt } from './driveSafety';

export type TrafficClockStep = {
  elapsedMs: number;
  movedMeters: number;
  stopped: boolean;
  stoppedAt: number | null;
};

export function advanceTrafficClock(
  elapsedMs: number,
  dtSeconds: number,
  speedMps: number,
  blocked: boolean,
): TrafficClockStep {
  const dt = Math.max(0, Math.min(0.1, dtSeconds));
  const nextElapsed = blocked ? elapsedMs : elapsedMs + dt * 1000;
  return {
    elapsedMs: nextElapsed,
    movedMeters: Math.max(0, nextElapsed - elapsedMs) / 1000 * speedMps,
    stopped: blocked,
    stoppedAt: null,
  };
}

export function cityTrafficPhaseForPosition(initialX: number, direction: number, halfSpan = 112) {
  return direction > 0 ? initialX + halfSpan : halfSpan - initialX;
}

export function advanceCityTraffic(
  elapsedMs: number,
  stoppedAt: number | null,
  dtSeconds: number,
  phase: number,
  direction: number,
  lane: number,
  signalGreen: boolean,
  playerBlocking: boolean,
  halfSpan = 112,
  roadSpacing = 30,
): TrafficClockStep {
  const hold = (intersection: number | null): TrafficClockStep => ({
    elapsedMs,
    movedMeters: 0,
    stopped: true,
    stoppedAt: intersection,
  });
  if (playerBlocking) return hold(stoppedAt);
  if (stoppedAt !== null && !signalGreen) return hold(stoppedAt);

  const startX = trafficPositionAt(elapsedMs, phase, direction, lane, halfSpan).x;
  const dt = Math.max(0, Math.min(0.1, dtSeconds));
  const proposedElapsed = elapsedMs + dt * 1000;
  const endX = trafficPositionAt(proposedElapsed, phase, direction, lane, halfSpan).x;
  if (dt === 0) return { elapsedMs, movedMeters: 0, stopped: false, stoppedAt: null };

  let intersection = direction > 0
    ? Math.ceil((startX + 1e-5) / roadSpacing) * roadSpacing
    : Math.floor((startX - 1e-5) / roadSpacing) * roadSpacing;
  if (Object.is(intersection, -0)) intersection = 0;
  let stopLine = intersection - direction * 5;
  if (direction > 0 ? stopLine < startX - 1e-4 : stopLine > startX + 1e-4) {
    intersection += direction * roadSpacing;
    stopLine = intersection - direction * 5;
  }

  const atStopLine = Math.abs(startX - stopLine) < 1e-4;
  const movesTowardLine = direction > 0 ? endX >= startX : endX <= startX;
  const crossesStopLine = movesTowardLine && (
    direction > 0
      ? startX < stopLine && endX >= stopLine
      : startX > stopLine && endX <= stopLine
  );
  if (!signalGreen && (atStopLine || crossesStopLine)) {
    const fraction = atStopLine
      ? 0
      : Math.max(0, Math.min(1, (stopLine - startX) / (endX - startX)));
    const clampedElapsed = elapsedMs + (proposedElapsed - elapsedMs) * fraction;
    return {
      elapsedMs: clampedElapsed,
      movedMeters: Math.max(0, clampedElapsed - elapsedMs) / 1000 * 5,
      stopped: true,
      stoppedAt: intersection,
    };
  }

  return {
    elapsedMs: proposedElapsed,
    movedMeters: dt * 5,
    stopped: false,
    stoppedAt: null,
  };
}

export function trafficWheelRollRadians(movedMeters: number, wheelRadius: number, direction: number) {
  const radius = Math.max(0.12, wheelRadius);
  if (movedMeters <= 0) return 0;
  return -Math.sign(direction || 1) * Math.max(0, movedMeters) / radius;
}

export function wrapTrafficZ(startZ: number, elapsedMs: number, direction: number, speedMps: number) {
  const unwrapped = startZ + Math.sign(direction || 1) * Math.max(0, elapsedMs) / 1000 * speedMps;
  return ((unwrapped + 112) % 224 + 224) % 224 - 112;
}
