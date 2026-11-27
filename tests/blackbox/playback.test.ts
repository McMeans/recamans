import { describe, expect, it } from "vitest";
import { advance, arcs, recaman, visibleArcs } from "@/core";

describe("advance", () => {
  it("moves forward by elapsed time × speed", () => {
    expect(advance(0, 500, 10, 100)).toBe(5);
    expect(advance(2.5, 100, 10, 100)).toBe(3.5);
  });

  it("stops at the last arc and never goes below zero", () => {
    expect(advance(98, 10_000, 10, 99)).toBe(99);
    expect(advance(-3, 0, 10, 99)).toBe(0);
  });

  it("does not move while paused (zero elapsed time or speed)", () => {
    expect(advance(4, 0, 10, 99)).toBe(4);
    expect(advance(4, 1000, 0, 99)).toBe(4);
  });

  it("rejects negative or NaN inputs", () => {
    expect(() => advance(0, -1, 10, 99)).toThrow(RangeError);
    expect(() => advance(0, 1, NaN, 99)).toThrow(RangeError);
    expect(() => advance(0, 1, 10, -1)).toThrow(RangeError);
    expect(() => advance(NaN, 1, 10, 99)).toThrow(RangeError);
  });
});

describe("visibleArcs", () => {
  const list = arcs(recaman(6)); // 5 arcs

  it("shows complete arcs plus the partly drawn one", () => {
    const v = visibleArcs(list, 2.25);
    expect(v.map((x) => [x.arc.step, x.fraction])).toEqual([[1, 1], [2, 1], [3, 0.25]]);
  });

  it("shows nothing at the start and everything at the end", () => {
    expect(visibleArcs(list, 0)).toEqual([]);
    expect(visibleArcs(list, 5)).toHaveLength(5);
    expect(visibleArcs(list, 99).every((x) => x.fraction === 1)).toBe(true);
    expect(visibleArcs(list, -1)).toEqual([]);
  });
});
