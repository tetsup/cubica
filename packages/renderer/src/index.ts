import {
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  MeshStandardMaterial,
  Uint32BufferAttribute,
  type Material,
} from "three";
import type { VoxelMaterialDefinition, VoxelMesh } from "@cubica/engine";

export type VoxelMaterialFactory = (
  materialId: number,
  definition?: VoxelMaterialDefinition,
) => Material;

export function createThreeMesh(
  voxelMesh: VoxelMesh,
  materialForId: VoxelMaterialFactory = () => new MeshStandardMaterial(),
): Mesh<BufferGeometry, Material | Material[]> {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new Float32BufferAttribute(voxelMesh.positions, 3),
  );
  geometry.setAttribute(
    "normal",
    new Float32BufferAttribute(voxelMesh.normals, 3),
  );
  geometry.setIndex(new Uint32BufferAttribute(voxelMesh.indices, 1));

  const materialIds = [...new Set(voxelMesh.materialIds)];
  const materialIndexes = new Map(materialIds.map((id, index) => [id, index]));
  const materials = materialIds.map((id) =>
    materialForId(id, voxelMesh.materials.get(id)),
  );
  let groupStart = 0;
  let previousMaterial = voxelMesh.materialIds[0];
  for (let quad = 0; quad < voxelMesh.materialIds.length / 4; quad += 1) {
    const materialId = voxelMesh.materialIds[quad * 4]!;
    if (materialId !== previousMaterial) {
      geometry.addGroup(
        groupStart,
        quad * 6 - groupStart,
        materialIndexes.get(previousMaterial!)!,
      );
      groupStart = quad * 6;
      previousMaterial = materialId;
    }
  }
  if (voxelMesh.materialIds.length > 0) {
    geometry.addGroup(
      groupStart,
      (voxelMesh.materialIds.length / 4) * 6 - groupStart,
      materialIndexes.get(previousMaterial!)!,
    );
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return new Mesh(geometry, materials);
}
