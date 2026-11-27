/** Running facts about the first `terms` terms of a sequence. */
export interface Stats {
  terms: number;
  /** Steps that went back (a(n) < a(n-1)). */
  backward: number;
  /** Steps that went forward. */
  forward: number;
  largest: number;
  /** Smallest positive integer not reached yet. Whether every number is eventually reached is an open question. */
  smallestMissing: number;
  /** Terms that land on a value already reached (only forward steps can). */
  repeats: number;
}

/** `result[i]` describes terms a(0)…a(i). Linear time overall. */
export function prefixStats(sequence: readonly number[]): Stats[] {
  const seen = new Set<number>();
  const out: Stats[] = [];
  let backward = 0;
  let forward = 0;
  let largest = -Infinity;
  let smallestMissing = 1;
  let repeats = 0;
  for (let i = 0; i < sequence.length; i++) {
    const v = sequence[i];
    if (i > 0) {
      if (v < sequence[i - 1]) backward++;
      else forward++;
    }
    if (seen.has(v)) repeats++;
    seen.add(v);
    while (seen.has(smallestMissing)) smallestMissing++;
    largest = Math.max(largest, v);
    out.push({ terms: i + 1, backward, forward, largest, smallestMissing, repeats });
  }
  return out;
}
