import assert from "node:assert/strict";
import { test } from "vitest";
import { SceneLoader } from "./scene-loader.ts";

const sceneYaml = `
version: 1
name: Test scene
camera:
  position: [4, 5, 6]
  target: [0, 0, 0]
  fov: 50
  near: 0.1
  far: 100
space:
  objects:
    - id: first
      asset: /assets/assembly.yaml
      transform:
        position: [10, 0, 0]
    - id: second
      asset: /assets/assembly.yaml
`;
const assemblyYaml = `
version: 1
kind: voxel-assembly
placements:
  - asset: /assets/component.yaml
    transform:
      position: [1, 0, 0]
`;
const componentYaml = `
version: 1
kind: voxel-assembly
placements:
  - asset: /assets/grid.yaml
    transform:
      position: [2, 0, 0]
`;
const gridYaml = `
version: 1
kind: voxel-grid
size: [16, 16, 16]
boxes:
  - from: [0, 0, 0]
    to: [2, 2, 2]
    material: 4
`;

function response(body: string, status = 200): Response {
  return new Response(body, { status });
}

test("loads scene objects and nested voxel assets asynchronously", async () => {
  const requests: string[] = [];
  const loader = new SceneLoader(async (url) => {
    requests.push(url);
    if (url.endsWith("scene.yaml")) return response(sceneYaml);
    if (url.endsWith("assembly.yaml")) return response(assemblyYaml);
    if (url.endsWith("component.yaml")) return response(componentYaml);
    if (url.endsWith("grid.yaml")) return response(gridYaml);
    return response("not found", 404);
  });

  const scene = await loader.load("https://example.test/api/scene.yaml");
  assert.equal(scene.name, "Test scene");
  assert.equal(scene.space.size, 2);
  assert.equal(scene.camera.fov, 50);
  const first = scene.space.getObject("first");
  const assembly = first?.definition.rig.roots[0]?.assembly;
  assert.equal(assembly?.size, 1);
  assert.equal(first?.transform.position.x, 10);
  assert.equal(assembly?.placementsView[0]?.transform.position.x, 3);
  assert.deepEqual(requests, [
    "https://example.test/api/scene.yaml",
    "https://example.test/assets/assembly.yaml",
    "https://example.test/assets/component.yaml",
    "https://example.test/assets/grid.yaml",
  ]);
});

test("reports HTTP errors when a scene or asset cannot be loaded", async () => {
  const loader = new SceneLoader(async () => response("missing", 404));
  await assert.rejects(
    loader.load("https://example.test/missing.yaml"),
    /HTTP 404/,
  );
});

test("rejects invalid camera projection settings", async () => {
  const invalid = sceneYaml.replace("far: 100", "far: 0.05");
  const loader = new SceneLoader(async () => response(invalid));
  await assert.rejects(
    loader.load("https://example.test/scene.yaml"),
    /camera projection/,
  );
});

test("rejects circular asset references", async () => {
  const circular = `version: 1\nkind: voxel-assembly\nplacements:\n  - asset: /assets/circular.yaml\n`;
  const scene = sceneYaml.replaceAll(
    "/assets/assembly.yaml",
    "/assets/circular.yaml",
  );
  const loader = new SceneLoader(async (url) =>
    response(url.endsWith("scene.yaml") ? scene : circular),
  );
  await assert.rejects(
    loader.load("https://example.test/scene.yaml"),
    /Circular voxel asset/,
  );
});
