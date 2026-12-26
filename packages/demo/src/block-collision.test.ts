import assert from "node:assert/strict";
import { test } from "vitest";
import {
  BlockCollisionWorld,
  DEFAULT_CHARACTER_PHYSICS,
  applyGravity,
  jumpVelocity,
  restoreBelowVoid,
  type CollisionBox,
} from "./block-collision.ts";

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

test("slides along a positive-Y wall while moving diagonally toward positive X", () => {
  const world = new BlockCollisionWorld([box(-2, 1, 0, 2, 3, 2)]);
  const result = world.move({ x: 0, y: 0, z: 0 }, { x: 1, y: 1 });

  assert.ok(result.position.x > 0.9);
  assert.ok(result.position.y <= 0.5 + 1e-8);
  assert.equal(result.blocked, true);
});

test("slides along a positive-X wall while moving diagonally toward positive Y", () => {
  const world = new BlockCollisionWorld([box(1, -2, 0, 3, 2, 2)]);
  const result = world.move({ x: 0, y: 0, z: 0 }, { x: 1, y: 1 });

  assert.ok(result.position.y > 0.9);
  assert.ok(result.position.x <= 0.5 + 1e-8);
  assert.equal(result.blocked, true);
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

test("lands on a floor while falling", () => {
  const world = new BlockCollisionWorld([box(-2, -2, 0, 2, 2, 0)]);
  const result = world.moveVertical({ x: 0, y: 0, z: 1 }, -2);
  assert.equal(result.grounded, true);
  assert.equal(result.hitCeiling, false);
  assert.equal(result.position.z, 0);
});

test("does not pass through a floor when falling by more than one block", () => {
  const world = new BlockCollisionWorld([box(-2, -2, 0, 2, 2, 0)]);
  const result = world.moveVertical({ x: 0, y: 0, z: 3 }, -5);
  assert.equal(result.grounded, true);
  assert.equal(result.position.z, 0);
});

test("stops upward movement at a ceiling", () => {
  const world = new BlockCollisionWorld([box(-2, -2, 2, 2, 2, 3)]);
  const result = world.moveVertical({ x: 0, y: 0, z: 0 }, 1);
  assert.equal(result.hitCeiling, true);
  assert.equal(result.grounded, false);
  assert.equal(result.position.z, 0);
});

test("uses a 0.3-unit head clearance tolerance for two-block gaps", () => {
  const world = new BlockCollisionWorld([
    box(-2, -2, 0, 2, 2, 2),
    box(-2, -2, 4, 2, 2, 5),
  ]);
  const result = world.moveVertical({ x: 0, y: 0, z: 2.3 }, -0.1);
  assert.equal(result.hitCeiling, false);
  assert.equal(result.grounded, false);
  assert.equal(result.position.z, 2.2);
});

test("still detects a ceiling after the head exceeds the clearance tolerance", () => {
  const world = new BlockCollisionWorld([box(-2, -2, 4.1, 2, 2, 5)]);
  const result = world.moveVertical({ x: 0, y: 0, z: 2.05 }, 0.4);
  assert.equal(result.hitCeiling, true);
  assert.ok(result.position.z <= 2.1);
});

test("lands on a one-block-high platform after jumping over its side", () => {
  const world = new BlockCollisionWorld([
    box(-10, -10, -1, 10, 10, 0),
    box(1, -1, 0, 2, 1, 1),
  ]);
  let position = { x: 0, y: 0, z: 0 };
  let velocity = jumpVelocity(DEFAULT_CHARACTER_PHYSICS);
  let grounded = false;
  const delta = 1 / 60;

  for (let frame = 0; frame < 120; frame += 1) {
    if (!grounded) {
      velocity -= 24 * delta;
      const vertical = world.moveVertical(position, velocity * delta);
      position = vertical.position;
      grounded = vertical.grounded;
      if (vertical.hitCeiling) velocity = 0;
      if (grounded) velocity = 0;
    }
    const horizontal = world.move(
      position,
      { x: 5 * delta, y: 0 },
      undefined,
      grounded ? 0.5 : 0,
    );
    position = horizontal.position;
    if (grounded && !world.hasSupport(position)) grounded = false;
    if (grounded && position.z === 1 && position.x > 2) break;
  }

  assert.equal(grounded, true);
  assert.equal(position.z, 1);
  assert.ok(position.x > 2);
});

test("derives jump velocity from the configurable jump height", () => {
  const settings = { jumpHeight: 1.5, gravity: 20, terminalVelocity: 18 };
  assert.equal(jumpVelocity(settings), Math.sqrt(60));
  assert.equal(DEFAULT_CHARACTER_PHYSICS.jumpHeight, 1.1);
});

test("caps falling speed at the configured terminal velocity", () => {
  const settings = {
    jumpHeight: 1.1,
    gravity: 24,
    terminalVelocity: 20,
  };
  assert.equal(applyGravity(-19, settings, 1), -20);
  assert.equal(applyGravity(-5, settings, 0.25), -11);
  assert.equal(DEFAULT_CHARACTER_PHYSICS.terminalVelocity, 20);
});

test("restores a character below the void to its respawn position", () => {
  const respawnPosition = { x: 12.5, y: -4, z: 3 };
  assert.deepEqual(
    restoreBelowVoid({ x: 13, y: -4, z: -0.01 }, respawnPosition),
    respawnPosition,
  );
  assert.deepEqual(restoreBelowVoid({ x: 13, y: -4, z: 0 }, respawnPosition), {
    x: 13,
    y: -4,
    z: 0,
  });
});

test("reports the height of an obstacle in front of a character", () => {
  const body = { width: 1, depth: 1, height: 2 };
  const oneBlock = new BlockCollisionWorld([box(1, -1, 0, 2, 1, 1)]);
  const twoBlocks = new BlockCollisionWorld([box(1, -1, 0, 2, 1, 2)]);
  assert.equal(
    oneBlock.obstacleHeight({ x: 0, y: 0, z: 0 }, { x: 1, y: 0 }, body),
    1,
  );
  assert.equal(
    twoBlocks.obstacleHeight({ x: 0, y: 0, z: 0 }, { x: 1, y: 0 }, body),
    2,
  );
});

test("ignores overhead blocks when measuring a forward obstacle", () => {
  const world = new BlockCollisionWorld([box(1, -1, 3, 2, 1, 4)]);
  assert.equal(
    world.obstacleHeight(
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 0 },
      { width: 1, depth: 1, height: 2 },
    ),
    0,
  );
});

test("adds an editor block to the live collision world", () => {
  const world = new BlockCollisionWorld([]);
  world.addBox(box(1, -1, 0, 2, 1, 1));
  const result = world.move({ x: 0, y: 0, z: 0 }, { x: 1, y: 0 });
  assert.equal(world.blockCount, 1);
  assert.equal(result.blocked, true);
  assert.equal(result.position.x, 0.5);
});

test("rejects invalid collision boxes", () => {
  const world = new BlockCollisionWorld([]);
  assert.throws(() => world.addBox(box(1, 0, 0, 1, 1, 1)), RangeError);
});

test("removes a box and updates the horizontal spatial index", () => {
  const world = new BlockCollisionWorld([box(1, -1, 0, 2, 1, 1)]);
  assert.equal(world.removeBox(box(1, -1, 0, 2, 1, 1)), true);
  assert.equal(world.blockCount, 0);
  const result = world.move({ x: 0, y: 0, z: 0 }, { x: 1, y: 0 });
  assert.equal(result.blocked, false);
  assert.ok(Math.abs(result.position.x - 1) < 1e-8);
  assert.equal(world.removeBox(box(1, -1, 0, 2, 1, 1)), false);
});

test("removes the most recently added matching box", () => {
  const duplicate = box(1, -1, 0, 2, 1, 1);
  const world = new BlockCollisionWorld([duplicate, duplicate]);
  assert.equal(world.removeBox(duplicate), true);
  assert.equal(world.blockCount, 1);
  const result = world.move({ x: 0, y: 0, z: 0 }, { x: 1, y: 0 });
  assert.equal(result.blocked, true);
});
