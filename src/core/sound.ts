/**
 * Pitch for a term, in Hz: the value wraps around the 88 keys of a piano, so 0 is the lowest
 * key (A0, 27.5 Hz), 48 is A4 (440 Hz) and 88 is A0 again.
 */
export function noteFrequency(value: number): number {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`value must be a non-negative integer, got ${value}`);
  }
  const midi = 21 + (value % 88);
  return 440 * 2 ** ((midi - 69) / 12);
}
