import assert from "node:assert/strict";
import { test } from "vitest";
import {
  CharacterAnimationPlayer,
  type CharacterDefinition,
} from "./character.ts";

const definition: CharacterDefinition = {
  id: "test-character",
  nodes: [
    {
      id: "root",
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
    },
    {
      id: "body",
      parent: "root",
      position: { x: 0, y: 0, z: 2 },
      rotation: { x: 0, y: 0, z: 0 },
    },
  ],
  motions: [
    {
      id: "walk",
      activation: { type: "moving", minSpeed: 0.1 },
      duration: 1,
      loop: true,
      playback: "movement",
      cycleDistance: 1,
      tracks: [
        {
          target: "body",
          property: "position",
          keyframes: [
            { time: 0, value: { x: 0, y: 0, z: 0 } },
            { time: 0.5, value: { x: 0, y: 0, z: 1 } },
            { time: 1, value: { x: 0, y: 0, z: 0 } },
          ],
        },
      ],
    },
  ],
};

test("evaluates movement-driven keyframes relative to the node rest position", () => {
  const player = new CharacterAnimationPlayer(definition);
  const poses = player.update(0.1, 1, 0.25);
  assert.deepEqual(poses.get("body")?.position, { x: 0, y: 0, z: 2.5 });
});

test("resets movement clips when the character stops", () => {
  const player = new CharacterAnimationPlayer(definition);
  player.update(0.1, 1, 0.25);
  const poses = player.update(0.1, 0, 0);
  assert.deepEqual(poses.get("body")?.position, { x: 0, y: 0, z: 2 });
});

test("rejects cyclic skeleton hierarchies and unknown motion targets", () => {
  const cyclic: CharacterDefinition = {
    ...definition,
    nodes: [
      {
        id: "root",
        parent: "body",
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
      },
      {
        id: "body",
        parent: "root",
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
      },
    ],
  };
  assert.throws(() => new CharacterAnimationPlayer(cyclic), /cycles/);
  const invalid: CharacterDefinition = {
    ...definition,
    motions: [
      {
        ...definition.motions[0]!,
        tracks: [{ ...definition.motions[0]!.tracks[0]!, target: "missing" }],
      },
    ],
  };
  assert.throws(() => new CharacterAnimationPlayer(invalid), /unknown node/);
});

test("plays always-active time clips while the character is stationary", () => {
  const always: CharacterDefinition = {
    ...definition,
    motions: [
      {
        id: "idle",
        activation: { type: "always" },
        duration: 1,
        loop: true,
        playback: "time",
        tracks: [
          {
            target: "body",
            property: "position",
            keyframes: [
              { time: 0, value: { x: 0, y: 0, z: 0 } },
              { time: 1, value: { x: 0, y: 0, z: 1 } },
            ],
          },
        ],
      },
    ],
  };
  const player = new CharacterAnimationPlayer(always);
  const poses = player.update(0.5, 0, 0);
  assert.deepEqual(poses.get("body")?.position, { x: 0, y: 0, z: 2.5 });
});
