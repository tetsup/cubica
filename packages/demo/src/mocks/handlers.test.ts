import assert from "node:assert/strict";
import { afterAll, afterEach, beforeAll, test } from "vitest";
import { setupServer } from "msw/node";
import { handlers } from "./handlers";
import { SceneLoader } from "@cubica/engine";
import { parseEditorPalette } from "../editor-palette.ts";

const server = setupServer(...handlers);

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

test("serves the game manifest as YAML", async () => {
  const response = await fetch("http://cubica.test/api/games/meadow-village");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /application\/yaml/);
  const body = await response.text();
  assert.match(body, /kind: game/);
  assert.match(body, /defaultMode: edit/);
  assert.match(body, /third-person: true/);
  assert.match(body, /floodFill: true/);
  assert.match(body, /scene: \.\.\/scenes\/meadow-village/);
  assert.match(body, /character: \.\.\/characters\/human/);
});

test("serves the hierarchical editor palette as YAML", async () => {
  const response = await fetch("http://cubica.test/api/palettes/default");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /application\/yaml/);
  const palette = parseEditorPalette(await response.text());
  assert.equal(palette.id, "default");
  assert.deepEqual(
    palette.entries.map((entry) => entry.id),
    ["terrain", "building", "nature", "decoration"],
  );
  const terrain = palette.entries[0];
  assert.equal(terrain?.type, "category");
  if (terrain?.type === "category") {
    assert.equal(terrain.children[0]?.id, "grass");
  }
});

test("serves the scene configuration as YAML", async () => {
  const response = await fetch("http://cubica.test/api/scenes/meadow-village");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /application\/yaml/);
  const body = await response.text();
  assert.match(body, /name: Meadow Village/);
  assert.match(body, /chunks:/);
  assert.match(body, /\.\.\/chunks\/0_-1/);
});

test("serves reusable component assets as YAML", async () => {
  const gridResponse = await fetch(
    "http://cubica.test/api/assets/grass-ground",
  );
  assert.equal(gridResponse.status, 200);
  assert.match(await gridResponse.text(), /kind: voxel-grid/);

  const componentResponse = await fetch(
    "http://cubica.test/api/assets/foundation",
  );
  assert.equal(componentResponse.status, 200);
  assert.match(await componentResponse.text(), /kind: voxel-grid/);

  const compositeComponentResponse = await fetch(
    "http://cubica.test/api/assets/door-assembly",
  );
  assert.equal(compositeComponentResponse.status, 200);
  assert.match(await compositeComponentResponse.text(), /kind: voxel-assembly/);

  const objectDefinitionResponse = await fetch(
    "http://cubica.test/api/assets/crystal-lamp",
  );
  assert.equal(objectDefinitionResponse.status, 200);
  const objectDefinition = await objectDefinitionResponse.text();
  assert.match(objectDefinition, /kind: object-definition/);
  assert.match(objectDefinition, /emission:/);
  assert.match(objectDefinition, /mode: transparent/);

  for (const formerBuildingAsset of ["cottage", "workshop", "tower", "tree"]) {
    const response = await fetch(
      `http://cubica.test/api/assets/${formerBuildingAsset}`,
    );
    assert.equal(response.status, 404);
  }
});

test("serves the humanoid character and its articulated part assets", async () => {
  const characterResponse = await fetch(
    "http://cubica.test/api/characters/human",
  );
  assert.equal(characterResponse.status, 200);
  const character = await characterResponse.text();
  assert.match(character, /kind: character/);
  assert.match(character, /id: left-knee/);
  assert.match(character, /playback: movement/);

  const partResponse = await fetch("http://cubica.test/api/assets/human-torso");
  assert.equal(partResponse.status, 200);
  assert.match(await partResponse.text(), /kind: voxel-grid/);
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
  const characterResponse = await fetch(
    "http://cubica.test/api/characters/unknown",
  );
  assert.equal(sceneResponse.status, 404);
  assert.equal(assetResponse.status, 404);
  assert.equal(characterResponse.status, 404);
});

