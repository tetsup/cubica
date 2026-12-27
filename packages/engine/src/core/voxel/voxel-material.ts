import type { MaterialId } from "./voxel-grid.ts";

export interface EmissionDefinition {
  readonly color: string;
  readonly intensity: number;
}

export type VoxelMaterialRenderDefinition =
  | {
      readonly mode: "opaque";
      readonly color: string;
      readonly emission?: EmissionDefinition;
    }
  | {
      readonly mode: "transparent";
      readonly color: string;
      readonly opacity: number;
      readonly emission?: EmissionDefinition;
    };

/** A grid-local material. It describes rendering, not collision or light propagation. */
export interface VoxelMaterialDefinition {
  readonly id: MaterialId;
  readonly name: string;
  readonly render: VoxelMaterialRenderDefinition;
}
