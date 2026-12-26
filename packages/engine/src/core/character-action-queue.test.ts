import assert from "node:assert/strict";
import { test } from "vitest";
import { CharacterActionQueue } from "./character-action-queue.ts";

test("preserves FIFO order for resolved movement and jump actions", () => {
  const queue = new CharacterActionQueue();
  queue.enqueue({ type: "move", direction: 90, distance: 2, speed: 3 });
  queue.enqueue({ type: "jump" });
  assert.deepEqual(queue.peek(), {
    type: "move",
    direction: 90,
    distance: 2,
    speed: 3,
  });
  queue.consumeMove(2, false);
  assert.deepEqual(queue.shift(), { type: "jump" });
  assert.equal(queue.length, 0);
});

test("retains remaining move distance and discards blocked commands", () => {
  const queue = new CharacterActionQueue();
  queue.enqueue({ type: "move", direction: 0, distance: 3, speed: 2 });
  queue.consumeMove(1, false);
  const remaining = queue.peek();
  assert.equal(remaining?.type, "move");
  if (remaining?.type === "move") assert.equal(remaining.distance, 2);
  queue.consumeMove(0.25, true);
  assert.equal(queue.length, 0);
});

test("rejects invalid low-level movement commands", () => {
  const queue = new CharacterActionQueue();
  assert.throws(
    () => queue.enqueue({ type: "move", direction: 0, distance: 0, speed: 1 }),
    /positive distance and speed/,
  );
});

test("replaces pending movement without discarding queued jumps", () => {
  const queue = new CharacterActionQueue();
  queue.enqueue({ type: "jump" });
  queue.enqueue({ type: "move", direction: 0, distance: 1, speed: 2 });
  queue.clearMoves();
  assert.deepEqual(queue.peek(), { type: "jump" });
  assert.equal(queue.length, 1);
});
