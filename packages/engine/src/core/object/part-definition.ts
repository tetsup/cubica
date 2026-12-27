import type { Vector3Tuple } from "../math/transform-document.ts";
import type { VoxelGridDocument } from "../voxel/voxel-grid-document.ts";

/** A standalone, self-contained Part asset. It never references another Part. */
export interface PartDefinitionDocument {
  readonly version: 1;
  readonly kind: "object-part";
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly origin: Vector3Tuple;
  readonly grid: VoxelGridDocument;
}
