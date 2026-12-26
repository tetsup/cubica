import { Matrix4, Quaternion, Vector3 } from "three";
import type { Transform } from "@cubica/engine";
import type { Space } from "@cubica/engine";
import type { WorldEditRemoval } from "./world-edits.ts";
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

/** Removes the voxel intersected by a world-space ray hit. */
export function removeSceneVoxel(
  space: Space,
  objectId: string,
  worldPoint: Vector3,
  worldNormal: Vector3,
): WorldEditRemoval | undefined {
  const object = space.getObject(objectId);
  if (!object) return undefined;
  const interiorPoint = worldPoint.clone().addScaledVector(worldNormal, -1e-4);
  const objectMatrix = matrixFor(object.transform);
  for (const part of object.definition.rig.roots) {
    const partMatrix = objectMatrix.clone().multiply(matrixFor(part.transform));
    const placements = part.assembly.placementsView;
    for (
      let placementIndex = 0;
      placementIndex < placements.length;
      placementIndex += 1
    ) {
      const placement = placements[placementIndex]!;
      const placementMatrix = partMatrix
        .clone()
        .multiply(matrixFor(placement.transform));
      const localPoint = interiorPoint
        .clone()
        .applyMatrix4(placementMatrix.clone().invert());
      const voxel: [number, number, number] = [
        Math.floor(localPoint.x),
        Math.floor(localPoint.y),
        Math.floor(localPoint.z),
      ];
      const grid = placement.grid;
      if (
        voxel[0] < 0 ||
        voxel[1] < 0 ||
        voxel[2] < 0 ||
        voxel[0] >= grid.size.x ||
        voxel[1] >= grid.size.y ||
        voxel[2] >= grid.size.z ||
        grid.get(...voxel) === 0
      ) {
        continue;
      }
      grid.set(...voxel, 0);
      return {
        objectId,
        partId: part.id,
        placementIndex,
        voxel,
      };
    }
  }
  return undefined;
}

/** Reapplies a persisted voxel removal to the loaded source grid. */
export function applySceneVoxelRemoval(
  space: Space,
  removal: WorldEditRemoval,
): boolean {
  const object = space.getObject(removal.objectId);
  const part = object?.definition.rig.roots.find(
    (candidate) => candidate.id === removal.partId,
  );
  const placement = part?.assembly.placementsView[removal.placementIndex];
  if (!placement) return false;
  const [x, y, z] = removal.voxel;
  if (
    x < 0 ||
    y < 0 ||
    z < 0 ||
    x >= placement.grid.size.x ||
    y >= placement.grid.size.y ||
    z >= placement.grid.size.z ||
    placement.grid.get(x, y, z) === 0
  ) {
    return false;
  }
  placement.grid.set(x, y, z, 0);
  return true;
}
