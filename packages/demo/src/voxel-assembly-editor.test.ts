import assert from "node:assert/strict";
import * as THREE from "three";
import { test } from "vitest";
import { VoxelGrid } from "@cubica/engine";
import {
  createPartHighlight,
  jointAxisDirection,
  parseGridDocument,
} from "./voxel-assembly-editor";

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

test("creates a transformed fill and outline for the selected part", () => {
  const grid = new VoxelGrid({ x: 1, y: 2, z: 3 });
  grid.set(0, 0, 0, 1);
  const transform = {
    position: { x: 4, y: -2, z: 7 },
    rotation: {
      x: 0,
      y: 0,
      z: Math.sin(Math.PI / 4),
      w: Math.cos(Math.PI / 4),
    },
    scale: { x: 1, y: 1, z: 1 },
  };
  const highlight = createPartHighlight(grid, transform);

  assert.equal(highlight.children.length, 2);
  assert.deepEqual(highlight.position.toArray(), [4, -2, 7]);
  assert.ok(highlight.children[0] instanceof THREE.Mesh);
  assert.ok(highlight.children[1] instanceof THREE.LineSegments);
  const fill = highlight.children[0] as THREE.Mesh;
  const fillMaterial = Array.isArray(fill.material)
    ? fill.material[0]
    : fill.material;
  assert.ok(fillMaterial instanceof THREE.MeshBasicMaterial);
  assert.equal(fillMaterial.color.getHex(), 0xffd45a);
  assert.equal(fillMaterial.transparent, true);
});

test("maps all six signed local joint axes to unit directions", () => {
  assert.deepEqual(jointAxisDirection("x").toArray(), [1, 0, 0]);
  assert.deepEqual(jointAxisDirection("-x").toArray(), [-1, 0, 0]);
  assert.deepEqual(jointAxisDirection("y").toArray(), [0, 1, 0]);
  assert.deepEqual(jointAxisDirection("-y").toArray(), [0, -1, 0]);
  assert.deepEqual(jointAxisDirection("z").toArray(), [0, 0, 1]);
  assert.deepEqual(jointAxisDirection("-z").toArray(), [0, 0, -1]);
  assert.throws(() => jointAxisDirection("diagonal"), /Unsupported joint axis/);
});
