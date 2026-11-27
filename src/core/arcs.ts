/** One semicircle joining two consecutive terms on the number line. */
export interface Arc {
  /** Step index n (1-based): the arc joins a(n-1) to a(n). */
  step: number;
  from: number;
  to: number;
  /** Centre on the number line, (from + to) / 2. */
  center: number;
  radius: number;
  /** Drawn above the line on odd steps, below on even steps. */
  above: boolean;
}

/** Arcs joining each pair of consecutive terms of `sequence`. */
export function arcs(sequence: readonly number[]): Arc[] {
  const out: Arc[] = [];
  for (let n = 1; n < sequence.length; n++) {
    const from = sequence[n - 1];
    const to = sequence[n];
    out.push({
      step: n,
      from,
      to,
      center: (from + to) / 2,
      radius: Math.abs(to - from) / 2,
      above: n % 2 === 1,
    });
  }
  return out;
}

/** Extent of a drawing of `arcs`: x spans [0, width], y spans [-height/2, height/2]. */
export function extent(list: readonly Arc[]): { width: number; height: number } {
  let width = 0;
  let maxRadius = 0;
  for (const a of list) {
    width = Math.max(width, a.from, a.to);
    maxRadius = Math.max(maxRadius, a.radius);
  }
  return { width, height: 2 * maxRadius };
}
