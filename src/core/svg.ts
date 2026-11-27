import { arcs, extent } from "./arcs";
import { recaman } from "./recaman";

export interface SvgOptions {
  /** Stroke colour (any CSS colour). Default "#1f2937". */
  stroke?: string;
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
  const { stroke = "#1f2937", background, strokeWidth = 1 } = options;
  for (const [name, value] of [["stroke", stroke], ["background", background]] as const) {
    if (value !== undefined && ATTR_UNSAFE.test(value)) {
      throw new RangeError(`${name} contains characters not allowed in an SVG attribute: ${value}`);
    }
  }
  if (!(strokeWidth > 0)) {
    throw new RangeError(`strokeWidth must be positive, got ${strokeWidth}`);
  }

  const list = arcs(recaman(length));
  const { width, height } = extent(list);
  // Pad so strokes at the edges aren't clipped; keep a non-zero box for 0–1 terms.
  const pad = round(Math.max(1, width * 0.02));
  const vbW = round(width + 2 * pad);
  const vbH = round(Math.max(height, 1) + 2 * pad);
  const top = round(-vbH / 2);
  const viewBox = `${-pad} ${top} ${vbW} ${vbH}`;
  // Default rendered size: 1600px wide, height in proportion. The viewBox keeps it scalable.
  const pxW = 1600;
  const pxH = Math.max(1, Math.round((pxW * vbH) / vbW));

  const d = list
    .map((a) => {
      // Sweep 1 is clockwise in SVG's y-down space: left-to-right clockwise goes over the top.
      const sweep = a.above === a.from < a.to ? 1 : 0;
      return `M${a.from} 0A${a.radius} ${a.radius} 0 0 ${sweep} ${a.to} 0`;
    })
    .join("");

  const bg = background === undefined ? "" : `<rect x="${-pad}" y="${top}" width="${vbW}" height="${vbH}" fill="${background}"/>`;
  const path = d === "" ? "" : `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${strokeWidth}" vector-effect="non-scaling-stroke" stroke-linecap="round"/>`;

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${pxW}" height="${pxH}">` +
    `<title>Recamán's sequence, ${length} terms</title>${bg}${path}</svg>`
  );
}
