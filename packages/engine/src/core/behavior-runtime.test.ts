import assert from "node:assert/strict";
import { test } from "vitest";
import { BehaviorRuntime, type BehaviorDocument } from "./behavior-runtime.ts";
import { worldDirectionFromAngle } from "./math/world-coordinate-system.ts";

const program: BehaviorDocument = {
  version: 1,
  kind: "behavior",
  id: "player",
  variables: { direction: 0, speed: 0 },
  functions: [
    {
      on: "tick",
      sequences: [
        {
          set: {
            direction: {
              sum: [
                "camera_direction",
                { input: { name: "move", property: "direction" } },
              ],
            },
          },
        },
        {
          set: {
            speed: {
              multiply: [{ input: { name: "move", property: "velocity" } }, 5],
            },
          },
        },
        { move: { direction: "direction", speed: "speed" } },
        {
          if: {
            condition: { input: { name: "jump", property: "pressed" } },
            sequences: [{ jump: {} }],
          },
        },
        { yield: {} },
      ],
    },
  ],
};
const input = (
  overrides: Partial<Parameters<BehaviorRuntime["step"]>[0]> = {},
) => ({
  camera_direction: 0,
  joystick_direction: 0,
  joystick_velocity: 0,
  jump_pressed: false,
  delta_time: 1 / 60,
  controls: { move: { direction: 0, velocity: 0 }, jump: { pressed: false } },
  sensors: {},
  ...overrides,
});

test("uses mathematical world angles with +X at zero and counterclockwise positive", () => {
  assert.deepEqual(worldDirectionFromAngle(0), { x: 1, y: 0 });
  const north = worldDirectionFromAngle(90);
  assert.ok(Math.abs(north.x) < 1e-12);
  assert.ok(Math.abs(north.y - 1) < 1e-12);
});

test("evaluates the player movement expressions using camera and joystick inputs", () => {
  const runtime = new BehaviorRuntime(program);
  const left = runtime.step(
    input({
      camera_direction: 90,
      controls: {
        move: { direction: 90, velocity: 1 },
        jump: { pressed: false },
      },
    }),
  );
  assert.equal(left.movement.directionAngle, 180);
  assert.equal(left.movement.speed, 5);
  const slow = runtime.step(
    input({
      camera_direction: 450,
      controls: {
        move: { direction: 0, velocity: 0.4 },
        jump: { pressed: false },
      },
    }),
  );
  assert.equal(slow.movement.directionAngle, 450);
  assert.equal(slow.movement.speed, 2);
  assert.ok(Math.abs(worldDirectionFromAngle(450).y - 1) < 1e-12);
});

test("reads named controls and emits jump requests", () => {
  const runtime = new BehaviorRuntime(program);
  assert.equal(runtime.step(input()).jumpRequested, false);
  assert.equal(
    runtime.step(
      input({
        controls: {
          move: { direction: 0, velocity: 0 },
          jump: { pressed: true },
        },
      }),
    ).jumpRequested,
    true,
  );
});

test("keeps variables between ticks and rejects unknown variables", () => {
  const stateful: BehaviorDocument = {
    ...program,
    functions: [
      {
        on: "tick",
        sequences: [
          { set: { speed: 3 } },
          { move: { direction: 12, speed: "speed" } },
          { yield: {} },
        ],
      },
    ],
  };
  assert.equal(new BehaviorRuntime(stateful).step(input()).movement.speed, 3);
  const invalid: BehaviorDocument = {
    ...program,
    functions: [{ on: "tick", sequences: [{ set: { missing: 1 } }] }],
  };
  assert.throws(
    () => new BehaviorRuntime(invalid).step(input()),
    /Unknown behavior variable/,
  );
});

test("changes visibility of named manifest controls", () => {
  const visibility: BehaviorDocument = {
    ...program,
    functions: [
      {
        on: "tick",
        sequences: [{ control: { name: "jump", visible: false } }],
      },
    ],
  };
  assert.deepEqual(
    new BehaviorRuntime(visibility).step(input()).controlVisibility,
    { jump: false },
  );
});

