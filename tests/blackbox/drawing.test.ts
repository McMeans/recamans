import { describe, expect, it } from "vitest";
import { arcs, extent, recaman, toSvg } from "@/core";

describe("arcs", () => {
  it("joins consecutive terms with semicircles that alternate above and below", () => {
    expect(arcs([0, 1, 3, 6, 2])).toEqual([
      { step: 1, from: 0, to: 1, center: 0.5, radius: 0.5, above: true },
      { step: 2, from: 1, to: 3, center: 2, radius: 1, above: false },
      { step: 3, from: 3, to: 6, center: 4.5, radius: 1.5, above: true },
      { step: 4, from: 6, to: 2, center: 4, radius: 2, above: false },
    ]);
  });

  it("gives arc n a radius of n / 2, since every step has size n", () => {
    for (const a of arcs(recaman(200))) expect(a.radius).toBe(a.step / 2);
  });

  it("is empty for fewer than two terms", () => {
    expect(arcs([])).toEqual([]);
    expect(arcs([0])).toEqual([]);
  });
});

describe("extent", () => {
  it("spans the largest term and the largest arc's diameter", () => {
    // Terms 0,1,3,6,2,7: largest value 7, largest step 5.
    expect(extent(arcs(recaman(6)))).toEqual({ width: 7, height: 5 });
  });

  it("is zero for no arcs", () => {
    expect(extent([])).toEqual({ width: 0, height: 0 });
  });
});

describe("toSvg", () => {
  it("draws one arc command per step, alternating sweep direction", () => {
    const svg = toSvg(5); // 0 → 1 → 3 → 6 → 2
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg).toContain('d="M0 0A0.5 0.5 0 0 1 1 0M1 0A1 1 0 0 0 3 0M3 0A1.5 1.5 0 0 1 6 0M6 0A2 2 0 0 1 2 0"');
    expect(svg).toContain("<title>Recamán's sequence, 5 terms</title>");
  });

  it("renders 1600px wide with a clean, proportional viewBox", () => {
    // 300 terms: largest value 1095, largest step 299 → pad 21.9.
    expect(toSvg(300)).toMatch(/^<svg [^>]*viewBox="-21.9 -171.4 1138.8 342.8" width="1600" height="482">/);
  });

  it("applies stroke, width and background options", () => {
    const svg = toSvg(3, { stroke: "rgb(255, 0, 0)", strokeWidth: 2, background: "#fff" });
    expect(svg).toContain('stroke="rgb(255, 0, 0)" stroke-width="2"');
    expect(svg).toMatch(/<rect [^>]*fill="#fff"\/>/);
  });

  it("is a valid empty drawing for 0 or 1 terms", () => {
    for (const n of [0, 1]) {
      const svg = toSvg(n);
      expect(svg).not.toContain("<path");
      expect(svg).toMatch(/viewBox="-1 -1.5 2 3"/);
    }
  });

  it("rejects colours that would break out of an attribute", () => {
    expect(() => toSvg(3, { stroke: '"/><script>' })).toThrow(RangeError);
    expect(() => toSvg(3, { background: "a&b" })).toThrow(RangeError);
  });

  it("rejects a non-positive stroke width", () => {
    expect(() => toSvg(3, { strokeWidth: 0 })).toThrow(RangeError);
    expect(() => toSvg(3, { strokeWidth: NaN })).toThrow(RangeError);
    expect(() => toSvg(3, { strokeWidth: Infinity })).toThrow(RangeError);
  });

  it("rejects an invalid length the same way recaman does", () => {
    expect(() => toSvg(-1)).toThrow(RangeError);
  });
});
