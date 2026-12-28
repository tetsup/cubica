import { describe, expect, it } from "vitest";
import { VoxelGrid } from "./voxel-grid.ts";

describe("VoxelGrid.build", () => {
  it("greedily merges the six exterior faces of a solid cuboid", () => {
    const grid = new VoxelGrid({ x: 2, y: 2, z: 2 });
    grid.fill(7);

    const mesh = grid.build();

    expect(mesh.positions).toHaveLength(6 * 4 * 3);
    expect(mesh.normals).toHaveLength(mesh.positions.length);
    expect(mesh.materialIds).toEqual(new Uint16Array(24).fill(7));
    expect(mesh.indices).toHaveLength(6 * 6);
  });

  it("keeps material boundaries while merging coplanar faces", () => {
    const grid = new VoxelGrid({ x: 2, y: 1, z: 1 });
    grid.set(0, 0, 0, 3);
    grid.set(1, 0, 0, 4);

    const mesh = grid.build();

    expect(mesh.materialIds).toContain(3);
    expect(mesh.materialIds).toContain(4);
    expect(mesh.indices).toHaveLength(10 * 6);
  });

  it("returns an empty mesh for an empty grid", () => {
    const mesh = new VoxelGrid({ x: 1, y: 1, z: 1 }).build();

    expect(mesh.positions).toHaveLength(0);
    expect(mesh.indices).toHaveLength(0);
  });
});

it("keeps both sides of a boundary between opaque and transparent voxels", () => {
  const grid = new VoxelGrid({ x: 2, y: 1, z: 1 }, new Uint16Array([1, 2]), [
    { id: 1, name: "stone", render: { mode: "opaque", color: "#888888" } },
    {
      id: 2,
      name: "glass",
      render: { mode: "transparent", color: "#aaddff", opacity: 0.4 },
    },
  ]);

  expect(grid.build().indices).toHaveLength(12 * 6);
});
