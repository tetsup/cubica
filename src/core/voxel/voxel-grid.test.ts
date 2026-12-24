import assert from "node:assert/strict";
import { test } from "vitest";
import { VoxelGrid } from "./voxel-grid.ts";

test("VoxelGrid stores material IDs in x-major order and reserves zero for empty", () => {
  const grid = new VoxelGrid({ x: 2, y: 2, z: 2 });
  assert.equal(grid.get(1, 0, 0), 0);
  grid.set(1, 0, 0, 7);
  grid.set(0, 1, 0, 9);
  assert.equal(grid.get(1, 0, 0), 7);
  assert.equal(grid.get(0, 1, 0), 9);
});

test("VoxelGrid validates dimensions, coordinates, and material IDs", () => {
  assert.throws(() => new VoxelGrid({ x: 0, y: 1, z: 1 }), RangeError);
  const grid = new VoxelGrid({ x: 1, y: 1, z: 1 });
  assert.throws(() => grid.get(1, 0, 0), RangeError);
  assert.throws(() => grid.set(0, 0, 0, 65536), RangeError);
});

test("VoxelGrid revisions change only when voxel data changes", () => {
  const grid = new VoxelGrid({ x: 1, y: 1, z: 1 });
  grid.set(0, 0, 0, 0);
  assert.equal(grid.revision, 0);
  grid.set(0, 0, 0, 3);
  assert.equal(grid.revision, 1);
  grid.fill(3);
  assert.equal(grid.revision, 1);
  grid.fill(4);
  assert.equal(grid.revision, 2);
});

test("VoxelGrid copies constructor data and exported data", () => {
  const source = new Uint16Array([5]);
  const grid = new VoxelGrid({ x: 1, y: 1, z: 1 }, source);
  source[0] = 8;
  const copy = grid.copyData();
  copy[0] = 9;
  assert.equal(grid.get(0, 0, 0), 5);
});
