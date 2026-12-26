import assert from "node:assert/strict";
import { test } from "vitest";
import {
  WORLD_ANGLE_ZERO_DIRECTION,
  WORLD_UP,
  worldDirectionFromAngle,
} from "./world-coordinate-system.ts";

test("world coordinates use positive Z as the up direction", () => {
  assert.deepEqual(WORLD_UP, { x: 0, y: 0, z: 1 });
  assert.equal(Object.isFrozen(WORLD_UP), true);
});

test("world angles start at +X and increase counterclockwise in degrees", () => {
  assert.deepEqual(WORLD_ANGLE_ZERO_DIRECTION, { x: 1, y: 0 });
  const north = worldDirectionFromAngle(90);
  const west = worldDirectionFromAngle(180);
  const south = worldDirectionFromAngle(270);
  assert.ok(Math.abs(north.x) < 1e-12);
  assert.ok(Math.abs(north.y - 1) < 1e-12);
  assert.ok(Math.abs(west.x + 1) < 1e-12);
  assert.ok(Math.abs(west.y) < 1e-12);
  assert.ok(Math.abs(south.x) < 1e-12);
  assert.ok(Math.abs(south.y + 1) < 1e-12);
});
