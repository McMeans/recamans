/**
 * Pitch for a term, in Hz: the value wraps around the 88 keys of a piano, so 0 is the lowest
 * key (A0, 27.5 Hz), 48 is A4 (440 Hz) and 88 is A0 again.
 */
export function noteFrequency(value: number): number {
  return keyFrequency(pianoKey(value));
}

/** Scales a note can be snapped to. "chromatic" leaves every key as it is. */
export type Scale = "chromatic" | "pentatonic" | "major";
export const SCALES: Readonly<Record<Scale, readonly number[]>> = {
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  pentatonic: [0, 2, 4, 7, 9], // C major pentatonic
  major: [0, 2, 4, 5, 7, 9, 11], // C major
};

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

function pianoKey(value: number): number {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`value must be a non-negative integer, got ${value}`);
  }
  return value % 88;
}

const keyFrequency = (key: number) => 440 * 2 ** ((21 + key - 69) / 12);

/**
 * Piano key (0 = A0 … 87 = C8) for a term once snapped to `scale`: the nearest key whose pitch
 * class is in the scale, preferring the lower one on a tie, and never leaving the keyboard.
 */
export function scaleKey(value: number, scale: Scale): number {
  const key = pianoKey(value);
  const pc = (21 + key) % 12;
  let best = Infinity;
  for (const degree of SCALES[scale]) {
    for (const shift of [-12, 0, 12]) {
      const d = degree + shift - pc;
      if (Math.abs(d) < Math.abs(best) || (Math.abs(d) === Math.abs(best) && d < best)) best = d;
    }
  }
  // The keyboard's ends, A0 and C8, are in every scale, so snapping never leaves it.
  return key + best;
}

/** Frequency in Hz of a term snapped to `scale`. */
export function scaledFrequency(value: number, scale: Scale): number {
  return keyFrequency(scaleKey(value, scale));
}

/** Name of a piano key, such as "A4" for key 48. */
export function keyName(key: number): string {
  if (!Number.isInteger(key) || key < 0 || key > 87) throw new RangeError(`key must be 0–87, got ${key}`);
  const midi = 21 + key;
  return `${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
}
