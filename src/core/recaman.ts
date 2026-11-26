/**
 * Recamán's sequence: a(0) = 0. For n > 0, step back n if that lands on a
 * positive integer not yet visited; otherwise step forward n.
 */
export function recaman(length: number): number[] {
  if (!Number.isInteger(length) || length < 0) {
    throw new RangeError(`length must be a non-negative integer, got ${length}`);
  }
  const seen = new Set<number>();
  const out: number[] = [];
  let current = 0;
  for (let n = 0; n < length; n++) {
    if (n > 0) {
      const back = current - n;
      current = back > 0 && !seen.has(back) ? back : current + n;
    }
    seen.add(current);
    out.push(current);
  }
  return out;
}

/** The first value that appears twice in Recamán's sequence (42, reached at the 25th term), or null if none within `length` terms. */
export function firstRepeat(length: number): number | null {
  const seen = new Set<number>();
  for (const value of recaman(length)) {
    if (seen.has(value)) return value;
    seen.add(value);
  }
  return null;
}
