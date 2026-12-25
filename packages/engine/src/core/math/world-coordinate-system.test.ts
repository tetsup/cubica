import assert from "node:assert/strict";
import { test } from "vitest";
import { WORLD_UP } from "./world-coordinate-system.ts";

test("world coordinates use positive Z as the up direction", () => {
  assert.deepEqual(WORLD_UP, { x: 0, y: 0, z: 1 });
  assert.equal(Object.isFrozen(WORLD_UP), true);
});
