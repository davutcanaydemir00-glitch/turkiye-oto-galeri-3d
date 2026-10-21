export type TrafficPosition = { x: number; z: number };

export function initialTrafficPosition(index: number, lane: number, direction: number): TrafficPosition {
  return {
    x: (index % 2 === 0 ? -1 : 1) * (18 + index * 3),
    z: lane + direction * 2.6,
  };
}

export function trafficPositionAt(elapsedMs: number, phase: number, direction: number, lane: number): TrafficPosition {
  const travel = (elapsedMs / 1000) * 5 + phase;
  const span = ((travel % 224) + 224) % 224;
  return {
    x: direction > 0 ? span - 112 : 112 - span,
    z: lane + direction * 2.6,
  };
}

export function isImpactEligible(speed: number, alreadyLatched: boolean, millisecondsSinceImpact: number) {
  return Math.abs(speed) > 1 && !alreadyLatched && millisecondsSinceImpact > 2200;
}
