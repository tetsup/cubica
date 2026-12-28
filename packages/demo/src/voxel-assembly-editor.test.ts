import assert from "node:assert/strict";
import * as THREE from "three";
import { test } from "vitest";
import { VoxelGrid } from "@cubica/engine";
import {
  createPartHighlight,
  createAssemblyJointDefinition,
  evaluateAssemblyJoint,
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

const identity = {
  position: { x: 0, y: 0, z: 0 },
  rotation: { x: 0, y: 0, z: 0, w: 1 },
  scale: { x: 1, y: 1, z: 1 },
};

test("keeps the Part Transform as the zero pose for every joint type", () => {
  const parent = { ...identity, position: { x: 5, y: 2, z: -1 } };
  const child = { ...identity, position: { x: 8, y: 4, z: 3 } };
  for (const type of ["fixed", "slide", "rotation"] as const) {
    const joint = createAssemblyJointDefinition(1, 2, type, parent, child);
    const result = evaluateAssemblyJoint(parent, joint, 0);
    assert.ok(
      new THREE.Vector3(
        result.position.x,
        result.position.y,
        result.position.z,
      ).distanceTo(
        new THREE.Vector3(child.position.x, child.position.y, child.position.z),
      ) < 1e-10,
    );
  }
});

test("slides along the configured child-local axis in the positive direction", () => {
  const parent = {
    ...identity,
    rotation: {
      x: 0,
      y: 0,
      z: Math.sin(Math.PI / 4),
      w: Math.cos(Math.PI / 4),
    },
  };
  const child = { ...identity, position: { x: 2, y: 0, z: 0 } };
  const joint = createAssemblyJointDefinition(
    1,
    2,
    "slide",
    parent,
    child,
    new THREE.Vector3(),
    new THREE.Vector3(1, 0, 0),
  );
  const result = evaluateAssemblyJoint(parent, joint, 3);
  assert.ok(Math.abs(result.position.x - 5) < 1e-10);
  assert.ok(Math.abs(result.position.y) < 1e-10);
});

test("keeps the rotation pivot fixed relative to the parent and follows the right-hand rule", () => {
  const parent = identity;
  const child = { ...identity, position: { x: 1, y: 0, z: 0 } };
  const pivot = new THREE.Vector3(-1, 0, 0);
  const joint = createAssemblyJointDefinition(
    1,
    2,
    "rotation",
    parent,
    child,
    pivot,
    new THREE.Vector3(0, 0, 1),
  );
  const result = evaluateAssemblyJoint(parent, joint, 90);
  assert.ok(Math.abs(result.position.x) < 1e-10);
  assert.ok(Math.abs(result.position.y - 1) < 1e-10);
  const pivotWorld = new THREE.Vector3(
    result.position.x,
    result.position.y,
    result.position.z,
  ).add(
    pivot
      .clone()
      .applyQuaternion(
        new THREE.Quaternion(
          result.rotation.x,
          result.rotation.y,
          result.rotation.z,
          result.rotation.w,
        ),
      ),
  );
  assert.ok(pivotWorld.distanceTo(new THREE.Vector3(0, 0, 0)) < 1e-10);
});

test("rejects joints that reference the same object or a zero-length axis", () => {
  assert.throws(
    () => createAssemblyJointDefinition(1, 1, "fixed", identity, identity),
    /different objects/,
  );
  assert.throws(
    () =>
      createAssemblyJointDefinition(
        1,
        2,
        "rotation",
        identity,
        identity,
        new THREE.Vector3(),
        new THREE.Vector3(),
      ),
    /non-zero/,
  );
});
