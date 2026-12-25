import assert from "node:assert/strict";
import { test } from "vitest";
import { BlockCollisionWorld, type CollisionBox } from "./block-collision.ts";

function box(
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
): CollisionBox {
  return { minX, minY, minZ, maxX, maxY, maxZ };
}

test("stops before entering a single solid block", () => {
  const world = new BlockCollisionWorld([box(1, -1, 0, 2, 1, 1)]);
  const result = world.move({ x: 0, y: 0, z: 0 }, { x: 1, y: 0 });
  assert.equal(result.blocked, true);
  assert.equal(result.position.x, 0.5);
});

test("stops against blocks from all four horizontal directions", () => {
  const cases = [
    {
      obstacle: box(1, -1, 0, 2, 1, 2),
      displacement: { x: 1, y: 0 },
      axis: "x",
      sign: 1,
    },
    {
      obstacle: box(-2, -1, 0, -1, 1, 2),
      displacement: { x: -1, y: 0 },
      axis: "x",
      sign: -1,
    },
    {
      obstacle: box(-1, 1, 0, 1, 2, 2),
      displacement: { x: 0, y: 1 },
      axis: "y",
      sign: 1,
    },
    {
      obstacle: box(-1, -2, 0, 1, -1, 2),
      displacement: { x: 0, y: -1 },
      axis: "y",
      sign: -1,
    },
  ] as const;

  for (const item of cases) {
    const result = new BlockCollisionWorld([item.obstacle]).move(
      { x: 0, y: 0, z: 0 },
      item.displacement,
    );
    assert.equal(result.blocked, true);
    assert.equal(result.position[item.axis], item.sign * 0.5);
  }
});

test("uses the full footprint and height of a larger solid block", () => {
  const world = new BlockCollisionWorld([box(1, -0.5, 0, 3, 0.5, 2)]);
  const result = world.move({ x: 0, y: 0, z: 0 }, { x: 2, y: 0 });
  assert.equal(result.blocked, true);
  assert.equal(result.position.x, 0.5);
});

test("blocks an obstacle that intersects the character above its feet", () => {
  const world = new BlockCollisionWorld([box(1, -1, 1, 2, 1, 3)]);
  const result = world.move({ x: 0, y: 0, z: 0 }, { x: 1, y: 0 });
  assert.equal(result.blocked, true);
  assert.equal(result.position.x, 0.5);
});

test("steps onto a half-unit obstacle", () => {
  const world = new BlockCollisionWorld([box(1, -1, 0, 2, 1, 0.5)]);
  const result = world.move({ x: 0, y: 0, z: 0 }, { x: 2, y: 0 });
  assert.equal(result.blocked, false);
  assert.ok(Math.abs(result.position.x - 2) < 1e-10);
  assert.equal(result.position.z, 0.5);
});

test("cannot climb a vertical wall made from stacked half-unit blocks", () => {
  const world = new BlockCollisionWorld([
    box(1, -1, 0, 2, 1, 0.5),
    box(1, -1, 0.5, 2, 1, 1),
  ]);
  const result = world.move({ x: 0, y: 0, z: 0 }, { x: 2, y: 0 });
  assert.equal(result.blocked, true);
  assert.equal(result.position.x, 0.5);
  assert.equal(result.position.z, 0);
});

test("does not step onto a full one-unit block", () => {
  const world = new BlockCollisionWorld([box(1, -1, 0, 2, 1, 1)]);
  const result = world.move({ x: 0, y: 0, z: 0 }, { x: 2, y: 0 });
  assert.equal(result.blocked, true);
  assert.equal(result.position.x, 0.5);
  assert.equal(result.position.z, 0);
});

test("does not step up when the raised character would hit a ceiling", () => {
  const world = new BlockCollisionWorld([
    box(1, -1, 0, 2, 1, 0.5),
    box(1, -1, 2, 2, 1, 2.5),
  ]);
  const result = world.move({ x: 0, y: 0, z: 0 }, { x: 2, y: 0 });
  assert.equal(result.blocked, true);
  assert.equal(result.position.x, 0.5);
  assert.equal(result.position.z, 0);
});

test("steps down to a lower floor when leaving a half-unit step", () => {
  const world = new BlockCollisionWorld([
    box(-10, -10, -1, 10, 10, 0),
    box(1, 0, 0, 2, 1, 0.5),
  ]);
  const result = world.move({ x: 1.5, y: 0.5, z: 0.5 }, { x: 0, y: -1.5 });
  assert.equal(result.blocked, false);
  assert.equal(result.position.z, 0);
});

test("does not collide with a block when only touching its face", () => {
  const world = new BlockCollisionWorld([box(1, -1, 0, 2, 1, 2)]);
  const result = world.move({ x: 0, y: 0, z: 0 }, { x: 0.5, y: 0 });
  assert.equal(result.blocked, false);
  assert.equal(result.position.x, 0.5);
});
