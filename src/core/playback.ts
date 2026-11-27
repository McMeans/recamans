import type { Arc } from "./arcs";

/**
 * Playback position: how many arcs are drawn, as a real number. 2.25 means
 * arcs 1 and 2 are complete and arc 3 is a quarter drawn.
 */
export function advance(progress: number, elapsedMs: number, arcsPerSecond: number, total: number): number {
  if (Number.isNaN(progress)) throw new RangeError("progress must be a number, got NaN");
  if (!(elapsedMs >= 0) || !(arcsPerSecond >= 0) || !(total >= 0)) {
    throw new RangeError("elapsedMs, arcsPerSecond and total must be non-negative");
  }
  return Math.min(total, Math.max(0, progress) + (elapsedMs / 1000) * arcsPerSecond);
}

/** An arc to draw, with the fraction of its sweep (0–1] reached at this progress. */
export interface VisibleArc {
  arc: Arc;
  fraction: number;
}

/** Arcs visible at `progress`: all complete ones plus the partial one in flight. */
export function visibleArcs(list: readonly Arc[], progress: number): VisibleArc[] {
  const p = Math.min(list.length, Math.max(0, progress));
  const whole = Math.floor(p);
  const out: VisibleArc[] = list.slice(0, whole).map((arc) => ({ arc, fraction: 1 }));
  const partial = p - whole;
  if (partial > 0) out.push({ arc: list[whole], fraction: partial });
  return out;
}
