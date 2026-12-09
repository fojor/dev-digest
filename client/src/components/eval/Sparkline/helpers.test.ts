import { describe, expect, it } from "vitest";
import { lastPoint, sparkPath } from "./helpers";

describe("sparkPath", () => {
  it("returns an empty path without values", () => {
    expect(sparkPath([], 10, 10)).toBe("");
    expect(sparkPath([null, null], 10, 10)).toBe("");
  });

  it("scales min to the bottom and max to the top, oldest left", () => {
    expect(sparkPath([0, 1], 100, 20)).toBe("M0.0 20.0 L100.0 0.0");
  });

  it("skips null values and breaks the line instead of drawing zero (AC-68)", () => {
    expect(sparkPath([0, null, 1], 100, 20)).toBe("M0.0 20.0 M100.0 0.0");
  });

  it("draws a flat series in the middle", () => {
    expect(sparkPath([0.5, 0.5], 10, 10)).toBe("M0.0 5.0 L10.0 5.0");
  });
});

describe("lastPoint", () => {
  it("is the last defined value", () => {
    expect(lastPoint([0, 1, null], 100, 20)).toEqual({ x: 50, y: 0 });
    expect(lastPoint([null], 100, 20)).toBeNull();
  });
});
