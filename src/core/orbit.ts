import type { Arc } from "./arcs";

export interface Point {
  x: number;
  y: number;
}

/**
 * Point a fraction `u` (0–1) of the way along `arc` as drawn on the number line, in world
 * coordinates (x along the line, y down, so arcs above the line have negative y).
 */
export function linePoint(arc: Arc, u: number): Point {
  const a = Math.PI * u;
  const dir = arc.to > arc.from ? -1 : 1;
  return {
    x: arc.center + dir * arc.radius * Math.cos(a),
    y: (arc.above ? -1 : 1) * arc.radius * Math.sin(a),
  };
}

/**
 * The orbit view bends the number line into a circle of diameter `maxValue`, centred on
 * (maxValue / 2, 0) so it occupies the same world box as the line drawing. 0 sits at the top and
 * values run clockwise. Each arc becomes a quadratic curve pulled towards the centre: arcs drawn
 * above the line pull hard, arcs below pull gently, so the two families stay distinct.
 */
export function orbitCurve(arc: Arc, maxValue: number): { start: Point; control: Point; end: Point } {
  if (!(Number.isFinite(maxValue) && maxValue > 0)) {
    throw new RangeError(`maxValue must be a positive finite number, got ${maxValue}`);
  }
  const r = maxValue / 2;
  const at = (v: number): Point => {
    const t = -Math.PI / 2 + (2 * Math.PI * v) / maxValue;
    return { x: r + r * Math.cos(t), y: r * Math.sin(t) };
  };
  const start = at(arc.from);
  const end = at(arc.to);
  const pull = arc.above ? 0.1 : 0.5;
  const control = { x: r + ((start.x + end.x) / 2 - r) * pull, y: ((start.y + end.y) / 2) * pull };
  return { start, control, end };
}

/** Point a fraction `u` (0–1) of the way along `arc` in the orbit view. */
export function orbitPoint(arc: Arc, u: number, maxValue: number): Point {
  const { start, control, end } = orbitCurve(arc, maxValue);
  const w = 1 - u;
  return {
    x: w * w * start.x + 2 * w * u * control.x + u * u * end.x,
    y: w * w * start.y + 2 * w * u * control.y + u * u * end.y,
  };
}
