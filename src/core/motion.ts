import type { Arc } from "./arcs";

/** Move `current` towards `target`, closing the gap exponentially at `rate` per second. */
export function approach(current: number, target: number, dtSeconds: number, rate: number): number {
  if (!(dtSeconds >= 0) || !(rate >= 0)) throw new RangeError("dtSeconds and rate must be non-negative");
  return current + (target - current) * (1 - Math.exp(-dtSeconds * rate));
}

export interface Spring {
  value: number;
  velocity: number;
}

/**
 * One step of a damped spring pulling `s.value` towards `target`. The defaults are a little
 * under-damped, so a growing drawing overshoots slightly and settles: the camera feels alive.
 */
export function springStep(s: Spring, target: number, dtSeconds: number, stiffness = 70, damping = 8): Spring {
  if (!(dtSeconds >= 0)) throw new RangeError("dtSeconds must be non-negative");
  const velocity = s.velocity + ((target - s.value) * stiffness - s.velocity * damping) * dtSeconds;
  return { value: s.value + velocity * dtSeconds, velocity };
}

/** Presses shorter than this are taps (play or pause); longer ones are holds (fast-forward). */
export const TAP_HOLD_MS = 200;

export function pressKind(durationMs: number): "tap" | "hold" {
  return durationMs < TAP_HOLD_MS ? "tap" : "hold";
}

/** `result[k]` is the extent of the first k arcs, so a camera can fit what is drawn so far. */
export function prefixExtents(list: readonly Arc[]): { width: number; height: number }[] {
  const out = [{ width: 0, height: 0 }];
  let width = 0;
  let radius = 0;
  for (const a of list) {
    width = Math.max(width, a.from, a.to);
    radius = Math.max(radius, a.radius);
    out.push({ width, height: 2 * radius });
  }
  return out;
}
