import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "vitest";
import { BehaviorRuntime, SceneLoader } from "@cubica/engine";
import { buildSceneCollisionWorld } from "./scene-collision.ts";

const loader = new SceneLoader(async (url) => {
  const pathname = new URL(url).pathname;
  const match = pathname.match(
    /^\/api\/(games|scenes|chunks|assets|characters|behaviors)\/([^/]+)$/,
  );
  if (!match) return new Response("Not found", { status: 404 });
  const content = await readFile(
    new URL(`./mocks/${match[1]}/${match[2]}.yaml`, import.meta.url),
    "utf8",
  );
  return new Response(content);
});

test("loads the demo game and validates fixed rabbit spawn positions", async () => {
  const game = await loader.loadGame(
    "https://example.test/api/games/meadow-village",
  );
  assert.equal(game.player.character.id, "human");
  assert.deepEqual(
    game.mobs.map((mob) => mob.id),
    ["rabbit-1", "rabbit-2"],
  );
  assert.ok(game.mobs.every((mob) => mob.character.id === "rabbit"));
  assert.ok(game.mobs.every((mob) => mob.behavior.id === "rabbit"));

  const collisionWorld = buildSceneCollisionWorld(game.scene.space);
  const rabbitBody = { width: 0.8, depth: 0.8, height: 1 };
  for (const mob of game.mobs) {
    assert.equal(
      collisionWorld.hasSupport(
        {
          x: mob.spawn.position[0],
          y: mob.spawn.position[1],
          z: mob.spawn.position[2],
        },
        rabbitBody,
      ),
      true,
      `${mob.id} must spawn on solid ground`,
    );
  }
});

test("rabbit behavior flees, jumps one-block obstacles, and turns from taller ones", async () => {
  const game = await loader.loadGame(
    "https://example.test/api/games/meadow-village",
  );
  const behavior = game.mobs[0]!.behavior;
  const createRuntime = () => new BehaviorRuntime(behavior);
  const input = (
    sensors: Record<string, number | boolean>,
    deltaTime = 0.2,
  ) => ({
    camera_direction: 0,
    joystick_direction: 0,
    joystick_velocity: 0,
    jump_pressed: false,
    delta_time: deltaTime,
    controls: {},
    sensors: {
      player_distance: 100,
      player_direction: 0,
      obstacle_height: 0,
      movement_blocked: false,
      action_queue_empty: true,
      ...sensors,
    },
  });

  const fleeing = createRuntime().step(
    input({ player_distance: 3, player_direction: 0 }),
  );
  assert.deepEqual(fleeing.actions[0], {
    type: "move",
    direction: 180,
    distance: 2.5,
    speed: 4,
  });

  const jumping = createRuntime().step(input({ obstacle_height: 1 }));
  assert.deepEqual(jumping.actions[0], { type: "jump" });
  assert.equal(jumping.actions[1]?.type, "move");

  const turning = createRuntime().step(input({ obstacle_height: 2 }));
  assert.equal(turning.actions[0]?.type, "move");
  assert.ok(
    turning.actions[0]?.type === "move" &&
      turning.actions[0].direction >= 0 &&
      turning.actions[0].direction <= 360,
  );
});

test("rabbit escape timer delays wandering after the player leaves", async () => {
  const game = await loader.loadGame(
    "https://example.test/api/games/meadow-village",
  );
  const runtime = new BehaviorRuntime(game.mobs[0]!.behavior);
  const sensors = {
    player_distance: 3,
    player_direction: 0,
    obstacle_height: 0,
    movement_blocked: false,
    action_queue_empty: true,
  };
  runtime.step({
    camera_direction: 0,
    joystick_direction: 0,
    joystick_velocity: 0,
    jump_pressed: false,
    delta_time: 0.2,
    controls: {},
    sensors,
  });
  let output;
  for (let index = 0; index < 7; index += 1) {
    output = runtime.step({
      camera_direction: 0,
      joystick_direction: 0,
      joystick_velocity: 0,
      jump_pressed: false,
      delta_time: 0.2,
      controls: {},
      sensors: { ...sensors, player_distance: 100 },
    });
  }
  assert.deepEqual(output?.actions, []);
});
