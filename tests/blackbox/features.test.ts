import { describe, expect, it } from "vitest";
import {
  arcColor,
  arcs,
  BACKWARD_COLOR,
  decodeSettings,
  DEFAULT_SETTINGS,
  encodeSettings,
  fitView,
  FORWARD_COLOR,
  groupByColor,
  noteFrequency,
  panBy,
  pickArc,
  prefixStats,
  recaman,
  toSvg,
  toWorld,
  zoomAt,
} from "@/core";

const list = arcs(recaman(6)); // 0 → 1 → 3 → 6 → 2 → 7

describe("arcColor", () => {
  it("colours by step direction", () => {
    expect(arcColor(list[2], 5, "direction")).toBe(FORWARD_COLOR); // 3 → 6
    expect(arcColor(list[3], 5, "direction")).toBe(BACKWARD_COLOR); // 6 → 2
  });

  it("runs a hue gradient from the first arc to the last", () => {
    expect(arcColor(list[0], 5, "gradient")).toBe("hsl(190 75% 55%)");
    expect(arcColor(list[4], 5, "gradient")).toBe("hsl(330 75% 55%)");
    expect(arcColor(list[0], 1, "gradient")).toBe("hsl(190 75% 55%)");
  });

  it("uses one colour for mono, defaulting to the forward colour", () => {
    expect(arcColor(list[3], 5, "mono", "#123456")).toBe("#123456");
    expect(arcColor(list[3], 5, "mono")).toBe(FORWARD_COLOR);
  });

  it("uses at most 48 distinct gradient colours however many arcs there are", () => {
    const many = arcs(recaman(2000));
    expect(new Set(many.map((a) => arcColor(a, many.length, "gradient"))).size).toBeLessThanOrEqual(48);
  });
});

describe("groupByColor", () => {
  it("batches arcs per colour in first-seen order", () => {
    const groups = groupByColor(list.map((arc) => ({ arc })), list.length, "direction");
    expect([...groups.keys()]).toEqual([FORWARD_COLOR, BACKWARD_COLOR]);
    expect(groups.get(BACKWARD_COLOR)!.map((g) => g.arc.step)).toEqual([4]);
  });
});

describe("toSvg colour schemes", () => {
  it("writes one path per colour", () => {
    const svg = toSvg(6, { color: "direction" });
    expect(svg.match(/<path /g)).toHaveLength(2);
    expect(svg).toContain(`stroke="${BACKWARD_COLOR}"`);
    expect(svg).toContain('d="M6 0A2 2 0 0 1 2 0"');
  });
});

