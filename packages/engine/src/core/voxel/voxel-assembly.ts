import { buildVoxelAssembly } from "./voxel-assembly-builder.ts";
import type { VoxelMesh } from "./voxel-mesh.ts";
import { VoxelGridPlacement } from "./voxel-grid-placement.ts";

export class VoxelAssembly {
  private readonly placements: VoxelGridPlacement[] = [];

  build(): VoxelMesh {
    return buildVoxelAssembly(this);
  }

  add(placement: VoxelGridPlacement): void {
    if (this.placements.includes(placement)) {
      throw new Error("VoxelGrid placement is already in this assembly");
    }
    this.placements.push(placement);
  }

  remove(placement: VoxelGridPlacement): boolean {
    const index = this.placements.indexOf(placement);
    if (index < 0) return false;
    this.placements.splice(index, 1);
    return true;
  }

  get placementsView(): readonly VoxelGridPlacement[] {
    return [...this.placements];
  }

  get size(): number {
    return this.placements.length;
  }
}
