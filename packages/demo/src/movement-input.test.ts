import assert from "node:assert/strict";
import { test } from "vitest";
import {
  CHARACTER_MOVE_SPEED,
  cameraRelativeMovement,
  combineMovementInput,
} from "./movement-input.ts";

test("preserves analog joystick magnitude", () => {
  assert.deepEqual(combineMovementInput({ x: 0, y: 0 }, { x: 0.25, y: 0.5 }), {
    x: 0.25,
    y: 0.5,
  });
});

test("limits combined keyboard and joystick input to unit length", () => {
  const movement = combineMovementInput({ x: 1, y: 0 }, { x: 0, y: 1 });
  assert.ok(Math.abs(Math.hypot(movement.x, movement.y) - 1) < 1e-10);
});

test("allows keyboard and joystick input to cancel each other", () => {
  assert.deepEqual(combineMovementInput({ x: 1, y: 0 }, { x: -1, y: 0 }), {
    x: 0,
    y: 0,
  });
});

test("uses a five-block-per-second full-input movement speed", () => {
  assert.equal(CHARACTER_MOVE_SPEED, 5);
});

test("keeps overview movement aligned to world north", () => {
  assert.deepEqual(
    cameraRelativeMovement({ x: 0, y: 1 }, { x: 0, y: 1, z: 0 }, false),
    { x: 0, y: 1, z: 0 },
  );
});

test("moves forward relative to the camera's horizontal heading", () => {
  assert.deepEqual(
    cameraRelativeMovement({ x: 0, y: 1 }, { x: 1, y: 0, z: 0 }, false),
    { x: 1, y: 0, z: 0 },
  );
});

test("includes camera pitch in first-person forward movement", () => {
  const diagonal = Math.SQRT1_2;
  const movement = cameraRelativeMovement(
    { x: 0, y: 1 },
    { x: diagonal, y: 0, z: diagonal },
    true,
  );
  assert.ok(Math.abs(movement.x - diagonal) < 1e-12);
  assert.equal(movement.y, 0);
  assert.ok(Math.abs(movement.z - diagonal) < 1e-12);
});
