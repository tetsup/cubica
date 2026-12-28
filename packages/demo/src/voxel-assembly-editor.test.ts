import assert from "node:assert/strict";
import { test } from "vitest";
import { parseGridDocument } from "./voxel-assembly-editor";

const validDocument = {
  size: { x: 2, y: 2, z: 1 },
  materials: [
    { id: 1, name: "stone", render: { mode: "opaque", color: "#888888" } },
  ],
  voxels: [1, 0, 1, 0],
};

test("parses a saved VoxelGrid document for assembly parts", () => {
  assert.deepEqual(parseGridDocument(validDocument), validDocument);
});

test("rejects missing or invalid VoxelGrid dimensions", () => {
  assert.throws(() => parseGridDocument(null), /document is missing/);
  assert.throws(
    () => parseGridDocument({ ...validDocument, size: { x: 2, y: 0, z: 1 } }),
    /data is invalid/,
  );
});

test("rejects voxel arrays with an incorrect volume or invalid material IDs", () => {
  assert.throws(
    () => parseGridDocument({ ...validDocument, voxels: [1, 0] }),
    /data is invalid/,
  );
  assert.throws(
    () => parseGridDocument({ ...validDocument, voxels: [1, 0, -1, 0] }),
    /data is invalid/,
  );
});
