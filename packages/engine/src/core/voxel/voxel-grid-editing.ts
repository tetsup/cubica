import { VoxelGrid, type GridSize, type MaterialId } from "./voxel-grid.ts";
import type { VoxelMaterialDefinition } from "./voxel-material.ts";

export interface VoxelBoxBounds {
  readonly from: readonly [number, number, number];
  readonly to: readonly [number, number, number];
}

export type VoxelBoxOperation = "add" | "subtract";

/** Creates a one-voxel-thick hollow shell inside the supplied grid bounds. */
export function createHollowVoxelGrid(
  size: GridSize,
  materials: readonly VoxelMaterialDefinition[],
  materialId: MaterialId,
  bounds: VoxelBoxBounds = {
    from: [0, 0, 0],
    to: [size.x, size.y, size.z],
  },
  wallThickness = 1,
): VoxelGrid {
  validateBounds(size, bounds);
  if (!Number.isSafeInteger(wallThickness) || wallThickness < 1) {
    throw new RangeError("Wall thickness must be a positive integer");
  }
  if (!materials.some((material) => material.id === materialId)) {
    throw new RangeError(`Unknown voxel material: ${materialId}`);
  }

  const grid = new VoxelGrid(size, undefined, materials);
  const [minX, minY, minZ] = bounds.from;
  const [maxX, maxY, maxZ] = bounds.to;
  for (let z = minZ; z < maxZ; z += 1) {
    for (let y = minY; y < maxY; y += 1) {
      for (let x = minX; x < maxX; x += 1) {
        const isBoundary =
          x - minX < wallThickness ||
          maxX - 1 - x < wallThickness ||
          y - minY < wallThickness ||
          maxY - 1 - y < wallThickness ||
          z - minZ < wallThickness ||
          maxZ - 1 - z < wallThickness;
        if (isBoundary) grid.set(x, y, z, materialId);
      }
    }
  }
  return grid;
}

/** Adds or subtracts an axis-aligned, half-open cuboid from a voxel grid. */
export function applyVoxelBox(
  grid: VoxelGrid,
  bounds: VoxelBoxBounds,
  operation: VoxelBoxOperation,
  materialId: MaterialId,
): VoxelGrid {
  validateBounds(grid.size, bounds);
  if (operation === "add" && !grid.materialsView.has(materialId)) {
    throw new RangeError(`Unknown voxel material: ${materialId}`);
  }

  const next = new VoxelGrid(grid.size, grid.copyData(), [
    ...grid.materialsView.values(),
  ]);
  const value = operation === "add" ? materialId : 0;
  const [minX, minY, minZ] = bounds.from;
  const [maxX, maxY, maxZ] = bounds.to;
  for (let z = minZ; z < maxZ; z += 1) {
    for (let y = minY; y < maxY; y += 1) {
      for (let x = minX; x < maxX; x += 1) next.set(x, y, z, value);
    }
  }
  return next;
}

function validateBounds(size: GridSize, bounds: VoxelBoxBounds): void {
  for (let axis = 0; axis < 3; axis += 1) {
    const from = bounds.from[axis]!;
    const to = bounds.to[axis]!;
    const limit = axis === 0 ? size.x : axis === 1 ? size.y : size.z;
    if (
      !Number.isSafeInteger(from) ||
      !Number.isSafeInteger(to) ||
      from < 0 ||
      to > limit ||
      from >= to
    ) {
      throw new RangeError(
        "Voxel box bounds must be non-empty and inside the grid",
      );
    }
  }
}
