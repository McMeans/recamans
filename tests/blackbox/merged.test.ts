import { describe, expect, it } from "vitest";
import {
  approach,
  arcs,
  contrastRatio,
  DEFAULT_CUSTOM,
  explainStep,
  firstVisit,
  firstVisits,
  formatNumber,
  GOAL_LIMIT,
  gradientColor,
  groupByLook,
  isHexColor,
  keyName,
  linePoint,
  LOOK_NAMES,
  LOOKS,
  lookColor,
  lookFor,
  mixHex,
  narrate,
  narrateLanding,
  noteFrequency,
  orbitCurve,
  orbitPoint,
  prefixExtents,
  pressKind,
  recaman,
  scaledFrequency,
  scaleKey,
  springStep,
  TAP_HOLD_MS,
  toSvg,
} from "@/core";

const seq = recaman(11); // 0 1 3 6 2 7 13 20 12 21 11
const list = arcs(recaman(6)); // 0 → 1 → 3 → 6 → 2 → 7

describe("explainStep", () => {
  it("explains a back step as landing on a new number", () => {
    expect(explainStep(seq, 4)).toEqual({ step: 4, from: 6, to: 2, tried: 2, direction: "back", reason: "new" });
  });

  it("explains a forward step blocked by a non-positive landing", () => {
    expect(explainStep(seq, 1)).toMatchObject({ direction: "forward", tried: -1, reason: "not-positive" });
    expect(explainStep(seq, 3)).toMatchObject({ direction: "forward", tried: 0, reason: "not-positive" }); // 3 − 3 = 0
  });

  it("explains a forward step blocked by an already visited number", () => {
    // Step 5: 2 − 5 < 0. Step 6: 7 − 6 = 1, already visited, so forward to 13.
    expect(explainStep(seq, 6)).toEqual({ step: 6, from: 7, to: 13, tried: 1, direction: "forward", reason: "visited" });
  });

  it("rejects a step outside the sequence", () => {
    for (const n of [0, 11, 1.5, -1]) expect(() => explainStep(seq, n)).toThrow(RangeError);
  });
});

describe("narrate", () => {
  it("describes the starting position before any step", () => {
    expect(narrate(undefined)[0]).toBe("Step 0 · at 0");
  });

  it("shows the back attempt and that forward was not needed", () => {
    expect(narrate(explainStep(seq, 4))).toEqual(["Step 4 · from 6", "back: 6 − 4 = 2, new", "forward not needed"]);
  });

  it("shows why back failed and where forward went", () => {
    expect(narrate(explainStep(seq, 6))).toEqual(["Step 6 · from 7", "back: 7 − 6 = 1, visited", "forward: 7 + 6 = 13"]);
    expect(narrate(explainStep(seq, 1))[1]).toBe("back: 0 − 1 = −1, not positive");
  });

  it("keeps showing the last move when paused", () => {
    expect(narrate(explainStep(seq, 4), true)[0]).toBe("Paused · Step 4 · from 6");
    expect(narrate(undefined, true)[0]).toBe("Paused · Step 0 · at 0");
  });

  it("formats large numbers and negatives consistently", () => {
    expect(formatNumber(99734)).toBe("99,734");
    expect(formatNumber(-1200)).toBe("−1,200");
  });

  it("reports a landing, and whether the goal was the smallest unvisited number", () => {
    expect(narrateLanding(19, 99734, 19, 23)).toEqual(["Stopped · step 99,734", "Landed on 19 at step 99,734", "19 was the smallest unvisited number"]);
    expect(narrateLanding(13, 6, 4, 4)[2]).toBe("smallest unvisited is now 4");
  });
});

describe("firstVisit", () => {
  it("finds the first step at which a value appears", () => {
    expect(firstVisits(seq).get(13)).toBe(6);
    expect(firstVisit(0)).toBe(0);
    expect(firstVisit(13)).toBe(6);
  });

  it("reaches 19 only at step 99,734, inside the goal limit", () => {
    expect(firstVisit(19)).toBe(99734);
    expect(GOAL_LIMIT).toBeGreaterThanOrEqual(99734);
  });

  it("returns undefined for a value not reached within the limit", () => {
    expect(firstVisit(19, 1000)).toBeUndefined();
    expect(firstVisit(5, 10)).toBeUndefined(); // 0 1 3 6 2 7 13 20 12 21 11: no 5 yet
  });

  it("rejects negative or fractional values and limits", () => {
    expect(() => firstVisit(-1)).toThrow(RangeError);
    expect(() => firstVisit(1.5)).toThrow(RangeError);
    expect(() => firstVisit(3, -1)).toThrow(RangeError);
  });
});

