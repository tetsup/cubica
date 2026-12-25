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
    cameraRelativeMovement({ x: 0, y: 1 }, { x: 0, y: 1, z: 0 }),
    { x: 0, y: 1, z: 0 },
  );
});

test("moves forward relative to the camera's horizontal heading", () => {
  assert.deepEqual(
    cameraRelativeMovement({ x: 0, y: 1 }, { x: 1, y: 0, z: 0 }),
    { x: 1, y: 0, z: 0 },
  );
});

test("keeps first-person movement on the XY plane when the camera is pitched", () => {
  const movement = cameraRelativeMovement(
    { x: 0, y: 1 },
    { x: 0.6, y: 0.8, z: 0.6 },
  );
  assert.ok(Math.abs(movement.x - 0.6) < 1e-12);
  assert.ok(Math.abs(movement.y - 0.8) < 1e-12);
  assert.equal(movement.z, 0);
});

test("keeps lateral movement horizontal regardless of camera pitch", () => {
  const movement = cameraRelativeMovement(
    { x: 1, y: 0 },
    { x: 0.6, y: 0.8, z: -0.6 },
  );
  assert.ok(Math.abs(movement.x - 0.8) < 1e-12);
  assert.ok(Math.abs(movement.y + 0.6) < 1e-12);
  assert.equal(movement.z, 0);
});