describe("view", () => {
  it("fits a drawing into a box, centred, with padding", () => {
    expect(fitView({ width: 100, height: 50 }, 220, 220, 10)).toEqual({ scale: 2, tx: 10, ty: 110 });
    expect(fitView({ width: 0, height: 0 }, 10, 10).scale).toBeGreaterThan(0);
  });

  it("zooms about the cursor so the point under it stays put", () => {
    const v = { scale: 2, tx: 10, ty: 100 };
    const before = toWorld(v, 50, 80);
    const z = zoomAt(v, 3, 50, 80);
    expect(z.scale).toBe(6);
    const after = toWorld(z, 50, 80);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it("clamps zoom to the given limits", () => {
    const v = { scale: 2, tx: 0, ty: 0 };
    expect(zoomAt(v, 100, 0, 0, 1, 10).scale).toBe(10);
    expect(zoomAt(v, 0.01, 0, 0, 1, 10).scale).toBe(1);
  });

  it("rejects a zoom that would make the scale zero, negative or infinite", () => {
    const v = { scale: 2, tx: 0, ty: 0 };
    for (const factor of [0, -1, NaN, Infinity]) expect(() => zoomAt(v, factor, 0, 0)).toThrow(RangeError);
    expect(() => zoomAt({ scale: 0, tx: 0, ty: 0 }, 2, 0, 0)).toThrow(RangeError);
  });

  it("pans by screen pixels", () => {
    expect(panBy({ scale: 2, tx: 1, ty: 2 }, 5, -3)).toEqual({ scale: 2, tx: 6, ty: -1 });
  });

  it("converts screen pixels to world coordinates", () => {
    expect(toWorld({ scale: 2, tx: 10, ty: 100 }, 30, 90)).toEqual({ x: 10, y: -5 });
  });
});

describe("pickArc", () => {
  it("finds the arc passing near a point, on the side it is drawn", () => {
    // Arc 3 (3 → 6) is above, centre 4.5, radius 1.5: its top is (4.5, -1.5).
    expect(pickArc(list, 4.5, -1.45, 0.1)?.step).toBe(3);
    // Arc 4 (6 → 2) is below, centre 4, radius 2: its bottom is (4, 2).
    expect(pickArc(list, 4, 2.05, 0.1)?.step).toBe(4);
  });

  it("ignores the side an arc is not drawn on, except near its ends", () => {
    expect(pickArc(list, 4.5, 1.5, 0.1)).toBeUndefined(); // mirror of arc 3's top
    expect(pickArc([list[2]], 3.02, 0.05, 0.1)?.step).toBe(3); // just below arc 3's left end
  });

  it("returns nothing when no arc is within tolerance", () => {
    expect(pickArc(list, 100, 100, 1)).toBeUndefined();
    expect(pickArc([], 0, 0, 1)).toBeUndefined();
  });

  it("considers only the first `count` arcs when given a count", () => {
    // Arc 4's bottom is (4, 2); with only 3 arcs drawn it can't be picked.
    expect(pickArc(list, 4, 2.05, 0.1, 4)?.step).toBe(4);
    expect(pickArc(list, 4, 2.05, 0.1, 3)).toBeUndefined();
    expect(pickArc(list, 4.5, -1.45, 0.1, 0)).toBeUndefined();
    expect(pickArc(list, 4, 2.05, 0.1, 99)?.step).toBe(4); // larger than the list is fine
    expect(pickArc(list, 4.5, -1.45, 0.1, -5)).toBeUndefined();
  });

  it("prefers the later arc when two are equally close", () => {
    // Arcs 1 (0 → 1) and 2 (1 → 3) both end at 1.
    expect(pickArc(list.slice(0, 2), 1, 0, 0.01)?.step).toBe(2);
  });
});

describe("prefixStats", () => {
  it("tracks steps, largest value, smallest missing number and repeats", () => {
    const s = prefixStats(recaman(11)); // 0 1 3 6 2 7 13 20 12 21 11
    expect(s[0]).toEqual({ terms: 1, backward: 0, forward: 0, largest: 0, smallestMissing: 1, repeats: 0 });
    expect(s[4]).toEqual({ terms: 5, backward: 1, forward: 3, largest: 6, smallestMissing: 4, repeats: 0 });
    expect(s[10]).toEqual({ terms: 11, backward: 3, forward: 7, largest: 21, smallestMissing: 4, repeats: 0 });
  });

  it("counts a(24) = 42 as the first repeat", () => {
    const s = prefixStats(recaman(25));
    expect(s[23].repeats).toBe(0);
    expect(s[24].repeats).toBe(1);
  });

  it("is empty for an empty sequence", () => {
    expect(prefixStats([])).toEqual([]);
  });
});

describe("settings", () => {
  it("round-trips through a query string, leaving defaults out", () => {
    const s = { ...DEFAULT_SETTINGS, terms: 500, speed: 80, look: "spectrum" } as const;
    expect(encodeSettings(s)).toBe("n=500&speed=80&look=spectrum");
    expect(decodeSettings("?" + encodeSettings(s))).toEqual(s);
  });

  it("carries the view, a stop goal and custom colours", () => {
    const s = { ...DEFAULT_SETTINGS, look: "custom", view: "orbit", stop: 19, custom: { forward: "#112233", backward: "#aabbcc" } } as const;
    expect(encodeSettings(s)).toBe("n=1400&speed=9&look=custom&view=orbit&stop=19&fwd=112233&back=aabbcc");
    expect(decodeSettings(encodeSettings(s))).toEqual(s);
  });

  it("falls back to defaults for missing or invalid values", () => {
    expect(decodeSettings("")).toEqual(DEFAULT_SETTINGS);
    expect(decodeSettings("n=abc&speed=&look=plaid&view=cube&stop=x&fwd=zzz&back=12")).toEqual(DEFAULT_SETTINGS);
  });

  it("still reads older links that named a colour scheme", () => {
    expect(decodeSettings("color=gradient").look).toBe("spectrum");
    expect(decodeSettings("color=mono").look).toBe("ink");
    expect(decodeSettings("color=direction").look).toBe("classic");
    expect(decodeSettings("color=mono&look=tide").look).toBe("tide");
  });

  it("clamps a stop goal into range", () => {
    expect(decodeSettings("stop=0").stop).toBe(1);
    expect(decodeSettings("stop=5000000").stop).toBe(100_000);
    expect(decodeSettings("stop=").stop).toBeNull();
  });

  it("clamps and rounds out-of-range numbers", () => {
    expect(decodeSettings("n=999999&speed=0")).toMatchObject({ terms: 10_000, speed: 1 });
    expect(decodeSettings("n=1&speed=12.6")).toMatchObject({ terms: 2, speed: 13 });
  });
});

describe("noteFrequency", () => {
  it("maps values onto the 88 piano keys", () => {
    expect(noteFrequency(0)).toBeCloseTo(27.5); // A0
    expect(noteFrequency(48)).toBeCloseTo(440); // A4
    expect(noteFrequency(88)).toBeCloseTo(27.5); // wraps
    expect(noteFrequency(87)).toBeCloseTo(4186.01, 1); // C8
  });

  it("rejects a negative or fractional value", () => {
    expect(() => noteFrequency(-1)).toThrow(RangeError);
    expect(() => noteFrequency(1.5)).toThrow(RangeError);
  });
});
