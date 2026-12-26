import { describe, expect, it } from "vitest";
import {
  buildPlaneCells,
  extrudePlaneCells,
  getPlaneAxis,
} from "./object-placement.ts";

describe("getPlaneAxis", () => {
  it("recognizes each axis and direction", () => {
    expect(getPlaneAxis([1, 0, 0])).toEqual({ axis: 0, direction: 1 });
    expect(getPlaneAxis([0, -1, 0])).toEqual({ axis: 1, direction: -1 });
    expect(getPlaneAxis([0, 0, 1])).toEqual({ axis: 2, direction: 1 });
  });

  it("rejects non-axis-aligned normals", () => {
    expect(getPlaneAxis([1, 1, 0])).toBeUndefined();
    expect(getPlaneAxis([0, 0, 0])).toBeUndefined();
  });
});

describe("buildPlaneCells", () => {
  it("fills an axis-aligned rectangle on the selected plane", () => {
    expect(buildPlaneCells([2, 3, 4], [4, 5, 9], 2, "fill")).toEqual([
      [2, 3, 4],
      [2, 4, 4],
      [2, 5, 4],
      [3, 3, 4],
      [3, 4, 4],
      [3, 5, 4],
      [4, 3, 4],
      [4, 4, 4],
      [4, 5, 4],
    ]);
  });

  it("creates only the perimeter for frame mode", () => {
    expect(buildPlaneCells([0, 0, 2], [2, 2, 8], 2, "frame")).toEqual([
      [0, 0, 2],
      [0, 1, 2],
      [0, 2, 2],
      [1, 0, 2],
      [1, 2, 2],
      [2, 0, 2],
      [2, 1, 2],
      [2, 2, 2],
    ]);
  });

  it("supports a one-cell-wide rectangle", () => {
    expect(buildPlaneCells([1, 2, 3], [1, 4, 3], 0, "fill")).toEqual([
      [1, 2, 3],
      [1, 3, 3],
      [1, 4, 3],
    ]);
  });
});

describe("extrudePlaneCells", () => {
  it("extrudes in the selected positive direction", () => {
    expect(
      extrudePlaneCells(
        [
          [0, 0, 2],
          [1, 0, 2],
        ],
        2,
        1,
        4,
      ),
    ).toEqual([
      [0, 0, 2],
      [1, 0, 2],
      [0, 0, 3],
      [1, 0, 3],
      [0, 0, 4],
      [1, 0, 4],
    ]);
  });

  it("extrudes in the selected negative direction", () => {
    expect(extrudePlaneCells([[2, 0, 0]], 0, -1, 0)).toEqual([
      [2, 0, 0],
      [1, 0, 0],
      [0, 0, 0],
    ]);
  });

  it("keeps the base face when the extrusion point is behind the plane", () => {
    expect(extrudePlaneCells([[2, 0, 0]], 0, 1, 1)).toEqual([[2, 0, 0]]);
  });
});
