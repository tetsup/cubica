import assert from "node:assert/strict";
import * as THREE from "three";
import { test } from "vitest";
import { VoxelGrid } from "@cubica/engine";
import {
  createPartHighlight,
  captureRotationJoint,
  evaluateRotationJoint,
  parseGridDocument,
  rotationAxisFromAngles,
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

test("converts azimuth and elevation into a normalized local rotation axis", () => {
  assert.ok(
    rotationAxisFromAngles(0, 0).distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-10,
  );
  assert.ok(
    rotationAxisFromAngles(90, 0).distanceTo(new THREE.Vector3(0, 1, 0)) <
      1e-10,
  );
  assert.ok(
    rotationAxisFromAngles(0, 90).distanceTo(new THREE.Vector3(0, 0, 1)) <
      1e-10,
  );
  assert.throws(() => rotationAxisFromAngles(0, 91), /elevation/);
});

test("keeps the rotating object's pivot fixed relative to its parent", () => {
  const parent = {
    position: { x: 8, y: -3, z: 2 },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
    scale: { x: 1, y: 1, z: 1 },
  };
  const rotating = {
    position: { x: 9, y: -3, z: 2 },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
    scale: { x: 1, y: 1, z: 1 },
  };
  const pivotLocal = new THREE.Vector3(-1, 0, 0);
  const joint = captureRotationJoint(
    1,
    2,
    parent,
    rotating,
    pivotLocal,
    new THREE.Vector3(0, 0, 1),
  );
  const atZero = evaluateRotationJoint(parent, joint, 0);
  assert.ok(Math.abs(atZero.position.x - rotating.position.x) < 1e-10);
  assert.ok(Math.abs(atZero.position.y - rotating.position.y) < 1e-10);
  assert.ok(Math.abs(atZero.position.z - rotating.position.z) < 1e-10);

  const atNinety = evaluateRotationJoint(parent, joint, 90);
  const worldPivot = new THREE.Vector3(
    atNinety.position.x,
    atNinety.position.y,
    atNinety.position.z,
  ).add(
    pivotLocal
      .clone()
      .applyQuaternion(
        new THREE.Quaternion(
          atNinety.rotation.x,
          atNinety.rotation.y,
          atNinety.rotation.z,
          atNinety.rotation.w,
        ),
      ),
  );
  assert.ok(worldPivot.distanceTo(new THREE.Vector3(8, -3, 2)) < 1e-10);
  assert.ok(Math.abs(atNinety.position.x - 8) < 1e-10);
  assert.ok(Math.abs(atNinety.position.y - -2) < 1e-10);
});

test("uses the right-hand rule for positive rotation around the configured axis", () => {
  const parent = {
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
    scale: { x: 1, y: 1, z: 1 },
  };
  const rotating = {
    position: { x: 1, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
    scale: { x: 1, y: 1, z: 1 },
  };
  const joint = captureRotationJoint(
    1,
    2,
    parent,
    rotating,
    new THREE.Vector3(-1, 0, 0),
    new THREE.Vector3(0, 0, 1),
  );
  const result = evaluateRotationJoint(parent, joint, 90);
  assert.ok(Math.abs(result.position.x) < 1e-10);
  assert.ok(Math.abs(result.position.y - 1) < 1e-10);
});
