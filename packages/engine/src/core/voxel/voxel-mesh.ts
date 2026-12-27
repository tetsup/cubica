import type { MaterialId } from "./voxel-grid.ts";
import type { VoxelMaterialDefinition } from "./voxel-material.ts";

export interface VoxelMesh {
  readonly materials: ReadonlyMap<MaterialId, VoxelMaterialDefinition>;
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly materialIds: Uint16Array;
  readonly indices: Uint32Array;
}

export function createVoxelMesh(
  positions: number[],
  normals: number[],
  materialIds: number[],
  indices: number[],
  materials: ReadonlyMap<MaterialId, VoxelMaterialDefinition> = new Map(),
): VoxelMesh {
  return {
    materials: new Map(materials),
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    materialIds: new Uint16Array(materialIds),
    indices: new Uint32Array(indices),
  };
}
