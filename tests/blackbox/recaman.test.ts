import { describe, expect, it } from "vitest";
import { recaman } from "@/core";

describe("recaman", () => {
  it("starts 0, 1, 3, 6, 2, 7, 13, 20, 12, 21, 11", () => {
    expect(recaman(11)).toEqual([0, 1, 3, 6, 2, 7, 13, 20, 12, 21, 11]);
  });

  it("returns an empty list for length 0", () => {
    expect(recaman(0)).toEqual([]);
  });

  it("never repeats a value reached by a backward step", () => {
    const seq = recaman(500);
    for (let n = 1; n < seq.length; n++) {
      if (seq[n] < seq[n - 1]) expect(seq.slice(0, n)).not.toContain(seq[n]);
    }
  });

  it("rejects a negative or fractional length", () => {
    expect(() => recaman(-1)).toThrow(RangeError);
    expect(() => recaman(2.5)).toThrow(RangeError);
  });
});