test("loads the complete village as independent block objects", async () => {
  const scene = await new SceneLoader().load(
    "http://cubica.test/api/scenes/meadow-village",
  );
  assert.equal(scene.name, "Meadow Village");
  assert.equal(scene.space.size, 58);
  const crystalLamp = scene.space.getObject("crystal-lamp-0");
  assert.ok(crystalLamp);
  const crystalMesh = crystalLamp.definition.rig.roots[0]!.assembly.build();
  assert.equal(crystalMesh.materials.size, 2);
  assert.equal(crystalMesh.materials.get(1)?.render.mode, "opaque");
  assert.equal(crystalMesh.materials.get(2)?.render.mode, "transparent");
  assert.equal(crystalMesh.materials.get(1)?.render.emission?.intensity, 2.8);

  const expectedVoxelCounts = {
    cottage: 474,
    workshop: 522,
    watchtower: 472,
  };
  for (const [prefix, expectedVoxelCount] of Object.entries(
    expectedVoxelCounts,
  )) {
    const objects = scene.space.objectsView.filter((object) =>
      object.id.startsWith(`${prefix}-`),
    );
    assert.ok(objects.length > 1);
    let voxelCount = 0;
    for (const object of objects) {
      assert.deepEqual(object.transform.scale, { x: 1, y: 1, z: 1 });
      const placements =
        object.definition.rig.roots[0]?.assembly.placementsView;
      assert.equal(placements?.length, 1);
      const placement = placements![0]!;
      assert.deepEqual(placement.grid.size, { x: 8, y: 8, z: 8 });
      assert.ok(
        [
          object.transform.position.x,
          object.transform.position.y,
          object.transform.position.z,
        ].every(Number.isInteger),
      );
      voxelCount += placement.grid
        .copyData()
        .filter((materialId) => materialId !== 0).length;
    }
    assert.equal(voxelCount, expectedVoxelCount);
  }

  assert.equal(scene.space.getObject("cottage"), undefined);
  assert.equal(scene.space.getObject("workshop"), undefined);
  assert.equal(scene.space.getObject("watchtower"), undefined);
  assert.ok(
    scene.space
      .getChunk(1, -1)
      ?.objectsView.some((object) => object.id.startsWith("workshop-")),
  );
});

test("loads the human character definition through the mocked HTTP API", async () => {
  const character = await new SceneLoader().loadCharacter(
    "http://cubica.test/api/characters/human",
  );
  assert.equal(character.id, "human");
  assert.equal(character.nodes.length, 16);
  assert.equal(
    character.nodes.find((node) => node.id === "hips")?.position.z,
    4,
  );
  assert.equal(
    character.nodes.find((node) => node.id === "head")?.position.z,
    6,
  );
  assert.deepEqual(
    character.nodes.find((node) => node.id === "head")?.asset?.placementsView[0]
      ?.grid.size,
    { x: 5, y: 5, z: 5 },
  );
  assert.deepEqual(
    character.nodes.find((node) => node.id === "torso")?.asset
      ?.placementsView[0]?.grid.size,
    { x: 4, y: 3, z: 6 },
  );
  assert.equal(character.motions[0]?.id, "walk");
});

test("supports the repository subpath used by GitHub Pages", async () => {
  const response = await fetch(
    "http://cubica.test/cubica/api/scenes/meadow-village",
  );
  assert.equal(response.status, 200);
  const scene = await new SceneLoader().load(
    "http://cubica.test/cubica/api/scenes/meadow-village",
  );
  assert.equal(scene.space.size, 58);
});

