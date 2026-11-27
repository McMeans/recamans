import { GOAL_LIMIT } from "./goal";
import { DEFAULT_CUSTOM, isHexColor, LOOK_NAMES, type CustomColors, type LookName } from "./look";

export type ViewMode = "line" | "orbit";

/** Everything a share link carries. */
export interface Settings {
  /** Length of a free run (no goal). */
  terms: number;
  /** Arcs drawn per second while wandering. */
  speed: number;
  look: LookName;
  view: ViewMode;
  /** Run until the walk lands on this number, or null to wander. */
  stop: number | null;
  /** Colours for the "custom" look. */
  custom: CustomColors;
}

export const TERMS_RANGE = { min: 2, max: 10_000 } as const;
export const SPEED_RANGE = { min: 1, max: 200 } as const;
export const STOP_RANGE = { min: 1, max: GOAL_LIMIT } as const;
export const DEFAULT_SETTINGS: Readonly<Settings> = {
  terms: 1400,
  speed: 9,
  look: "classic",
  view: "line",
  stop: null,
  custom: DEFAULT_CUSTOM,
};

/** Looks that older links named by colour scheme. */
const LEGACY_COLOR: Record<string, LookName> = { direction: "classic", gradient: "spectrum", mono: "ink" };

function clampInt(raw: string | null, range: { min: number; max: number }, fallback: number): number {
  if (raw === null || raw.trim() === "") return fallback;
  const n = Math.round(Number(raw));
  return Number.isFinite(n) ? Math.min(range.max, Math.max(range.min, n)) : fallback;
}

/** Query string for `settings`, without the leading "?". Defaults for view, stop and colours are left out. */
export function encodeSettings(settings: Settings): string {
  const p = new URLSearchParams({ n: String(settings.terms), speed: String(settings.speed), look: settings.look });
  if (settings.view !== "line") p.set("view", settings.view);
  if (settings.stop !== null) p.set("stop", String(settings.stop));
  if (settings.look === "custom") {
    p.set("fwd", settings.custom.forward.replace("#", "").toLowerCase());
    p.set("back", settings.custom.backward.replace("#", "").toLowerCase());
  }
  return p.toString();
}

/**
 * Settings from a query string (with or without "?"). Missing or invalid values fall back to
 * the defaults; out-of-range numbers are clamped. Older links that used `color=` still work.
 */
export function decodeSettings(query: string): Settings {
  const p = new URLSearchParams(query);
  const lookRaw = p.get("look");
  const legacy = LEGACY_COLOR[p.get("color") ?? ""];
  const look = LOOK_NAMES.includes(lookRaw as LookName) ? (lookRaw as LookName) : (legacy ?? DEFAULT_SETTINGS.look);
  const hex = (raw: string | null, fallback: string) => (raw !== null && isHexColor(`#${raw}`) ? `#${raw.toLowerCase()}` : fallback);
  const stopRaw = p.get("stop");
  return {
    terms: clampInt(p.get("n"), TERMS_RANGE, DEFAULT_SETTINGS.terms),
    speed: clampInt(p.get("speed"), SPEED_RANGE, DEFAULT_SETTINGS.speed),
    look,
    view: p.get("view") === "orbit" ? "orbit" : "line",
    stop: stopRaw === null || stopRaw.trim() === "" || !Number.isFinite(Number(stopRaw)) ? null : clampInt(stopRaw, STOP_RANGE, 1),
    custom: { forward: hex(p.get("fwd"), DEFAULT_CUSTOM.forward), backward: hex(p.get("back"), DEFAULT_CUSTOM.backward) },
  };
}
