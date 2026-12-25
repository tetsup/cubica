import { ObjectInstance } from "../object/object-instance.ts";
import type { Transform } from "../math/transform.ts";
import type { VoxelMesh } from "../voxel/voxel-mesh.ts";

/** A renderable mesh and its object-local world transform. */
export interface SectionMesh {
  readonly objectId: string;
  readonly mesh: VoxelMesh;
  readonly transform: Transform;
}

export class Section {
  readonly chunkX: number;
  readonly chunkY: number;
  readonly z: number;
  readonly height: number;
  private readonly objects = new Map<string, ObjectInstance>();

  constructor(chunkX: number, chunkY: number, z: number, height: number) {
    if (
      ![chunkX, chunkY, z].every(Number.isSafeInteger) ||
      !Number.isSafeInteger(height) ||
      height <= 0
    ) {
      throw new RangeError(
        "Section coordinates must be safe integers and height must be positive",
      );
    }
    this.chunkX = chunkX;
    this.chunkY = chunkY;
    this.z = z;
    this.height = height;
  }

  addObject(object: ObjectInstance): void {
    if (this.objects.has(object.id))
      throw new Error(
        `Object instance already exists in section: ${object.id}`,
      );
    this.objects.set(object.id, object);
  }

  removeObject(objectId: string): boolean {
    return this.objects.delete(objectId);
  }

  /** Builds one render item per root part; objects remain whole in their anchor section. */
  build(): SectionMesh[] {
    const result: SectionMesh[] = [];
    for (const object of this.objects.values()) {
      for (const part of object.definition.rig.roots) {
        result.push({
          objectId: object.id,
          mesh: part.assembly.build(),
          transform: compose(object.transform, part.transform),
        });
      }
    }
    return result;
  }

  get objectsView(): readonly ObjectInstance[] {
    return [...this.objects.values()];
  }
  get size(): number {
    return this.objects.size;
  }
}

function compose(parent: Transform, child: Transform): Transform {
  const { x, y, z, w } = parent.rotation;
  const vector = {
    x: child.position.x * parent.scale.x,
    y: child.position.y * parent.scale.y,
    z: child.position.z * parent.scale.z,
  };
  const ix = w * vector.x + y * vector.z - z * vector.y;
  const iy = w * vector.y + z * vector.x - x * vector.z;
  const iz = w * vector.z + x * vector.y - y * vector.x;
  const iw = -x * vector.x - y * vector.y - z * vector.z;
  return {
    position: {
      x: parent.position.x + ix * w + iw * -x + iy * -z - iz * -y,
      y: parent.position.y + iy * w + iw * -y + iz * -x - ix * -z,
      z: parent.position.z + iz * w + iw * -z + ix * -y - iy * -x,
    },
    rotation: {
      x:
        w * child.rotation.x +
        x * child.rotation.w +
        y * child.rotation.z -
        z * child.rotation.y,
      y:
        w * child.rotation.y -
        x * child.rotation.z +
        y * child.rotation.w +
        z * child.rotation.x,
      z:
        w * child.rotation.z +
        x * child.rotation.y -
        y * child.rotation.x +
        z * child.rotation.w,
      w:
        w * child.rotation.w -
        x * child.rotation.x -
        y * child.rotation.y -
        z * child.rotation.z,
    },
    scale: {
      x: parent.scale.x * child.scale.x,
      y: parent.scale.y * child.scale.y,
      z: parent.scale.z * child.scale.z,
    },
  };
}
