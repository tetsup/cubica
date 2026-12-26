import assert from "node:assert/strict";
import { Vector3 } from "three";
import { test } from "vitest";
import {
  ObjectDefinition,
  ObjectInstance,
  Part,
  Rig,
  Space,
  VoxelAssembly,
  VoxelGrid,
  VoxelGridPlacement,
  identityTransform,
} from "@cubica/engine";
import {
  applySceneVoxelRemoval,
  buildSceneCollisionWorld,
  removeSceneVoxel,
} from "./scene-collision.ts";

test("builds collision blocks using object transforms and ignores empty voxels", () => {
  const grid = new VoxelGrid({ x: 2, y: 1, z: 1 });
  grid.set(0, 0, 0, 1);
  const assembly = new VoxelAssembly();
  assembly.add(new VoxelGridPlacement(grid));
  const rig = new Rig();
  rig.addPart(new Part("root", assembly));
  const definition = new ObjectDefinition("test-block", rig);
  const transform = {
    ...identityTransform(),
    position: { x: 2, y: 3, z: 4 },
    rotation: { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 },
    scale: { x: 0.5, y: 0.5, z: 0.5 },
  };
  const space = new Space();
  space.addObject(new ObjectInstance("block", definition, transform));

  const collisionWorld = buildSceneCollisionWorld(space);
  const result = collisionWorld.move({ x: 1, y: 3.25, z: 3 }, { x: 1, y: 0 });
  assert.equal(collisionWorld.blockCount, 1);
  assert.equal(result.blocked, true);
  assert.equal(result.position.x, 1);
});

test("removes and restores a voxel using its object-local identity", () => {
  const grid = new VoxelGrid({ x: 2, y: 1, z: 1 });
  grid.fill(1);
  const assembly = new VoxelAssembly();
  assembly.add(new VoxelGridPlacement(grid));
  const rig = new Rig();
  rig.addPart(new Part("root", assembly));
  const space = new Space();
  space.addObject(
    new ObjectInstance("editable", new ObjectDefinition("test", rig), {
      ...identityTransform(),
      position: { x: 4, y: 2, z: 1 },
      scale: { x: 0.5, y: 0.5, z: 0.5 },
    }),
  );
  const removal = removeSceneVoxel(
    space,
    "editable",
    new Vector3(5, 2.25, 1.25),
    new Vector3(1, 0, 0),
  );
  assert.deepEqual(removal, {
    objectId: "editable",
    partId: "root",
    placementIndex: 0,
    voxel: [1, 0, 0],
  });
  assert.equal(grid.get(1, 0, 0), 0);
  assert.equal(grid.get(0, 0, 0), 1);
  assert.equal(buildSceneCollisionWorld(space).blockCount, 1);
  grid.set(1, 0, 0, 1);
  assert.equal(applySceneVoxelRemoval(space, removal!), true);
  assert.equal(applySceneVoxelRemoval(space, removal!), false);
});