test("loads the playable game through its manifest", async () => {
  const game = await new SceneLoader().loadGame(
    "http://cubica.test/api/games/meadow-village",
  );
  assert.equal(game.id, "meadow-village");
  assert.equal(game.settings.defaultMode, "edit");
  assert.equal(game.settings.view.default, "overview");
  assert.equal(game.settings.editing.floodFill, true);
  assert.equal(game.scene.name, "Meadow Village");
  assert.equal(game.scene.space.size, 58);
  assert.equal(game.player.character.id, "human");
  assert.equal(game.player.behavior.id, "player");
  assert.deepEqual(
    game.controls.map((control) => control.name),
    ["move", "jump"],
  );
  assert.deepEqual(game.player.spawn.position, [24, -38, 3]);
  assert.equal(game.player.spawn.rotation, 90);
});

test("stores edited game YAML independently from the checked-in starter template", async () => {
  const updated = "version: 1\nkind: game\nid: demo-write-test\n";
  const write = await fetch("http://cubica.test/api/games/demo-write-test", {
    method: "POST",
    headers: { "Content-Type": "application/yaml" },
    body: updated,
  });
  assert.equal(write.status, 200);
  const read = await fetch("http://cubica.test/api/games/demo-write-test");
  assert.equal(await read.text(), updated);
  const starter = await fetch("http://cubica.test/api/games/meadow-village");
  assert.match(await starter.text(), /id: meadow-village/);
});

test("stores and retrieves save data separately from game documents", async () => {
  const save = {
    version: 1,
    gameId: "meadow-village",
    world: { blockChanges: { "1,2,3": 4 } },
    player: {
      position: [1, 2, 3],
      rotation: 90,
      health: 75,
      inventory: { wood: 2 },
    },
    mobs: {},
    variables: { rescuedVillager: true, gold: 120 },
    playTimeSeconds: 42,
  };
  const missing = await fetch(
    "http://cubica.test/api/games/meadow-village/saves/test-slot",
  );
  assert.equal(missing.status, 404);
  const write = await fetch(
    "http://cubica.test/api/games/meadow-village/saves/test-slot",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(save),
    },
  );
  assert.equal(write.status, 200);
  const read = await fetch(
    "http://cubica.test/api/games/meadow-village/saves/test-slot",
  );
  assert.deepEqual(await read.json(), save);
  const game = await fetch("http://cubica.test/api/games/meadow-village");
  assert.match(await game.text(), /kind: game/);
});

test("rejects empty game documents and malformed save payloads", async () => {
  const emptyGame = await fetch("http://cubica.test/api/games/empty-test", {
    method: "POST",
    body: "  ",
  });
  const malformedSave = await fetch(
    "http://cubica.test/api/games/meadow-village/saves/bad-test",
    {
      method: "POST",
      body: "not-json",
    },
  );
  assert.equal(emptyGame.status, 400);
  assert.equal(malformedSave.status, 400);
});

test("stores world edit documents separately from the starter game YAML", async () => {
  const initial = await fetch(
    "http://cubica.test/api/games/meadow-village/world-edits",
  );
  assert.deepEqual(await initial.json(), {
    version: 1,
    placements: [],
    removals: [],
  });
  const document = {
    version: 1,
    placements: [{ position: [8, -9, 3], materialId: 5 }],
    removals: [
      {
        objectId: "cottage",
        partId: "root",
        placementIndex: 0,
        voxel: [4, 5, 6],
      },
    ],
  };
  const write = await fetch(
    "http://cubica.test/api/games/meadow-village/world-edits",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(document),
    },
  );
  assert.equal(write.status, 200);
  const read = await fetch(
    "http://cubica.test/api/games/meadow-village/world-edits",
  );
  assert.deepEqual(await read.json(), document);
  const game = await fetch("http://cubica.test/api/games/meadow-village");
  assert.match(await game.text(), /kind: game/);
});

test("rejects malformed world edit documents", async () => {
  const response = await fetch(
    "http://cubica.test/api/games/meadow-village/world-edits",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version: 1, placements: "invalid" }),
    },
  );
  assert.equal(response.status, 400);
});