test("runs independent tick functions at their configured intervals", () => {
  const scheduled: BehaviorDocument = {
    ...program,
    functions: [
      {
        on: "tick",
        interval: 0.2,
        sequences: [
          { set: { speed: { sum: ["speed", 1] } } },
          { move: { direction: "direction", speed: "speed" } },
        ],
      },
      {
        on: "tick",
        interval: 0.5,
        sequences: [
          { set: { direction: { sum: ["direction", 10] } } },
          { move: { direction: "direction", speed: "speed" } },
        ],
      },
    ],
  };
  const runtime = new BehaviorRuntime(scheduled);
  assert.equal(runtime.step(input({ delta_time: 0.1 })).movement.speed, 0);
  assert.equal(runtime.step(input({ delta_time: 0.1 })).movement.speed, 1);
  runtime.step(input({ delta_time: 0.1 }));
  assert.equal(runtime.step(input({ delta_time: 0.1 })).movement.speed, 2);
  const halfSecond = runtime.step(input({ delta_time: 0.1 }));
  assert.equal(halfSecond.movement.speed, 2);
  assert.equal(halfSecond.movement.directionAngle, 10);
  assert.equal(runtime.step(input({ delta_time: 0.1 })).movement.speed, 3);
});

test("evaluates world sensors, comparisons, and bounded random expressions", () => {
  const sensorProgram: BehaviorDocument = {
    ...program,
    functions: [
      {
        on: "tick",
        sequences: [
          {
            if: {
              condition: {
                less_than: [{ sensor: "player_distance" }, 6],
              },
              sequences: [
                {
                  set: {
                    direction: { random: [180, 360] },
                    speed: 4,
                  },
                },
              ],
            },
          },
          { move: { direction: "direction", speed: "speed" } },
        ],
      },
    ],
  };
  const output = new BehaviorRuntime(sensorProgram).step(
    input({ sensors: { player_distance: 3 } }),
  );
  assert.ok(output.movement.directionAngle >= 180);
  assert.ok(output.movement.directionAngle <= 360);
  assert.equal(output.movement.speed, 4);
});

test("rejects invalid behavior function intervals", () => {
  const invalid: BehaviorDocument = {
    ...program,
    functions: [{ on: "tick", interval: 0, sequences: [] }],
  };
  assert.throws(() => new BehaviorRuntime(invalid), /tick interval/);
});

test("supports a per-instance phase offset for staggered behavior schedules", () => {
  const scheduled: BehaviorDocument = {
    ...program,
    functions: [
      {
        on: "tick",
        interval: 1,
        sequences: [{ move: { direction: 0, speed: 1 } }],
      },
    ],
  };
  const runtime = new BehaviorRuntime(scheduled, 0.5);
  assert.equal(runtime.step(input({ delta_time: 0.4 })).movement.speed, 0);
  assert.equal(runtime.step(input({ delta_time: 0.1 })).movement.speed, 1);
});

test("emits resolved low-level actions instead of deferred expressions", () => {
  const queued: BehaviorDocument = {
    ...program,
    functions: [
      {
        on: "tick",
        sequences: [
          { set: { direction: 90, speed: 2 } },
          {
            enqueue: {
              move: { direction: "direction", distance: 3, speed: "speed" },
            },
          },
          { enqueue: { jump: {} } },
        ],
      },
    ],
  };
  assert.deepEqual(new BehaviorRuntime(queued).step(input()).actions, [
    { type: "move", direction: 90, distance: 3, speed: 2 },
    { type: "jump" },
  ]);
});

test("does not enqueue more than one action after an action-queue-empty check", () => {
  const queued: BehaviorDocument = {
    ...program,
    functions: [
      {
        on: "tick",
        sequences: [
          {
            if: {
              condition: { sensor: "action_queue_empty" },
              sequences: [{ enqueue: { jump: {} } }],
            },
          },
          {
            if: {
              condition: { sensor: "action_queue_empty" },
              sequences: [{ enqueue: { jump: {} } }],
            },
          },
        ],
      },
    ],
  };
  assert.equal(
    new BehaviorRuntime(queued).step(
      input({ sensors: { action_queue_empty: true } }),
    ).actions.length,
    1,
  );
});
