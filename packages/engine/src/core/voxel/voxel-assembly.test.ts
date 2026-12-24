import assert from "node:assert/strict";
import { test } from "vitest";
import { VoxelAssembly } from "./voxel-assembly.ts";
import { VoxelGridPlacement } from "./voxel-grid-placement.ts";
import { VoxelGrid } from "./voxel-grid.ts";

test("VoxelAssembly keeps independently transformed grids as separate placements", () => {
  const grid = new VoxelGrid({ x: 1, y: 1, z: 1 });
  const first = new VoxelGridPlacement(grid);
  const second = new VoxelGridPlacement(grid, {
    position: { x: 1, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
    scale: { x: 1, y: 1, z: 1 },
  });
  const assembly = new VoxelAssembly();
  assembly.add(first);
  assembly.add(second);
  assert.equal(assembly.size, 2);
  assert.equal(assembly.placementsView[0], first);
  assert.equal(assembly.placementsView[1], second);
  assert.equal(assembly.remove(first), true);
  assert.equal(assembly.remove(first), false);
});

test("VoxelGridPlacement copies transforms at its boundary", () => {
  const transform = {
    position: { x: 1, y: 2, z: 3 },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
    scale: { x: 1, y: 1, z: 1 },
  };
  const placement = new VoxelGridPlacement(
    new VoxelGrid({ x: 1, y: 1, z: 1 }),
    transform,
  );
  transform.position.x = 99;
  assert.equal(placement.transform.position.x, 1);
});
