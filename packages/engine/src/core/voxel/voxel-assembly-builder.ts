import { createVoxelMesh, type VoxelMesh } from "./voxel-mesh.ts";
import { VoxelAssembly } from "./voxel-assembly.ts";
import type { Transform } from "../math/transform.ts";
import type { MaterialId } from "./voxel-grid.ts";
import type { VoxelMaterialDefinition } from "./voxel-material.ts";

function rotateVector(
  x: number,
  y: number,
  z: number,
  rotation: Transform["rotation"],
): [number, number, number] {
  const length = Math.hypot(rotation.x, rotation.y, rotation.z, rotation.w);
  const qx = rotation.x / length;
  const qy = rotation.y / length;
  const qz = rotation.z / length;
  const qw = rotation.w / length;
  const tx = 2 * (qy * z - qz * y);
  const ty = 2 * (qz * x - qx * z);
  const tz = 2 * (qx * y - qy * x);
  return [
    x + qw * tx + qy * tz - qz * ty,
    y + qw * ty + qz * tx - qx * tz,
    z + qw * tz + qx * ty - qy * tx,
  ];
}

export function buildVoxelAssembly(assembly: VoxelAssembly): VoxelMesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const materialIds: number[] = [];
  const indices: number[] = [];
  const materials = new Map<MaterialId, VoxelMaterialDefinition>();
  let nextMaterialId = 1;

  const placementMeshes = assembly.placementsView.map((placement) => ({
    placement,
    mesh: placement.grid.build(),
  }));
  for (const { mesh } of placementMeshes) {
    for (const materialId of mesh.materialIds) {
      if (!mesh.materials.has(materialId)) {
        nextMaterialId = Math.max(nextMaterialId, materialId + 1);
      }
    }
  }

  for (const { placement, mesh } of placementMeshes) {
    const transform = placement.transform;
    const vertexOffset = positions.length / 3;
    for (let index = 0; index < mesh.positions.length; index += 3) {
      const x = mesh.positions[index]! * transform.scale.x;
      const y = mesh.positions[index + 1]! * transform.scale.y;
      const z = mesh.positions[index + 2]! * transform.scale.z;
      const rotated = rotateVector(x, y, z, transform.rotation);
      positions.push(
        rotated[0] + transform.position.x,
        rotated[1] + transform.position.y,
        rotated[2] + transform.position.z,
      );
      const nx = mesh.normals[index]! / transform.scale.x;
      const ny = mesh.normals[index + 1]! / transform.scale.y;
      const nz = mesh.normals[index + 2]! / transform.scale.z;
      const normal = rotateVector(nx, ny, nz, transform.rotation);
      const length = Math.hypot(...normal);
      normals.push(normal[0] / length, normal[1] / length, normal[2] / length);
    }
    const materialRemap = new Map<number, number>();
    for (const [materialId, definition] of mesh.materials) {
      if (nextMaterialId > 0xffff) {
        throw new RangeError("Assembly contains too many grid-local materials");
      }
      materialRemap.set(materialId, nextMaterialId);
      materials.set(nextMaterialId, { ...definition, id: nextMaterialId });
      nextMaterialId += 1;
    }
    for (const materialId of mesh.materialIds) {
      materialIds.push(materialRemap.get(materialId) ?? materialId);
    }
    const mirrored =
      transform.scale.x * transform.scale.y * transform.scale.z < 0;
    for (let index = 0; index < mesh.indices.length; index += 3) {
      const a = mesh.indices[index]! + vertexOffset;
      const b = mesh.indices[index + 1]! + vertexOffset;
      const c = mesh.indices[index + 2]! + vertexOffset;
      indices.push(a, mirrored ? c : b, mirrored ? b : c);
    }
  }

  return createVoxelMesh(positions, normals, materialIds, indices, materials);
}
