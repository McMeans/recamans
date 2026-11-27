import type { Arc } from "./arcs";

/**
 * Mapping from drawing ("world") coordinates to screen pixels:
 * screenX = worldX * scale + tx, screenY = worldY * scale + ty.
 * World y points down like the screen, so arcs above the line have negative y.
 */
export interface View {
  scale: number;
  tx: number;
  ty: number;
}

/** A view that fits a drawing of the given extent into a w×h box with `pad` pixels of margin. */
export function fitView(box: { width: number; height: number }, w: number, h: number, pad = 0): View {
  const scale = Math.max(
    Number.EPSILON,
    Math.min((w - 2 * pad) / Math.max(box.width, 1), (h - 2 * pad) / Math.max(box.height, 1)),
  );
  return { scale, tx: (w - box.width * scale) / 2, ty: h / 2 };
}

/** Zoom by `factor` keeping the world point under screen pixel (px, py) fixed; scale stays in [min, max]. */
export function zoomAt(view: View, factor: number, px: number, py: number, min = 0, max = Infinity): View {
  // A zero, negative or non-finite scale would make toWorld divide by zero or flip the drawing.
  if (!(Number.isFinite(factor) && factor > 0)) {
    throw new RangeError(`factor must be a positive finite number, got ${factor}`);
  }
  if (!(Number.isFinite(view.scale) && view.scale > 0)) {
    throw new RangeError(`view.scale must be a positive finite number, got ${view.scale}`);
  }
  const scale = Math.min(max, Math.max(min, view.scale * factor));
  const k = scale / view.scale;
  return { scale, tx: px - (px - view.tx) * k, ty: py - (py - view.ty) * k };
}

/** Move the view by (dx, dy) screen pixels. */
export function panBy(view: View, dx: number, dy: number): View {
  return { scale: view.scale, tx: view.tx + dx, ty: view.ty + dy };
}

/** World coordinates of screen pixel (px, py). */
export function toWorld(view: View, px: number, py: number): { x: number; y: number } {
  return { x: (px - view.tx) / view.scale, y: (py - view.ty) / view.scale };
}

/**
 * The arc drawn closest to world point (x, y), if any lies within `tolerance` world units.
 * Later arcs win ties, since they are drawn on top. Only the first `count` arcs are
 * considered (default: all), so callers can pick among those drawn so far without copying.
 */
export function pickArc(
  list: readonly Arc[],
  x: number,
  y: number,
  tolerance: number,
  count = list.length,
): Arc | undefined {
  let best: Arc | undefined;
  let bestDist = tolerance;
  const end = Math.min(list.length, Math.max(0, count));
  for (let i = 0; i < end; i++) {
    const arc = list[i];
    const onSide = arc.above ? y <= 0 : y >= 0;
    const dist = onSide
      ? Math.abs(Math.hypot(x - arc.center, y) - arc.radius)
      : Math.min(Math.hypot(x - arc.from, y), Math.hypot(x - arc.to, y));
    if (dist <= bestDist) {
      best = arc;
      bestDist = dist;
    }
  }
  return best;
}
