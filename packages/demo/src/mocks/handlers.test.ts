import assert from "node:assert/strict";
import { afterAll, afterEach, beforeAll, test } from "vitest";
import { setupServer } from "msw/node";
import { handlers } from "./handlers";
import { SceneLoader } from "@cubica/engine";

const server = setupServer(...handlers);

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

test("serves the scene configuration as YAML", async () => {
  const response = await fetch("http://cubica.test/api/scenes/meadow-village");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /application\/yaml/);
  const body = await response.text();
  assert.match(body, /name: Meadow Village/);
  assert.match(body, /chunks:/);
  assert.match(body, /\.\.\/chunks\/0_-1/);
});

test("serves reusable grid and assembly assets as YAML", async () => {
  const gridResponse = await fetch(
    "http://cubica.test/api/assets/grass-ground",
  );
  assert.equal(gridResponse.status, 200);
  assert.match(await gridResponse.text(), /kind: voxel-grid/);

  const assemblyResponse = await fetch("http://cubica.test/api/assets/cottage");
  assert.equal(assemblyResponse.status, 200);
  assert.match(await assemblyResponse.text(), /kind: voxel-assembly/);
});

test("serves chunk documents as YAML", async () => {
  const response = await fetch("http://cubica.test/api/chunks/0_-1");
  assert.equal(response.status, 200);
  const body = await response.text();
  assert.match(body, /kind: world-chunk/);
  assert.match(body, /id: terrain-0-0/);
});

test("returns 404 for unknown scene and asset IDs", async () => {
  const sceneResponse = await fetch("http://cubica.test/api/scenes/unknown");
  const assetResponse = await fetch("http://cubica.test/api/assets/unknown");
  assert.equal(sceneResponse.status, 404);
  assert.equal(assetResponse.status, 404);
});

test("loads the complete village through the mocked HTTP API", async () => {
  const scene = await new SceneLoader().load(
    "http://cubica.test/api/scenes/meadow-village",
  );
  assert.equal(scene.name, "Meadow Village");
  assert.equal(scene.space.size, 19);
  assert.equal(
    scene.space.getObject("cottage")?.definition.rig.roots[0]?.assembly.size,
    16,
  );
  assert.equal(
    scene.space.getObject("workshop")?.definition.rig.roots[0]?.assembly.size,
    18,
  );
});

test("supports the repository subpath used by GitHub Pages", async () => {
  const response = await fetch(
    "http://cubica.test/cubica/api/scenes/meadow-village",
  );
  assert.equal(response.status, 200);
  const scene = await new SceneLoader().load(
    "http://cubica.test/cubica/api/scenes/meadow-village",
  );
  assert.equal(scene.space.size, 19);
});
