import { describe, expect, it } from "vitest";
import { buildRangeCells } from "./object-placement.ts";

describe("buildRangeCells", () => {
  it("creates a line along one selected axis", () => {
    expect(buildRangeCells([1, 2, 3], [3, 9, 9], "x", "fill")).toEqual([
      [1, 2, 3],
      [2, 2, 3],
      [3, 2, 3],
    ]);
  });

  it("creates ranges along Y and Z independently", () => {
    expect(buildRangeCells([1, 2, 3], [8, 4, 9], "y", "fill")).toEqual([
      [1, 2, 3],
      [1, 3, 3],
      [1, 4, 3],
    ]);
    expect(buildRangeCells([1, 2, 3], [8, 9, 5], "z", "fill")).toEqual([
      [1, 2, 3],
      [1, 2, 4],
      [1, 2, 5],
    ]);
  });

  it("creates a filled plane for two selected axes", () => {
    expect(buildRangeCells([1, 2, 3], [2, 3, 9], "xy", "fill")).toEqual([
      [1, 2, 3],
      [1, 3, 3],
      [2, 2, 3],
      [2, 3, 3],
    ]);
  });

  it("creates a filled volume for all three axes", () => {
    expect(buildRangeCells([0, 0, 0], [1, 1, 1], "xyz", "fill")).toHaveLength(
      8,
    );
  });

  it("creates a perimeter for a plane in frame mode", () => {
    expect(buildRangeCells([0, 0, 2], [2, 2, 8], "xy", "frame")).toEqual([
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

  it("creates only the outer shell for a volume in frame mode", () => {
    expect(buildRangeCells([0, 0, 0], [2, 2, 2], "xyz", "frame")).toHaveLength(
      26,
    );
  });

  it("creates a line unchanged in frame mode", () => {
    expect(buildRangeCells([0, 1, 1], [2, 8, 8], "x", "frame")).toEqual([
      [0, 1, 1],
      [1, 1, 1],
      [2, 1, 1],
    ]);
  });

  it("supports reverse ranges and every axis pair", () => {
    expect(buildRangeCells([2, 3, 4], [0, 1, 9], "yz", "fill")).toEqual([
      [2, 1, 4],
      [2, 1, 5],
      [2, 1, 6],
      [2, 1, 7],
      [2, 1, 8],
      [2, 1, 9],
      [2, 2, 4],
      [2, 2, 5],
      [2, 2, 6],
      [2, 2, 7],
      [2, 2, 8],
      [2, 2, 9],
      [2, 3, 4],
      [2, 3, 5],
      [2, 3, 6],
      [2, 3, 7],
      [2, 3, 8],
      [2, 3, 9],
    ]);
    expect(buildRangeCells([0, 0, 0], [1, 0, 1], "xz", "fill")).toEqual([
      [0, 0, 0],
      [0, 0, 1],
      [1, 0, 0],
      [1, 0, 1],
    ]);
  });
});
