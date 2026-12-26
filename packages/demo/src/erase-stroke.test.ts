import assert from "node:assert/strict";
import { test } from "vitest";
import { canEraseStrokeTarget } from "./erase-stroke.ts";

test("allows the first hit to establish the stroke target", () => {
  assert.equal(canEraseStrokeTarget(undefined, "world-object:house"), true);
});

test("continues erasing only the object hit at the start of the stroke", () => {
  assert.equal(
    canEraseStrokeTarget("world-object:house", "world-object:house"),
    true,
  );
  assert.equal(
    canEraseStrokeTarget("world-object:house", "world-object:ground"),
    false,
  );
});

test("keeps editor placements separate from world geometry", () => {
  assert.equal(
    canEraseStrokeTarget("editor-placements", "world-object:ground"),
    false,
  );
});
