import { describe, expect, it } from "vitest";
import { VoxelGrid } from "@cubica/engine";
import {
  copyVoxelCells,
  findConnectedVoxelCells,
  interpolateVoxelStrokeCells,
  pasteVoxelCells,
} from "./voxel-grid-paint.ts";

const materials = [
  {
    id: 1,
    name: "stone",
    render: { mode: "opaque" as const, color: "#888888" },
  },
  {
    id: 2,
    name: "paint",
    render: { mode: "opaque" as const, color: "#00ff00" },
  },
];

describe("voxel paint tools", () => {
  it("finds only face-connected cells with the same material", () => {
    const grid = new VoxelGrid({ x: 4, y: 4, z: 4 }, undefined, materials);
    grid.set(0, 0, 0, 1);
    grid.set(1, 0, 0, 1);
    grid.set(0, 1, 0, 1);
    grid.set(0, 0, 1, 1);
    grid.set(2, 0, 0, 2);

    expect(findConnectedVoxelCells(grid, [0, 0, 0])).toHaveLength(4);
    expect(findConnectedVoxelCells(grid, [0, 0, 0], 2)).toHaveLength(3);
    expect(findConnectedVoxelCells(grid, [2, 0, 0])).toHaveLength(1);
  });

  it("copies selected cells with their relative positions and materials", () => {
    const grid = new VoxelGrid({ x: 4, y: 4, z: 4 }, undefined, materials);
    grid.set(2, 1, 0, 1);
    grid.set(3, 1, 0, 2);

    expect(
      copyVoxelCells(grid, [
        [2, 1, 0],
        [3, 1, 0],
      ]),
    ).toEqual({
      cells: [
        { offset: [0, 0, 0], material: 1 },
        { offset: [1, 0, 0], material: 2 },
      ],
    });
  });

  it("interpolates between pointer samples so fast brush strokes do not skip cells", () => {
    expect(interpolateVoxelStrokeCells([0, 2, 1], [4, 2, 1])).toEqual([
      [0, 2, 1],
      [1, 2, 1],
      [2, 2, 1],
      [3, 2, 1],
      [4, 2, 1],
    ]);
    const diagonal = interpolateVoxelStrokeCells([0, 0, 0], [2, 2, 0]);
    expect(diagonal).toEqual([
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
      [2, 1, 0],
      [2, 2, 0],
    ]);
    expect(
      diagonal.every(
        (cell, index) =>
          index === 0 ||
          cell.reduce(
            (distance, value, axis) =>
              distance + Math.abs(value - diagonal[index - 1]![axis]!),
            0,
          ) === 1,
      ),
    ).toBe(true);
  });

  it("pastes copied cells at an anchor and skips out-of-bounds cells", () => {
    const grid = new VoxelGrid({ x: 4, y: 4, z: 4 }, undefined, materials);
    const clipboard = {
      cells: [
        { offset: [0, 0, 0] as [number, number, number], material: 1 },
        { offset: [1, 0, 0] as [number, number, number], material: 2 },
        { offset: [2, 0, 0] as [number, number, number], material: 1 },
      ],
    };

    expect(pasteVoxelCells(grid, clipboard, [2, 1, 1])).toBe(2);
    expect(grid.get(2, 1, 1)).toBe(1);
    expect(grid.get(3, 1, 1)).toBe(2);
  });
});
