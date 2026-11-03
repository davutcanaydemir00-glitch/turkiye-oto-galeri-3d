export type TouchControl = 'left' | 'right' | 'throttle' | 'brake' | 'handbrake';

/**
 * A pointer map, rather than a Set toggled by pointer events, keeps two-finger
 * controls independent and prevents a second finger's release clearing a held
 * control. Also used by the focused regression check.
 */
export function controlsForPointers(pointers: ReadonlyMap<number, TouchControl>) {
  return new Set(pointers.values());
}

export function releasePointer(pointers: Map<number, TouchControl>, pointerId: number) {
  return pointers.delete(pointerId);
}

export function clearPointers(pointers: Map<number, TouchControl>) {
  pointers.clear();
}

/** Mode switches, blur and dialog focus changes must release every held input. */
export function resetWorldControls(
  keys: Set<string>,
  pointers: Map<number, TouchControl>,
  activeControls: Set<TouchControl>,
) {
  keys.clear();
  pointers.clear();
  activeControls.clear();
}
