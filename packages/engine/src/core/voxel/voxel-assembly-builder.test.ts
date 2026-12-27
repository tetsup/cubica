import { describe, expect, it } from "vitest";
import { VoxelAssembly } from "./voxel-assembly.ts";
import { VoxelGridPlacement } from "./voxel-grid-placement.ts";
import { VoxelGrid } from "./voxel-grid.ts";

describe("VoxelAssembly.build", () => {
  it("builds and merges all placed grids using their transforms", () => {
    const grid = new VoxelGrid({ x: 1, y: 1, z: 1 });
    grid.fill(5);
    const assembly = new VoxelAssembly();
    assembly.add(
      new VoxelGridPlacement(grid, {
        position: { x: 2, y: 3, z: 4 },
        rotation: { x: 0, y: 0, z: 0, w: 1 },
        scale: { x: 2, y: 1, z: 1 },
      }),
    );

    const mesh = assembly.build();

    expect(mesh.positions).toHaveLength(72);
    expect(mesh.indices).toHaveLength(36);
    expect(mesh.positions[0]).toBe(4);
    expect(mesh.positions[1]).toBe(3);
    expect(mesh.positions[2]).toBe(4);
  });

  it("applies quaternion rotation to grid vertices", () => {
    const grid = new VoxelGrid({ x: 1, y: 1, z: 1 });
    grid.fill(1);
    const assembly = new VoxelAssembly();
    assembly.add(
      new VoxelGridPlacement(grid, {
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 },
        scale: { x: 1, y: 1, z: 1 },
      }),
    );

    const mesh = assembly.build();

    expect(mesh.positions[0]).toBeCloseTo(0);
    expect(mesh.positions[1]).toBeCloseTo(1);
    expect(mesh.positions[2]).toBeCloseTo(0);
  });

  it("reverses triangle winding for mirrored placements", () => {
    const grid = new VoxelGrid({ x: 1, y: 1, z: 1 });
    grid.fill(1);
    const assembly = new VoxelAssembly();
    assembly.add(
      new VoxelGridPlacement(grid, {
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0, w: 1 },
        scale: { x: -1, y: 1, z: 1 },
      }),
    );

    const mesh = assembly.build();

    expect(mesh.indices.slice(0, 3)).toEqual(new Uint32Array([0, 2, 1]));
  });

  it("combines independent placements into one mesh", () => {
    const grid = new VoxelGrid({ x: 1, y: 1, z: 1 });
    grid.fill(1);
    const assembly = new VoxelAssembly();
    assembly.add(new VoxelGridPlacement(grid));
    assembly.add(
      new VoxelGridPlacement(grid, {
        position: { x: 2, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0, w: 1 },
        scale: { x: 1, y: 1, z: 1 },
      }),
    );

    expect(assembly.build().indices).toHaveLength(72);
  });
});

it("keeps grid-local material palettes distinct when merging placements", () => {
  const red = new VoxelGrid({ x: 1, y: 1, z: 1 }, undefined, [
    { id: 1, name: "red", render: { mode: "opaque", color: "#ff0000" } },
  ]);
  red.fill(1);
  const blue = new VoxelGrid({ x: 1, y: 1, z: 1 }, undefined, [
    { id: 1, name: "blue", render: { mode: "opaque", color: "#0000ff" } },
  ]);
  blue.fill(1);
  const assembly = new VoxelAssembly();
  assembly.add(new VoxelGridPlacement(red));
  assembly.add(
    new VoxelGridPlacement(blue, {
      position: { x: 2, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0, w: 1 },
      scale: { x: 1, y: 1, z: 1 },
    }),
  );

  const mesh = assembly.build();
  expect(mesh.materials.size).toBe(2);
  expect(new Set(mesh.materialIds).size).toBe(2);
  expect(
    [...mesh.materials.values()]
      .map((material) => material.render.color)
      .sort(),
  ).toEqual(["#0000ff", "#ff0000"]);
});
