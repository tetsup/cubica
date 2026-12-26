import assert from "node:assert/strict";
import { test } from "vitest";
import {
  adjacentCell,
  advancePlacementCell,
  isWorldEditDocument,
} from "./world-edits";

test("targets the adjacent voxel on each axis and face direction", () => {
  assert.deepEqual(adjacentCell([2, 3, 4], [1, 0, 0]), [2, 3, 4]);
  assert.deepEqual(adjacentCell([3, 3, 4], [1, 0, 0]), [3, 3, 4]);
  assert.deepEqual(adjacentCell([3, 3, 4], [-1, 0, 0]), [2, 3, 4]);
  assert.deepEqual(adjacentCell([3, 4, 5], [0, 1, 0]), [3, 4, 5]);
  assert.deepEqual(adjacentCell([3, 4, 5], [0, 0, -1]), [3, 4, 4]);
});

test("validates persisted voxel placements", () => {
  assert.equal(
    isWorldEditDocument({
      version: 1,
      placements: [{ position: [1, 2, 3], materialId: 4 }],
    }),
    true,
  );
  assert.equal(isWorldEditDocument({ version: 2, placements: [] }), false);
  assert.equal(
    isWorldEditDocument({
      version: 1,
      placements: [{ position: [1, 2.5, 3], materialId: 4 }],
    }),
    false,
  );
  assert.equal(
    isWorldEditDocument({
      version: 1,
      placements: [{ position: [1, 2, 3], materialId: 0 }],
    }),
    false,
  );
});

test("advances continuous placement one cell along the selected face normal", () => {
  assert.deepEqual(advancePlacementCell([1, 2, 3], [1, 0, 0]), [2, 2, 3]);
  assert.deepEqual(advancePlacementCell([1, 2, 3], [0, -1, 0]), [1, 1, 3]);
  assert.deepEqual(advancePlacementCell([1, 2, 3], [0, 0, 1]), [1, 2, 4]);
});

test("validates persisted removals while accepting older documents", () => {
  assert.equal(
    isWorldEditDocument({
      version: 1,
      placements: [],
      removals: [
        {
          objectId: "tree",
          partId: "trunk",
          placementIndex: 0,
          voxel: [1, 2, 3],
        },
      ],
    }),
    true,
  );
  assert.equal(
    isWorldEditDocument({
      version: 1,
      placements: [],
      removals: [[1, 2.5, 3]],
    }),
    false,
  );
  assert.equal(isWorldEditDocument({ version: 1, placements: [] }), true);
});
