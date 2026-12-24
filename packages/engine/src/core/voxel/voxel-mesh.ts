export interface VoxelMesh {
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
): VoxelMesh {
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    materialIds: new Uint16Array(materialIds),
    indices: new Uint32Array(indices),
  };
}