describe("looks", () => {
  it("has a light and dark palette for every built-in look", () => {
    for (const name of LOOK_NAMES.filter((n) => n !== "custom")) {
      expect(lookFor(name, "light")).toBe(LOOKS[name as keyof typeof LOOKS].light);
      expect(lookFor(name, "dark")).toBe(LOOKS[name as keyof typeof LOOKS].dark);
    }
  });

  it("keeps every built-in colour at 3:1 or better against its paper", () => {
    const paper = { light: "#f2f4f6", dark: "#0e1a2b" } as const;
    for (const theme of ["light", "dark"] as const) {
      for (const name of Object.keys(LOOKS) as (keyof typeof LOOKS)[]) {
        const look = LOOKS[name][theme];
        const colors = look.kind === "direction" ? [look.forward, look.backward] : look.kind === "mono" ? [look.color] : look.stops;
        for (const c of colors) expect(contrastRatio(c, paper[theme]), `${name} ${theme} ${c}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("uses the viewer's two colours for the custom look in both themes", () => {
    const custom = { forward: "#FF0000", backward: "#00ff00" };
    expect(lookFor("custom", "dark", custom)).toEqual({ kind: "direction", forward: "#ff0000", backward: "#00ff00" });
    expect(lookFor("custom", "light")).toEqual({ kind: "direction", ...DEFAULT_CUSTOM });
    expect(() => lookFor("custom", "light", { forward: "red", backward: "#000000" })).toThrow(RangeError);
  });

  it("colours arcs by direction, along a gradient, or in one colour", () => {
    const dir = { kind: "direction", forward: "#000001", backward: "#000002" } as const;
    expect(lookColor(list[2], 5, dir)).toBe("#000001"); // 3 → 6
    expect(lookColor(list[3], 5, dir)).toBe("#000002"); // 6 → 2
    expect(lookColor(list[3], 5, { kind: "mono", color: "#123456" })).toBe("#123456");
    const grad = { kind: "gradient", stops: ["#000000", "#ffffff"] } as const;
    expect(lookColor(list[0], 5, grad)).toBe("#000000");
    expect(lookColor(list[4], 5, grad)).toBe("#ffffff");
    expect(lookColor(list[0], 1, grad)).toBe("#000000");
  });

  it("uses at most 32 gradient colours, so arcs batch into few strokes", () => {
    const many = arcs(recaman(3000));
    const groups = groupByLook(many.map((arc) => ({ arc })), many.length, LOOKS.spectrum.light);
    expect(groups.size).toBeLessThanOrEqual(32);
    expect([...groups.values()].reduce((n, g) => n + g.length, 0)).toBe(many.length);
  });

  it("mixes and interpolates hex colours", () => {
    expect(mixHex("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(mixHex("#000000", "#ffffff", 2)).toBe("#ffffff");
    expect(gradientColor(["#ff0000"], 0.7)).toBe("#ff0000");
    expect(gradientColor(["#000000", "#ff0000", "#ffffff"], 0.5)).toBe("#ff0000");
    expect(() => gradientColor([], 0)).toThrow(RangeError);
    expect(() => mixHex("red", "#000000", 0)).toThrow(RangeError);
  });

  it("validates hex colours and measures contrast", () => {
    expect(isHexColor("#2f5bff")).toBe(true);
    expect(isHexColor("#2f5")).toBe(false);
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21);
    expect(contrastRatio("#777777", "#777777")).toBeCloseTo(1);
  });
});

describe("scales", () => {
  it("leaves the chromatic scale alone", () => {
    for (const v of [0, 1, 48, 87, 100]) expect(scaledFrequency(v, "chromatic")).toBeCloseTo(noteFrequency(v));
  });

  it("snaps to the nearest pentatonic or major note, lower on a tie", () => {
    // Key 48 is A4 (in both scales). Key 49 is A#4: between A and C, nearer A.
    expect(scaleKey(48, "pentatonic")).toBe(48);
    expect(scaleKey(49, "pentatonic")).toBe(48);
    // Key 44 is F4: not pentatonic; E (43) and G (46)… E is 1 away, G 2, so E.
    expect(scaleKey(44, "pentatonic")).toBe(43);
    expect(scaleKey(44, "major")).toBe(44);
    // Key 45 is F#4: F and G are both 1 away in major, so F.
    expect(scaleKey(45, "major")).toBe(44);
  });

  it("stays on the keyboard at both ends", () => {
    for (const scale of ["pentatonic", "major"] as const) {
      for (let v = 0; v < 88; v++) {
        const k = scaleKey(v, scale);
        expect(k).toBeGreaterThanOrEqual(0);
        expect(k).toBeLessThanOrEqual(87);
      }
    }
    // Key 1 is A#0; key 87 is C8.
    expect(keyName(scaleKey(87, "pentatonic"))).toBe("C8");
  });

  it("names keys", () => {
    expect(keyName(0)).toBe("A0");
    expect(keyName(48)).toBe("A4");
    expect(keyName(87)).toBe("C8");
    expect(() => keyName(88)).toThrow(RangeError);
    expect(() => scaleKey(-1, "major")).toThrow(RangeError);
  });
});

describe("orbit geometry", () => {
  it("traces an arc on the number line from its start to its end", () => {
    const a = list[2]; // 3 → 6, above
    expect(linePoint(a, 0).x).toBeCloseTo(3);
    expect(linePoint(a, 1).x).toBeCloseTo(6);
    expect(linePoint(a, 0.5)).toEqual({ x: expect.closeTo(4.5), y: expect.closeTo(-1.5) });
    expect(linePoint(list[3], 0.5).y).toBeCloseTo(2); // 6 → 2, below
    expect(linePoint(list[3], 0).x).toBeCloseTo(6);
  });

  it("places 0 at the top of the circle and runs clockwise", () => {
    const { start, end } = orbitCurve(list[0], 4); // 0 → 1 on a circle of diameter 4
    expect(start).toEqual({ x: expect.closeTo(2), y: expect.closeTo(-2) });
    expect(end).toEqual({ x: expect.closeTo(4), y: expect.closeTo(0) });
  });

  it("pulls arcs above the line harder towards the centre than arcs below", () => {
    const above = orbitCurve(list[2], 7).control; // 3 → 6, above
    const below = orbitCurve(list[3], 7).control; // 6 → 2, below
    const dist = (p: { x: number; y: number }) => Math.hypot(p.x - 3.5, p.y);
    expect(dist(above)).toBeLessThan(dist(below));
  });

  it("evaluates points along the orbit curve", () => {
    const c = orbitCurve(list[1], 7);
    expect(orbitPoint(list[1], 0, 7)).toEqual(c.start);
    expect(orbitPoint(list[1], 1, 7)).toEqual(c.end);
    expect(() => orbitCurve(list[1], 0)).toThrow(RangeError);
  });
});

describe("motion", () => {
  it("approaches a target exponentially and never overshoots", () => {
    expect(approach(0, 10, 0, 5)).toBe(0);
    expect(approach(0, 10, 1, 5)).toBeCloseTo(10 * (1 - Math.exp(-5)));
    expect(approach(0, 10, 100, 5)).toBeCloseTo(10);
    expect(() => approach(0, 1, -1, 1)).toThrow(RangeError);
  });

  it("springs towards a target with a little overshoot, then settles", () => {
    let s = { value: 0, velocity: 0 };
    let peak = 0;
    for (let i = 0; i < 400; i++) {
      s = springStep(s, 1, 1 / 60);
      peak = Math.max(peak, s.value);
    }
    expect(peak).toBeGreaterThan(1);
    expect(s.value).toBeCloseTo(1, 3);
    expect(() => springStep(s, 1, -1)).toThrow(RangeError);
  });

  it("tells a tap from a hold", () => {
    expect(pressKind(TAP_HOLD_MS - 1)).toBe("tap");
    expect(pressKind(TAP_HOLD_MS)).toBe("hold");
  });

  it("gives the extent of the first k arcs", () => {
    const e = prefixExtents(list);
    expect(e).toHaveLength(list.length + 1);
    expect(e[0]).toEqual({ width: 0, height: 0 });
    expect(e[3]).toEqual({ width: 6, height: 3 }); // 0 1 3 6
    expect(e[5]).toEqual({ width: 7, height: 5 });
  });
});

describe("toSvg with looks and layouts", () => {
  it("colours paths with a look", () => {
    const svg = toSvg(6, { look: { kind: "direction", forward: "#111111", backward: "#222222" } });
    expect(svg.match(/<path /g)).toHaveLength(2);
    expect(svg).toContain('stroke="#222222"');
  });

  it("draws the orbit layout as quadratic curves in a square box", () => {
    const svg = toSvg(6, { layout: "orbit", look: { kind: "mono", color: "#000000" } });
    expect(svg).toMatch(/d="M3.5 -3.5Q/); // 0 sits at the top of a circle of diameter 7
    expect(svg).not.toContain("A0.5");
    expect(svg).toMatch(/viewBox="-1 -4.5 9 9"/);
  });

  it("falls back to the line layout when there is nothing to bend", () => {
    expect(toSvg(1, { layout: "orbit" })).toMatch(/viewBox="-1 -1.5 2 3"/);
  });

  it("rejects look colours that would break out of an attribute", () => {
    const bad = '#000"/><script>';
    expect(() => toSvg(6, { look: { kind: "mono", color: bad } })).toThrow(RangeError);
    expect(() => toSvg(6, { look: { kind: "direction", forward: "#111111", backward: bad } })).toThrow(RangeError);
    expect(() => toSvg(6, { look: { kind: "gradient", stops: ["#111111", bad] } })).toThrow(RangeError);
  });
});
