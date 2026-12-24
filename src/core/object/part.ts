import {
  copyTransform,
  identityTransform,
  type Transform,
  validateTransform,
} from "../math/transform.ts";
import { VoxelAssembly } from "../voxel/voxel-assembly.ts";

export class Part {
  readonly id: string;
  readonly assembly: VoxelAssembly;
  private currentTransform: Transform;

  constructor(
    id: string,
    assembly: VoxelAssembly,
    transform: Transform = identityTransform(),
  ) {
    if (!id.trim()) throw new TypeError("Part ID must not be empty");
    validateTransform(transform);
    this.id = id;
    this.assembly = assembly;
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
