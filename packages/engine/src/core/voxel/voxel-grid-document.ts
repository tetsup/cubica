import type { Vector3Tuple } from "../math/transform-document.ts";
import type { MaterialId } from "./voxel-grid.ts";
import type { VoxelMaterialDefinition } from "./voxel-material.ts";

export type GridSizeTuple = Vector3Tuple;

export interface VoxelBoxDocument {
  readonly from: Vector3Tuple;
  readonly to: Vector3Tuple;
  readonly material: MaterialId;
}

/**
 * Serializable grid data. Material IDs are local to this grid; zero means empty.
 * The material palette is copied together with the grid when importing a Part.
 */
export interface VoxelGridDocument {
  readonly size: GridSizeTuple;
  readonly materials: readonly VoxelMaterialDefinition[];
  readonly boxes: readonly VoxelBoxDocument[];
}
