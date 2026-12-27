import { buildVoxelGrid } from "./voxel-grid-builder.ts";
import type { VoxelMesh } from "./voxel-mesh.ts";
import type { VoxelMaterialDefinition } from "./voxel-material.ts";

export interface GridSize {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export type Voxel = number;
export type MaterialId = Voxel;

/** Material ID zero is reserved for an empty voxel. */
export const EMPTY_MATERIAL_ID: MaterialId = 0;

export class VoxelGrid {
  readonly size: GridSize;
  private readonly voxels: Uint16Array;
  private currentRevision = 0;
  private readonly materials: ReadonlyMap<MaterialId, VoxelMaterialDefinition>;

  constructor(
    size: GridSize,
    voxels?: Uint16Array,
    materials: readonly VoxelMaterialDefinition[] = [],
  ) {
    this.validateSize(size);
    const volume = size.x * size.y * size.z;

    if (voxels && voxels.length !== volume) {
      throw new RangeError(
        `Expected ${volume} voxel values, received ${voxels.length}`,
      );
    }

    this.size = { ...size };
    this.voxels = voxels ? new Uint16Array(voxels) : new Uint16Array(volume);
    const materialMap = new Map<MaterialId, VoxelMaterialDefinition>();
    for (const material of materials) {
      if (
        !Number.isInteger(material.id) ||
        material.id <= 0 ||
        material.id > 0xffff ||
        materialMap.has(material.id)
      ) {
        throw new RangeError(
          "Grid material IDs must be unique non-zero uint16 values",
        );
      }
      materialMap.set(material.id, structuredClone(material));
    }
    this.materials = materialMap;
  }

  build(): VoxelMesh {
    return buildVoxelGrid(this);
  }

  get revision(): number {
    return this.currentRevision;
  }

  get materialsView(): ReadonlyMap<MaterialId, VoxelMaterialDefinition> {
    return new Map(this.materials);
  }

  get(x: number, y: number, z: number): MaterialId {
    return this.voxels[this.indexOf(x, y, z)] ?? EMPTY_MATERIAL_ID;
  }

  set(x: number, y: number, z: number, materialId: MaterialId): void {
    if (
      !Number.isInteger(materialId) ||
      materialId < 0 ||
      materialId > 0xffff
    ) {
      throw new RangeError("Material ID must be an unsigned 16-bit integer");
    }

    const index = this.indexOf(x, y, z);
    if (this.voxels[index] !== materialId) {
      this.voxels[index] = materialId;
      this.currentRevision += 1;
    }
  }

  fill(materialId: MaterialId): void {
    if (
      !Number.isInteger(materialId) ||
      materialId < 0 ||
      materialId > 0xffff
    ) {
      throw new RangeError("Material ID must be an unsigned 16-bit integer");
    }

    if (this.voxels.some((value) => value !== materialId)) {
      this.voxels.fill(materialId);
      this.currentRevision += 1;
    }
  }

  copyData(): Uint16Array {
    return new Uint16Array(this.voxels);
  }

  private indexOf(x: number, y: number, z: number): number {
    if (
      !Number.isInteger(x) ||
      !Number.isInteger(y) ||
      !Number.isInteger(z) ||
      x < 0 ||
      y < 0 ||
      z < 0 ||
      x >= this.size.x ||
      y >= this.size.y ||
      z >= this.size.z
    ) {
      throw new RangeError(
        `Voxel coordinate out of bounds: (${x}, ${y}, ${z})`,
      );
    }

    return x + this.size.x * (y + this.size.y * z);
  }

  private validateSize(size: GridSize): void {
    const dimensions = [size.x, size.y, size.z];
    if (
      !dimensions.every(
        (dimension) => Number.isSafeInteger(dimension) && dimension > 0,
      )
    ) {
      throw new RangeError("Grid dimensions must be positive safe integers");
    }

    if (!Number.isSafeInteger(size.x * size.y * size.z)) {
      throw new RangeError("Grid volume exceeds the safe integer range");
    }
  }
}
