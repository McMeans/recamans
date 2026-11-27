import { COLOR_SCHEMES, type ColorScheme } from "./color";

/** Everything a share link carries. */
export interface Settings {
  terms: number;
  /** Arcs drawn per second. */
  speed: number;
  color: ColorScheme;
}

export const TERMS_RANGE = { min: 2, max: 10_000 } as const;
export const SPEED_RANGE = { min: 1, max: 200 } as const;
export const DEFAULT_SETTINGS: Readonly<Settings> = { terms: 120, speed: 20, color: "direction" };

function clampInt(raw: string | null, range: { min: number; max: number }, fallback: number): number {
  if (raw === null || raw.trim() === "") return fallback;
  const n = Math.round(Number(raw));
  return Number.isFinite(n) ? Math.min(range.max, Math.max(range.min, n)) : fallback;
}

/** Query string for `settings`, without the leading "?". */
export function encodeSettings(settings: Settings): string {
  return new URLSearchParams({
    n: String(settings.terms),
    speed: String(settings.speed),
    color: settings.color,
  }).toString();
}

/**
 * Settings from a query string (with or without "?"). Missing or invalid values fall back to
 * the defaults; out-of-range numbers are clamped.
 */
export function decodeSettings(query: string): Settings {
  const p = new URLSearchParams(query);
  const color = p.get("color");
  return {
    terms: clampInt(p.get("n"), TERMS_RANGE, DEFAULT_SETTINGS.terms),
    speed: clampInt(p.get("speed"), SPEED_RANGE, DEFAULT_SETTINGS.speed),
    color: COLOR_SCHEMES.includes(color as ColorScheme) ? (color as ColorScheme) : DEFAULT_SETTINGS.color,
  };
}
