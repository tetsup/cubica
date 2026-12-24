import assert from "node:assert/strict";
import { test } from "vitest";
import { Part } from "./part.ts";
import { Rig } from "./rig.ts";
import { VoxelAssembly } from "../voxel/voxel-assembly.ts";

function part(id: string): Part {
  return new Part(id, new VoxelAssembly());
}

test("Rig maintains roots and parent-child relationships", () => {
  const rig = new Rig();
  const body = part("body");
  const head = part("head");
  rig.addPart(body);
  rig.addPart(head, body.id);
  assert.deepEqual(rig.roots, [body]);
  assert.deepEqual(rig.getChildren(body.id), [head]);
  assert.equal(rig.getParent(head.id), body);
});

test("Rig rejects missing parents, duplicate IDs, and cycles", () => {
  const rig = new Rig();
  const body = part("body");
  const head = part("head");
  rig.addPart(body);
  rig.addPart(head, body.id);
  assert.throws(() => rig.addPart(part("head")), /already exists/);
  assert.throws(() => rig.addPart(part("orphan"), "missing"), /does not exist/);
  assert.throws(() => rig.setParent(body.id, head.id), /cycles/);
});

test("Rig prevents removing a parent before its children", () => {
  const rig = new Rig();
  rig.addPart(part("body"));
  rig.addPart(part("head"), "body");
  assert.throws(() => rig.removePart("body"), /has children/);
  assert.equal(rig.removePart("head"), true);
  assert.equal(rig.removePart("head"), false);
});
