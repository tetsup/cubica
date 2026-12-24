import assert from "node:assert/strict";
import { test } from "vitest";
import { ObjectDefinition } from "../object/object-definition.ts";
import { ObjectInstance } from "../object/object-instance.ts";
import { Rig } from "../object/rig.ts";
import { Space } from "./space.ts";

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
