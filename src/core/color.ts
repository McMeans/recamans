import type { Arc } from "./arcs";

/** How arcs are coloured. */
export type ColorScheme = "direction" | "gradient" | "mono";
export const COLOR_SCHEMES: readonly ColorScheme[] = ["direction", "gradient", "mono"];

/** Forward and backward step colours, chosen to read on both light and dark backgrounds. */
export const FORWARD_COLOR = "#3b82f6";
export const BACKWARD_COLOR = "#f97316";

/** Gradient steps: enough to look smooth, few enough that a renderer can batch by colour. */
const GRADIENT_STEPS = 48;
const HUE_START = 190;
const HUE_END = 330;

/**
 * Colour for one arc. `total` is the number of arcs in the whole drawing (the gradient runs
 * from first to last); `mono` is the single colour used by the "mono" scheme.
 */
export function arcColor(arc: Arc, total: number, scheme: ColorScheme, mono = FORWARD_COLOR): string {
  switch (scheme) {
    case "direction":
      return arc.to > arc.from ? FORWARD_COLOR : BACKWARD_COLOR;
    case "gradient": {
      const t = total <= 1 ? 0 : (arc.step - 1) / (total - 1);
      const bucket = Math.min(GRADIENT_STEPS - 1, Math.floor(t * GRADIENT_STEPS));
      const hue = HUE_START + ((HUE_END - HUE_START) * bucket) / (GRADIENT_STEPS - 1);
      return `hsl(${Math.round(hue)} 75% 55%)`;
    }
    case "mono":
      return mono;
  }
}

/** Arcs grouped by colour, in first-seen colour order, so a renderer strokes each colour once. */
export function groupByColor<T extends { arc: Arc }>(
  items: readonly T[],
  total: number,
  scheme: ColorScheme,
  mono?: string,
): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const color = arcColor(item.arc, total, scheme, mono);
    const group = groups.get(color);
    if (group) group.push(item);
    else groups.set(color, [item]);
  }
  return groups;
}
