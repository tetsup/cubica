import assert from "node:assert/strict";
import { test } from "vitest";
import { BehaviorRuntime, PLAYER_CONTROL_SCRIPT } from "./behavior-runtime.ts";
import { worldDirectionFromAngle } from "./math/world-coordinate-system.ts";

const runtime = () => new BehaviorRuntime(PLAYER_CONTROL_SCRIPT, 5);

test("uses mathematical world angles with +X at zero and counterclockwise positive", () => {
  assert.deepEqual(worldDirectionFromAngle(0), { x: 1, y: 0 });
  const north = worldDirectionFromAngle(90);
  assert.ok(Math.abs(north.x) < 1e-12);
  assert.ok(Math.abs(north.y - 1) < 1e-12);
});

test("moves forward along the camera heading", () => {
  const output = runtime().step({
    movement: { x: 0, y: 1 },
    cameraAngle: 90,
    jumpPressed: false,
  });
  assert.equal(output.movement.directionAngle, 90);
  assert.equal(output.movement.speed, 5);
  assert.equal(output.jumpRequested, false);
});

test("adds counterclockwise joystick-relative angles to the camera heading", () => {
  const left = runtime().step({
    movement: { x: -1, y: 0 },
    cameraAngle: 90,
    jumpPressed: false,
  });
  assert.equal(left.movement.directionAngle, 180);

  const right = runtime().step({
    movement: { x: 1, y: 0 },
    cameraAngle: 90,
    jumpPressed: false,
  });
  assert.equal(right.movement.directionAngle, 0);
});

test("scales speed by analog input strength and caps diagonal input", () => {
  const instance = runtime();
  assert.equal(
    instance.step({
      movement: { x: 0, y: 0.4 },
      cameraAngle: 0,
      jumpPressed: false,
    }).movement.speed,
    2,
  );
  assert.equal(
    instance.step({
      movement: { x: 1, y: 1 },
      cameraAngle: 0,
      jumpPressed: false,
    }).movement.speed,
    5,
  );
});

test("stops movement when no direction is held and forwards jump requests", () => {
  const instance = runtime();
  instance.step({
    movement: { x: 0, y: 1 },
    cameraAngle: 0,
    jumpPressed: false,
  });
  const stopped = instance.step({
    movement: { x: 0, y: 0 },
    cameraAngle: 0,
    jumpPressed: true,
  });
  assert.equal(stopped.movement.speed, 0);
  assert.equal(stopped.jumpRequested, true);
});

test("keeps world angles unnormalized while trigonometry remains periodic", () => {
  const output = runtime().step({
    movement: { x: 0, y: 1 },
    cameraAngle: 450,
    jumpPressed: false,
  });
  assert.equal(output.movement.directionAngle, 450);
  const wrapped = worldDirectionFromAngle(450);
  const north = worldDirectionFromAngle(90);
  assert.ok(Math.abs(wrapped.x - north.x) < 1e-12);
  assert.ok(Math.abs(wrapped.y - north.y) < 1e-12);
});
