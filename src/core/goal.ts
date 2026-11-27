import { recaman } from "./recaman";

/** How far a "stop at" goal may look ahead. 19 first appears at step 99,734, just inside. */
export const GOAL_LIMIT = 100_000;

/** For each value in `sequence`, the first step at which it appears. */
export function firstVisits(sequence: readonly number[]): Map<number, number> {
  const out = new Map<number, number>();
  sequence.forEach((v, i) => {
    if (!out.has(v)) out.set(v, i);
  });
  return out;
}

let cached: { limit: number; visits: Map<number, number> } | undefined;

/**
 * The first step n with a(n) = `value`, looking no further than step `limit`, or undefined if
 * the walk has not reached `value` by then.
 */
export function firstVisit(value: number, limit = GOAL_LIMIT): number | undefined {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`value must be a non-negative integer, got ${value}`);
  }
  if (!Number.isInteger(limit) || limit < 0) {
    throw new RangeError(`limit must be a non-negative integer, got ${limit}`);
  }
  if (cached?.limit !== limit) cached = { limit, visits: firstVisits(recaman(limit + 1)) };
  return cached.visits.get(value);
}
