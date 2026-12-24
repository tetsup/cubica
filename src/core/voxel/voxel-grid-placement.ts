import {
  copyTransform,
  identityTransform,
  type Transform,
  validateTransform,
} from "../math/transform.ts";
import { VoxelGrid } from "./voxel-grid.ts";

export class VoxelGridPlacement {
  readonly grid: VoxelGrid;
  private currentTransform: Transform;

  constructor(grid: VoxelGrid, transform: Transform = identityTransform()) {
    validateTransform(transform);
    this.grid = grid;
    this.currentTransform = copyTransform(transform);
  }

  get transform(): Transform {
    return copyTransform(this.currentTransform);
  }

  set transform(transform: Transform) {
    validateTransform(transform);
    this.currentTransform = copyTransform(transform);
  }
}
