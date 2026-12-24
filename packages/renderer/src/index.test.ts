import { describe, expect, it } from "vitest";
import { MeshStandardMaterial } from "three";
import { createThreeMesh } from "./index.ts";
import { VoxelGrid } from "@cubica/engine";

describe("createThreeMesh", () => {
  it("creates indexed Three.js geometry and material groups", () => {
    const grid = new VoxelGrid({ x: 2, y: 1, z: 1 });
    grid.set(0, 0, 0, 2);
    grid.set(1, 0, 0, 3);

    const mesh = createThreeMesh(
      grid.build(),
      (materialId) =>
        new MeshStandardMaterial({ color: materialId * 0x111111 }),
    );

    expect(mesh.geometry.getAttribute("position").count).toBe(40);
    expect(mesh.geometry.index?.count).toBe(60);
    expect(mesh.geometry.groups.length).toBeGreaterThan(1);
    expect(
      mesh.geometry.groups.reduce((sum, group) => sum + group.count, 0),
    ).toBe(60);
    expect(Array.isArray(mesh.material)).toBe(true);
    expect(mesh.material).toHaveLength(2);
    mesh.geometry.dispose();
    if (Array.isArray(mesh.material))
      mesh.material.forEach((material) => material.dispose());
  });

  it("creates an empty drawable mesh for an empty assembly mesh", () => {
    const mesh = createThreeMesh(new VoxelGrid({ x: 1, y: 1, z: 1 }).build());

    expect(mesh.geometry.getAttribute("position").count).toBe(0);
    expect(mesh.geometry.groups).toHaveLength(0);
    mesh.geometry.dispose();
    if (Array.isArray(mesh.material))
      mesh.material.forEach((material) => material.dispose());
    else mesh.material.dispose();
  });
});
