import { createVoxelMesh, type VoxelMesh } from "./voxel-mesh.ts";
import { VoxelGrid } from "./voxel-grid.ts";
import type { VoxelMaterialDefinition } from "./voxel-material.ts";

type Face = { readonly axis: 0 | 1 | 2; readonly sign: -1 | 1 };

const FACES: readonly Face[] = [
  { axis: 0, sign: 1 },
  { axis: 0, sign: -1 },
  { axis: 1, sign: 1 },
  { axis: 1, sign: -1 },
  { axis: 2, sign: 1 },
  { axis: 2, sign: -1 },
];

export function buildVoxelGrid(grid: VoxelGrid): VoxelMesh {
  const size = grid.size;
  const positions: number[] = [];
  const normals: number[] = [];
  const materialIds: number[] = [];
  const indices: number[] = [];
  const dimensions = [size.x, size.y, size.z];
  const materials = grid.materialsView;
  const read = (x: number, y: number, z: number): number =>
    x < 0 || y < 0 || z < 0 || x >= size.x || y >= size.y || z >= size.z
      ? 0
      : grid.get(x, y, z);

  for (const face of FACES) {
    const axis = face.axis;
    const uAxis = axis === 0 ? 1 : axis === 1 ? 2 : 0;
    const vAxis = axis === 0 ? 2 : axis === 1 ? 0 : 1;
    const uSize = dimensions[uAxis]!;
    const vSize = dimensions[vAxis]!;
    const mask = new Uint16Array(uSize * vSize);

    for (let slice = 0; slice < dimensions[axis]!; slice += 1) {
      mask.fill(0);
      for (let v = 0; v < vSize; v += 1) {
        for (let u = 0; u < uSize; u += 1) {
          const cell = [0, 0, 0];
          cell[axis] = slice;
          cell[uAxis] = u;
          cell[vAxis] = v;
          const x = cell[0]!;
          const y = cell[1]!;
          const z = cell[2]!;
          const material = read(x, y, z);
          const neighbor = [...cell];
          neighbor[axis] = slice + face.sign;
          const neighborMaterial = read(
            neighbor[0]!,
            neighbor[1]!,
            neighbor[2]!,
          );
          if (
            material !== 0 &&
            shouldRenderFace(materials, material, neighborMaterial)
          ) {
            mask[u + uSize * v] = material;
          }
        }
      }

      for (let v = 0; v < vSize; v += 1) {
        for (let u = 0; u < uSize;) {
          const material = mask[u + uSize * v]!;
          if (material === 0) {
            u += 1;
            continue;
          }
          let width = 1;
          while (u + width < uSize && mask[u + width + uSize * v] === material)
            width += 1;
          let height = 1;
          let extend = true;
          while (v + height < vSize && extend) {
            for (let offset = 0; offset < width; offset += 1) {
              if (mask[u + offset + uSize * (v + height)] !== material) {
                extend = false;
                break;
              }
            }
            if (extend) height += 1;
          }

          const base = [0, 0, 0];
          base[axis] = slice + (face.sign > 0 ? 1 : 0);
          base[uAxis] = u;
          base[vAxis] = v;
          const p0 = [...base];
          const p1 = [...base];
          const p2 = [...base];
          const p3 = [...base];
          p1[uAxis] = u + width;
          p2[uAxis] = u + width;
          p2[vAxis] = v + height;
          p3[vAxis] = v + height;
          const vertexStart = positions.length / 3;
          const corners = face.sign > 0 ? [p0, p1, p2, p3] : [p0, p3, p2, p1];
          for (const point of corners) {
            positions.push(point[0]!, point[1]!, point[2]!);
            normals.push(
              axis === 0 ? face.sign : 0,
              axis === 1 ? face.sign : 0,
              axis === 2 ? face.sign : 0,
            );
          }
          materialIds.push(material, material, material, material);
          indices.push(
            vertexStart,
            vertexStart + 1,
            vertexStart + 2,
            vertexStart,
            vertexStart + 2,
            vertexStart + 3,
          );

          for (let dv = 0; dv < height; dv += 1) {
            for (let du = 0; du < width; du += 1)
              mask[u + du + uSize * (v + dv)] = 0;
          }
          u += width;
        }
      }
    }
  }

  return createVoxelMesh(
    positions,
    normals,
    materialIds,
    indices,
    grid.materialsView,
  );
}

function shouldRenderFace(
  materials: ReadonlyMap<number, VoxelMaterialDefinition>,
  materialId: number,
  neighborMaterialId: number,
): boolean {
  if (neighborMaterialId === 0) return true;
  if (materialId === neighborMaterialId) return false;
  const material = materials.get(materialId);
  const neighbor = materials.get(neighborMaterialId);
  const materialIsTransparent = material?.render.mode === "transparent";
  const neighborIsTransparent = neighbor?.render.mode === "transparent";
  return materialIsTransparent || neighborIsTransparent;
}
