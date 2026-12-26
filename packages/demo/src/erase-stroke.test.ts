import { describe, expect, it } from "vitest";
import { samplePointerSegment } from "./erase-stroke.ts";

describe("samplePointerSegment", () => {
  it("includes the endpoint and keeps samples within the maximum spacing", () => {
    const start = { x: 10, y: 20 };
    const end = { x: 31, y: 48 };
    const samples = samplePointerSegment(start, end, 2);
    const points = [start, ...samples];

    expect(samples.at(-1)).toEqual(end);
    for (let index = 1; index < points.length; index += 1) {
      expect(
        Math.hypot(
          points[index]!.x - points[index - 1]!.x,
          points[index]!.y - points[index - 1]!.y,
        ),
      ).toBeLessThanOrEqual(2);
    }
  });

  it("returns the endpoint for a stationary pointer", () => {
    expect(samplePointerSegment({ x: 4, y: 8 }, { x: 4, y: 8 })).toEqual([
      { x: 4, y: 8 },
    ]);
  });

  it("rejects non-positive sample spacing", () => {
    expect(() =>
      samplePointerSegment({ x: 0, y: 0 }, { x: 1, y: 1 }, 0),
    ).toThrow(RangeError);
  });
});
