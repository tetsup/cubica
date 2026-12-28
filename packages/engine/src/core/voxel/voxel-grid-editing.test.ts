import { describe, expect, it } from "vitest";
import { VoxelGrid } from "./voxel-grid.ts";
import { applyVoxelBox, createHollowVoxelGrid } from "./voxel-grid-editing.ts";

const materials = [
  {
    id: 1,
    name: "stone",
    render: { mode: "opaque" as const, color: "#888888" },
  },
];

describe("VoxelGrid editing", () => {
  it("creates a one-voxel-thick hollow shell with renderable inner faces", () => {
    const grid = createHollowVoxelGrid({ x: 4, y: 4, z: 4 }, materials, 1);

    expect(grid.get(0, 0, 0)).toBe(1);
    expect(grid.get(1, 1, 1)).toBe(0);
    expect(grid.copyData().filter((value) => value !== 0)).toHaveLength(56);
    expect(grid.build().indices).toHaveLength(12 * 6);
  });

  it("creates a hollow cuboid within the grid bounds", () => {
    const grid = createHollowVoxelGrid({ x: 6, y: 6, z: 6 }, materials, 1, {
      from: [1, 1, 1],
      to: [5, 5, 5],
    });

    expect(grid.get(1, 1, 1)).toBe(1);
    expect(grid.get(2, 2, 2)).toBe(0);
    expect(grid.get(0, 0, 0)).toBe(0);
  });

  it("adds and subtracts cuboids without changing cells outside their bounds", () => {
    const empty = new VoxelGrid({ x: 4, y: 4, z: 4 }, undefined, materials);
    const added = applyVoxelBox(
      empty,
      { from: [1, 1, 1], to: [3, 3, 3] },
      "add",
      1,
    );
    const cut = applyVoxelBox(
      added,
      { from: [1, 1, 1], to: [2, 2, 2] },
      "subtract",
      1,
    );

    expect(added.get(1, 1, 1)).toBe(1);
    expect(cut.get(1, 1, 1)).toBe(0);
    expect(cut.get(2, 2, 2)).toBe(1);
    expect(cut.get(0, 0, 0)).toBe(0);
  });

  it("rejects invalid bounds and wall thickness", () => {
    expect(() =>
      createHollowVoxelGrid({ x: 4, y: 4, z: 4 }, materials, 1, {
        from: [0, 0, 0],
        to: [5, 4, 4],
      }),
    ).toThrow(RangeError);
    expect(() =>
      createHollowVoxelGrid({ x: 4, y: 4, z: 4 }, materials, 1, undefined, 0),
    ).toThrow(RangeError);
  });
});
