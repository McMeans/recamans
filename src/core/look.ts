import type { Arc } from "./arcs";

/** Named colour looks a viewer can pick. "custom" uses two colours the viewer chooses. */
export type LookName = "classic" | "spectrum" | "ink" | "ember" | "tide" | "custom";
export const LOOK_NAMES: readonly LookName[] = ["classic", "spectrum", "ink", "ember", "tide", "custom"];

export type Theme = "light" | "dark";

/** How a look colours arcs: by step direction, along a gradient from first to last, or one colour. */
export type Look =
  | { kind: "direction"; forward: string; backward: string }
  | { kind: "gradient"; stops: readonly string[] }
  | { kind: "mono"; color: string };

export interface CustomColors {
  forward: string;
  backward: string;
}

/**
 * Built-in looks per theme. Every colour here keeps at least 3:1 contrast against its theme's
 * paper (#f2f4f6 light, #0e1a2b dark), the WCAG minimum for graphics.
 */
export const LOOKS: Readonly<Record<Exclude<LookName, "custom">, Readonly<Record<Theme, Look>>>> = {
  classic: {
    light: { kind: "direction", forward: "#2f5bff", backward: "#d9480f" },
    dark: { kind: "direction", forward: "#8da8ff", backward: "#ffa45c" },
  },
  spectrum: {
    light: { kind: "gradient", stops: ["#2f5bff", "#7a3cff", "#e8308a", "#d9480f"] },
    dark: { kind: "gradient", stops: ["#8da8ff", "#c58bff", "#ff7ab6", "#ffb35c"] },
  },
  ink: {
    light: { kind: "mono", color: "#0f1520" },
    dark: { kind: "mono", color: "#e8eef7" },
  },
  ember: {
    light: { kind: "gradient", stops: ["#7a1e0e", "#d9480f", "#b45309"] },
    dark: { kind: "gradient", stops: ["#ff6b4a", "#ffb347", "#ffe38a"] },
  },
  tide: {
    light: { kind: "gradient", stops: ["#0b3c5d", "#1c7c9c", "#0f8a7e"] },
    dark: { kind: "gradient", stops: ["#5ec8f2", "#6ee7d2", "#c9f7ec"] },
  },
};

export const DEFAULT_CUSTOM: Readonly<CustomColors> = { forward: "#2f5bff", backward: "#d9480f" };

/** The look to draw with for `name` in `theme`; "custom" uses `custom` in both themes. */
export function lookFor(name: LookName, theme: Theme, custom: CustomColors = DEFAULT_CUSTOM): Look {
  if (name === "custom") {
    for (const c of [custom.forward, custom.backward]) {
      if (!isHexColor(c)) throw new RangeError(`custom colours must be #rrggbb, got ${c}`);
    }
    return { kind: "direction", forward: custom.forward.toLowerCase(), backward: custom.backward.toLowerCase() };
  }
  return LOOKS[name][theme];
}

const HEX = /^#[0-9a-f]{6}$/i;

/** True for a six-digit hex colour such as "#2f5bff". */
export function isHexColor(value: string): boolean {
  return HEX.test(value);
}

function rgb(hex: string): [number, number, number] {
  if (!isHexColor(hex)) throw new RangeError(`expected a #rrggbb colour, got ${hex}`);
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
}

/** The colour a fraction `t` (0–1) of the way from `a` to `b`, as #rrggbb. */
export function mixHex(a: string, b: string, t: number): string {
  const A = rgb(a);
  const B = rgb(b);
  const k = Math.min(1, Math.max(0, t));
  return "#" + A.map((x, i) => Math.round(x + (B[i] - x) * k).toString(16).padStart(2, "0")).join("");
}

/** The colour at `t` (0–1) along evenly spaced gradient `stops`. */
export function gradientColor(stops: readonly string[], t: number): string {
  if (stops.length === 0) throw new RangeError("a gradient needs at least one stop");
  if (stops.length === 1) return mixHex(stops[0], stops[0], 0);
  const x = Math.min(1, Math.max(0, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  return mixHex(stops[i], stops[i + 1], x - i);
}

/** Gradient buckets: smooth to the eye, few enough that a renderer strokes each colour once. */
const BUCKETS = 32;

/** Colour of `arc` under `look`. `total` is the number of arcs the gradient spans. */
export function lookColor(arc: Arc, total: number, look: Look): string {
  switch (look.kind) {
    case "direction":
      return arc.to > arc.from ? look.forward : look.backward;
    case "mono":
      return look.color;
    case "gradient": {
      const t = total <= 1 ? 0 : (arc.step - 1) / (total - 1);
      const bucket = Math.min(BUCKETS - 1, Math.floor(t * BUCKETS));
      return gradientColor(look.stops, bucket / (BUCKETS - 1));
    }
  }
}

/** Items grouped by their arc's colour under `look`, in first-seen order. */
export function groupByLook<T extends { arc: Arc }>(items: readonly T[], total: number, look: Look): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const color = lookColor(item.arc, total, look);
    const group = groups.get(color);
    if (group) group.push(item);
    else groups.set(color, [item]);
  }
  return groups;
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two #rrggbb colours, from 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
