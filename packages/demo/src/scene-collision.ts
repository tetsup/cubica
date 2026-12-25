import { Matrix4, Quaternion, Vector3 } from "three";
import type { Transform } from "@cubica/engine";
import type { Space } from "@cubica/engine";
import { BlockCollisionWorld, type CollisionBox } from "./block-collision.ts";

function matrixFor(transform: Transform): Matrix4 {
  return new Matrix4().compose(
    new Vector3(
      transform.position.x,
      transform.position.y,
      transform.position.z,
    ),
    new Quaternion(
      transform.rotation.x,
      transform.rotation.y,
      transform.rotation.z,
      transform.rotation.w,
    ),
    new Vector3(transform.scale.x, transform.scale.y, transform.scale.z),
  );
}

function addGridBlocks(
  boxes: CollisionBox[],
  matrix: Matrix4,
  grid: {
    readonly size: {
      readonly x: number;
      readonly y: number;
      readonly z: number;
    };
    get(x: number, y: number, z: number): number;
  },
): void {
  const corners = Array.from({ length: 8 }, () => new Vector3());
  for (let z = 0; z < grid.size.z; z += 1) {
    for (let y = 0; y < grid.size.y; y += 1) {
      for (let x = 0; x < grid.size.x; x += 1) {
        if (grid.get(x, y, z) === 0) continue;
        let minX = Infinity;
        let minY = Infinity;
        let minZ = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        let maxZ = -Infinity;
        let cornerIndex = 0;
        for (const dz of [0, 1]) {
          for (const dy of [0, 1]) {
            for (const dx of [0, 1]) {
              const corner = corners[cornerIndex++]!.set(
                x + dx,
                y + dy,
                z + dz,
              ).applyMatrix4(matrix);
              minX = Math.min(minX, corner.x);
              minY = Math.min(minY, corner.y);
              minZ = Math.min(minZ, corner.z);
              maxX = Math.max(maxX, corner.x);
              maxY = Math.max(maxY, corner.y);
              maxZ = Math.max(maxZ, corner.z);
            }
          }
        }
        boxes.push({ minX, minY, minZ, maxX, maxY, maxZ });
        cornerIndex = 0;
      }
    }
  }
}

/** Builds block-level collision boxes from every loaded voxel object. */
export function buildSceneCollisionWorld(space: Space): BlockCollisionWorld {
  const boxes: CollisionBox[] = [];
  for (const object of space.objectsView) {
    const objectMatrix = matrixFor(object.transform);
    for (const part of object.definition.rig.roots) {
      const partMatrix = objectMatrix
        .clone()
        .multiply(matrixFor(part.transform));
      for (const placement of part.assembly.placementsView) {
        const placementMatrix = partMatrix
          .clone()
          .multiply(matrixFor(placement.transform));
        addGridBlocks(boxes, placementMatrix, placement.grid);
      }
    }
  }
  return new BlockCollisionWorld(boxes);
}
