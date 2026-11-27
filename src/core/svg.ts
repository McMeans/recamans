import { arcs, extent, type Arc } from "./arcs";
import { groupByColor, type ColorScheme } from "./color";
import { groupByLook, type Look } from "./look";
import { orbitCurve } from "./orbit";
import { recaman } from "./recaman";
import type { ViewMode } from "./settings";

export interface SvgOptions {
  /** Colour arcs with a look. Takes precedence over `color` and `stroke`. */
  look?: Look;
  /** Draw on the number line (default) or bent into the orbit circle. */
  layout?: ViewMode;
  /** Stroke colour for the "mono" scheme (any CSS colour). Default "#1f2937". */
  stroke?: string;
  /** How arcs are coloured. Default "mono". */
  color?: ColorScheme;
  /** Background fill, or undefined for transparent. */
  background?: string;
  /** Stroke width in screen pixels (non-scaling). Default 1. */
  strokeWidth?: number;
}

const ATTR_UNSAFE = /[<>&"]/;

/** Round to 3 decimals so the viewBox doesn't carry float noise like 21.900000000000002. */
const round = (x: number) => Math.round(x * 1000) / 1000;

/** A standalone SVG document drawing the first `length` terms as alternating arcs. */
export function toSvg(length: number, options: SvgOptions = {}): string {
  const { stroke = "#1f2937", background, strokeWidth = 1, color = "mono", look, layout = "line" } = options;
  const lookColors = !look ? [] : look.kind === "direction" ? [look.forward, look.backward] : look.kind === "mono" ? [look.color] : look.stops;
  const checked: [string, string | undefined][] = [["stroke", stroke], ["background", background], ...lookColors.map((c): [string, string] => ["look", c])];
  for (const [name, value] of checked) {
    if (value !== undefined && ATTR_UNSAFE.test(value)) {
      throw new RangeError(`${name} contains characters not allowed in an SVG attribute: ${value}`);
    }
  }
  if (!(Number.isFinite(strokeWidth) && strokeWidth > 0)) {
    throw new RangeError(`strokeWidth must be positive, got ${strokeWidth}`);
  }

  const list = arcs(recaman(length));
  const box = extent(list);
  const orbit = layout === "orbit" && box.width > 0;
  // The orbit circle has diameter equal to the largest value, so its box is square.
  const { width, height } = orbit ? { width: box.width, height: box.width } : box;
  // Pad so strokes at the edges aren't clipped; keep a non-zero box for 0–1 terms.
  const pad = round(Math.max(1, width * 0.02));
  const vbW = round(width + 2 * pad);
  const vbH = round(Math.max(height, 1) + 2 * pad);
  const top = round(-vbH / 2);
  const viewBox = `${-pad} ${top} ${vbW} ${vbH}`;
  // Default rendered size: 1600px wide, height in proportion. The viewBox keeps it scalable.
  const pxW = 1600;
  const pxH = Math.max(1, Math.round((pxW * vbH) / vbW));

  const arcPath = (group: readonly { arc: Arc }[]) =>
    group
      .map(({ arc: a }) => {
        if (orbit) {
          const { start: s, control: c, end: e } = orbitCurve(a, box.width);
          return `M${round(s.x)} ${round(s.y)}Q${round(c.x)} ${round(c.y)} ${round(e.x)} ${round(e.y)}`;
        }
        // Sweep 1 is clockwise in SVG's y-down space: left-to-right clockwise goes over the top.
        const sweep = a.above === a.from < a.to ? 1 : 0;
        return `M${a.from} 0A${a.radius} ${a.radius} 0 0 ${sweep} ${a.to} 0`;
      })
      .join("");

  const bg = background === undefined ? "" : `<rect x="${-pad}" y="${top}" width="${vbW}" height="${vbH}" fill="${background}"/>`;
  const items = list.map((arc) => ({ arc }));
  const groups = look ? groupByLook(items, list.length, look) : groupByColor(items, list.length, color, stroke);
  const paths = [...groups]
    .map(
      ([c, group]) =>
        `<path d="${arcPath(group)}" fill="none" stroke="${c}" stroke-width="${strokeWidth}" vector-effect="non-scaling-stroke" stroke-linecap="round"/>`,
    )
    .join("");

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${pxW}" height="${pxH}">` +
    `<title>Recamán's sequence, ${length} terms</title>${bg}${paths}</svg>`
  );
}
