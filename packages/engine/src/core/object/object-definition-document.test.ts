import assert from "node:assert/strict";
import { test } from "vitest";
import type { ObjectDefinitionDocument } from "./object-definition-document.ts";
import type { PartDefinitionDocument } from "./part-definition.ts";
import type { ObjectInstanceDocument } from "./object-instance-document.ts";

const grid = {
  size: [1, 1, 2],
  materials: [
    {
      id: 1,
      name: "frosted-glass",
      render: {
        mode: "transparent",
        color: "#80dfff",
        opacity: 0.35,
        emission: { color: "#40cfff", intensity: 0.5 },
      },
    },
  ],
  boxes: [{ from: [0, 0, 0], to: [1, 1, 2], material: 1 }],
} as const;

const assemblyGrid = structuredClone(grid);

const standalonePart = {
  version: 1,
  kind: "object-part",
  id: "frosted-panel",
  name: "すりガラス板",
  origin: [0, 0, 0],
  grid,
} satisfies PartDefinitionDocument;

const door = {
  version: 1,
  kind: "object-definition",
  id: "glass-door",
  name: "ガラス扉",
  collision: { enabled: true, shape: "box", size: [1, 0.25, 2] },
  assembly: {
    parts: {
      frame: {
        origin: [0, 0, 0],
        grid: {
          size: [1, 1, 2],
          materials: [
            {
              id: 2,
              name: "wood",
              render: { mode: "opaque", color: "#805030" },
            },
          ],
          boxes: [{ from: [0, 0, 0], to: [1, 1, 2], material: 2 }],
        },
      },
      panel: { origin: [0, 0, 0], grid: assemblyGrid },
    },
    joints: {
      hinge: {
        type: "revolute",
        parent: "frame",
        child: "panel",
        anchor: [0, 0, 0],
        axis: [0, 0, 1],
        limits: [0, 90],
      },
    },
  },
  states: { opened: { type: "boolean", initial: false } },
  methods: { check: {} },
  scripts: {
    methods: {
      check: [
        { setState: { name: "opened", value: { not: { state: "opened" } } } },
        {
          if: {
            condition: { state: "opened" },
            then: [{ setJoint: { joint: "hinge", value: 90 } }],
            else: [{ setJoint: { joint: "hinge", value: 0 } }],
          },
        },
      ],
    },
  },
} satisfies ObjectDefinitionDocument;

const gridPlacedDoor = {
  id: "door-01",
  object: "glass-door",
  placement: { mode: "grid", position: [4, 2, 1], rotation: 90 },
} satisfies ObjectInstanceDocument;

const freePlacedDoor = {
  id: "door-02",
  object: "glass-door",
  placement: {
    mode: "free",
    transform: { position: [4.5, 2.25, 1], rotation: [0, 0, 0, 1] },
  },
} satisfies ObjectInstanceDocument;

test("models standalone Parts and Assembly-owned copies independently", () => {
  assert.equal(standalonePart.grid.materials[0]?.render.mode, "transparent");
  assert.ok(door.assembly.parts.panel);
  assert.ok(door.assembly.joints.hinge);
  assert.notEqual(door.assembly.parts.panel.grid, standalonePart.grid);
  assert.deepEqual(door.assembly.parts.panel.grid, standalonePart.grid);
});

test("supports both grid-bound and free ObjectInstance placement", () => {
  assert.equal(gridPlacedDoor.placement.mode, "grid");
  assert.equal(freePlacedDoor.placement.mode, "free");
});
