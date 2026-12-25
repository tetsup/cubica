import assert from "node:assert/strict";
import { test } from "vitest";
import { ObjectDefinition } from "../object/object-definition.ts";
import { ObjectInstance } from "../object/object-instance.ts";
import { Rig } from "../object/rig.ts";
import { Space } from "./space.ts";
import { Chunk } from "./chunk.ts";
import { Section } from "./section.ts";
import { Part } from "../object/part.ts";
import { VoxelAssembly } from "../voxel/voxel-assembly.ts";
import { VoxelGrid } from "../voxel/voxel-grid.ts";
import { VoxelGridPlacement } from "../voxel/voxel-grid-placement.ts";

test("Space stores and removes object instances by unique ID", () => {
  const definition = new ObjectDefinition("tree", new Rig());
  const tree = new ObjectInstance("tree-1", definition);
  const space = new Space();
  space.addObject(tree);
  assert.equal(space.getObject("tree-1"), tree);
  assert.throws(() => space.addObject(tree), /already exists/);
  assert.equal(space.removeObject("tree-1"), true);
  assert.equal(space.size, 0);
  assert.equal(space.removeObject("tree-1"), false);
});

test("Space assigns objects to horizontal chunks and anchor sections", () => {
  const definition = new ObjectDefinition("structure", new Rig());
  const space = new Space({ x: 32, y: 32, sectionHeight: 16 });
  const object = new ObjectInstance("bridge", definition, {
    position: { x: -1, y: 33, z: 15 },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
    scale: { x: 1, y: 1, z: 1 },
  });
  space.addObject(object);
  const chunk = space.getChunk(-1, 1);
  assert.ok(chunk);
  assert.equal(chunk.getSection(0)?.objectsView[0], object);
  assert.equal(space.removeObject(object.id), true);
  assert.equal(space.getChunk(-1, 1), undefined);
});

test("Chunk rejects objects whose anchor belongs to another chunk", () => {
  const definition = new ObjectDefinition("structure", new Rig());
  const chunk = new Chunk(0, 0);
  const object = new ObjectInstance("outside", definition, {
    position: { x: 32, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
    scale: { x: 1, y: 1, z: 1 },
  });
  assert.throws(() => chunk.addObject(object), /does not belong to chunk/);
});

test("Section builds meshes per anchored object with composed root transforms", () => {
  const assembly = new VoxelAssembly();
  const grid = new VoxelGrid({ x: 1, y: 1, z: 1 });
  grid.set(0, 0, 0, 2);
  assembly.add(new VoxelGridPlacement(grid));
  const rig = new Rig();
  rig.addPart(new Part("root", assembly));
  const object = new ObjectInstance(
    "voxel",
    new ObjectDefinition("voxel", rig),
    {
      position: { x: 4, y: 5, z: 6 },
      rotation: { x: 0, y: 0, z: 0, w: 1 },
      scale: { x: 1, y: 1, z: 1 },
    },
  );
  const section = new Section(0, 0, 0, 16);
  section.addObject(object);
  const renderItems = section.build();
  assert.equal(renderItems.length, 1);
  assert.equal(renderItems[0]?.objectId, "voxel");
  assert.equal(renderItems[0]?.mesh.indices.length, 36);
  assert.deepEqual(renderItems[0]?.transform.position, { x: 4, y: 5, z: 6 });
});
