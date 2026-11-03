export type TrafficPosition = { x: number; z: number };

export function initialTrafficPosition(index: number, lane: number, direction: number): TrafficPosition {
  return {
    x: (index % 2 === 0 ? -1 : 1) * (18 + index * 3),
    z: lane + direction * 2.6,
  };
}

export function trafficPositionAt(elapsedMs: number, phase: number, direction: number, lane: number, halfSpan = 112): TrafficPosition {
  const travel = (elapsedMs / 1000) * 5 + phase;
  const totalSpan = Math.max(2, halfSpan * 2);
  const span = ((travel % totalSpan) + totalSpan) % totalSpan;
  return {
    x: direction > 0 ? span - halfSpan : halfSpan - span,
    z: lane + direction * 2.6,
  };
}

export function isImpactEligible(speed: number, alreadyLatched: boolean, millisecondsSinceImpact: number) {
  return Math.abs(speed) > 1 && !alreadyLatched && millisecondsSinceImpact > 2200;
}
