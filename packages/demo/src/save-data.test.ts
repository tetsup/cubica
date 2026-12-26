import assert from "node:assert/strict";
import { test } from "vitest";
import { createInitialSaveData, isSaveData } from "./save-data";

test("creates a fresh save with initial entities and progress variables", () => {
  const save = createInitialSaveData(
    "meadow-village",
    { position: [1, 2, 3], rotation: 90 },
    [{ id: "rabbit-1", position: [4, 5, 0], rotation: 180 }],
  );
  assert.equal(save.version, 1);
  assert.deepEqual(save.player.position, [1, 2, 3]);
  assert.equal(save.player.health, 100);
  assert.deepEqual(save.mobs["rabbit-1"]?.position, [4, 5, 0]);
  assert.deepEqual(save.variables, {});
  assert.equal(save.playTimeSeconds, 0);
  assert.equal(isSaveData(save, "meadow-village"), true);
  assert.equal(isSaveData(save, "another-game"), false);
});

test("rejects incomplete and unsupported save documents", () => {
  assert.equal(isSaveData(null, "meadow-village"), false);
  assert.equal(
    isSaveData({ version: 2, gameId: "meadow-village" }, "meadow-village"),
    false,
  );
});
