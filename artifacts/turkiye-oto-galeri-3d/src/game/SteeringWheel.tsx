import { useRef, useState, type PointerEvent as ReactPointerEvent, type MutableRefObject } from 'react';

const MAX_ANGLE = 135;

type Props = {
  /** Written every move; read by the render loop without React re-renders. */
  steerRef: MutableRefObject<number>;
  disabled?: boolean;
  onEngage?: () => void;
};

/** Thumb-driven steering wheel: drag around the centre, release to self-centre. */
export function SteeringWheel({ steerRef, disabled, onEngage }: Props) {
  const [angle, setAngle] = useState(0);
  const [held, setHeld] = useState(false);
  const grip = useRef<{ id: number; startPointer: number; startAngle: number } | null>(null);
  const wheelRef = useRef<HTMLDivElement>(null);

  const pointerAngle = (event: ReactPointerEvent) => {
    const rect = wheelRef.current!.getBoundingClientRect();
    const x = event.clientX - (rect.left + rect.width / 2);
    const y = event.clientY - (rect.top + rect.height / 2);
    return (Math.atan2(x, -y) * 180) / Math.PI;
  };
  const apply = (next: number) => {
    const clamped = Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, next));
    steerRef.current = clamped / MAX_ANGLE;
    setAngle(clamped);
  };
  const release = (event: ReactPointerEvent) => {
    if (grip.current?.id !== event.pointerId) return;
    grip.current = null;
    setHeld(false);
    apply(0);
  };

  return (
    <div
      ref={wheelRef}
      className={`steering-wheel${held ? ' is-held' : ''}`}
      role="slider"
      aria-label="Direksiyon"
      aria-valuemin={-100}
      aria-valuemax={100}
      aria-valuenow={Math.round((angle / MAX_ANGLE) * 100)}
      data-testid="drive-steering-wheel"
      onPointerDown={(event) => {
        if (disabled || grip.current) return;
        event.preventDefault();
        grip.current = { id: event.pointerId, startPointer: pointerAngle(event), startAngle: angle };
        setHeld(true);
        onEngage?.();
        try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* embedded browsers */ }
      }}
      onPointerMove={(event) => {
        const current = grip.current;
        if (!current || current.id !== event.pointerId) return;
        let delta = pointerAngle(event) - current.startPointer;
        // Keep the drag continuous when the finger crosses the bottom of the wheel.
        if (delta > 180) delta -= 360;
        if (delta < -180) delta += 360;
        apply(current.startAngle + delta);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
    >
      <svg viewBox="0 0 100 100" style={{ transform: `rotate(${angle}deg)` }} aria-hidden="true">
        <circle cx="50" cy="50" r="44" className="wheel-rim" />
        <circle cx="50" cy="50" r="44" className="wheel-rim-grip" />
        <path d="M8 52 Q50 42 92 52" className="wheel-spoke" />
        <path d="M50 58 L50 93" className="wheel-spoke" />
        <circle cx="50" cy="54" r="11" className="wheel-hub" />
        <rect x="47.5" y="4" width="5" height="8" rx="1.5" className="wheel-marker" />
      </svg>
    </div>
  );
}
