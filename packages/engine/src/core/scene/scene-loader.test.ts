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
  const behavior = `version: 1
kind: behavior
id: player
variables: { speed: 0 }
functions: []
`;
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
  assert.equal(first?.transform.position.x, 13);
  assert.equal(assembly?.placementsView[0]?.transform.position.x, 0);
  const firstGrid = assembly?.placementsView[0]?.grid;
  const secondGrid =
    scene.space.getObject("second")?.definition.rig.roots[0]?.assembly
      .placementsView[0]?.grid;
  assert.ok(firstGrid);
  assert.ok(secondGrid);
  firstGrid.set(0, 0, 0, 0);
  assert.equal(secondGrid.get(0, 0, 0), 4);
  assert.deepEqual(requests, [
    "https://example.test/api/scene.yaml",
    "https://example.test/assets/assembly.yaml",
    "https://example.test/assets/component.yaml",
    "https://example.test/assets/grid.yaml",
  ]);
});

test("expands a composite asset into independent block objects", async () => {
  const multiGridAssembly = `version: 1\nkind: voxel-assembly\nplacements:\n  - asset: /assets/grid.yaml\n    transform: { position: [0, 0, 0] }\n  - asset: /assets/grid.yaml\n    transform: { position: [1, 0, 0] }\n`;
  const sceneDocument = sceneYaml.replaceAll(
    "/assets/assembly.yaml",
    "/assets/multi.yaml",
  );
  const loader = new SceneLoader(async (url) => {
    if (url.endsWith("scene.yaml")) return response(sceneDocument);
    if (url.endsWith("multi.yaml")) return response(multiGridAssembly);
    if (url.endsWith("grid.yaml")) return response(gridYaml);
    return response("missing", 404);
  });
  const scene = await loader.load("https://example.test/scene.yaml");
  assert.equal(scene.space.size, 4);
  const first = scene.space.getObject("first#0");
  const second = scene.space.getObject("first#1");
  assert.ok(first);
  assert.ok(second);
  assert.equal(first.definition.rig.roots[0]?.assembly.size, 1);
  assert.equal(second.definition.rig.roots[0]?.assembly.size, 1);
  assert.equal(second.transform.position.x, 11);
  const firstGrid =
    first.definition.rig.roots[0]!.assembly.placementsView[0]!.grid;
  const secondGrid =
    second.definition.rig.roots[0]!.assembly.placementsView[0]!.grid;
  firstGrid.set(0, 0, 0, 0);
  assert.equal(secondGrid.get(0, 0, 0), 4);
});

test("keeps multi-cell assets as one block object", async () => {
  const scene = `version: 1\nname: Door test\ncamera: { position: [1, 1, 1], target: [0, 0, 0], fov: 50, near: 0.1, far: 100 }\nspace:\n  objects:\n    - id: door\n      asset: /assets/door.yaml\n`;
  const door = `version: 1\nkind: voxel-grid\nsize: [1, 2, 1]\nboxes:\n  - from: [0, 0, 0]\n    to: [1, 2, 1]\n    material: 5\n`;
  const loader = new SceneLoader(async (url) => {
    if (url.endsWith("scene.yaml")) return response(scene);
    if (url.endsWith("door.yaml")) return response(door);
    return response("missing", 404);
  });
  const loaded = await loader.load("https://example.test/scene.yaml");
  assert.equal(loaded.space.size, 1);
  const object = loaded.space.getObject("door");
  assert.ok(object);
  assert.deepEqual(
    object.definition.rig.roots[0]?.assembly.placementsView[0]?.grid.size,
    { x: 1, y: 2, z: 1 },
  );
});

test("loads ObjectDefinition package metadata and per-instance parameters", async () => {
  const scene = `version: 1
name: Package test
camera: { position: [1, 1, 1], target: [0, 0, 0], fov: 50, near: 0.1, far: 100 }
space:
  objects:
    - id: door-a
      asset: /assets/door.yaml
      variant: white
      parameters: { speed: 2.5, automatic: false }
`;
  const door = `version: 1
kind: object-definition
id: automatic-door
name: 自動扉
description: パラメータで動作を調整できる扉
category: fixtures
tags: [door, automatic]
defaultVariant: oak
variants:
  oak:
    name: オーク
    materials: { panel: { "1": "#805030" } }
  white:
    name: ホワイト
    materials: { panel: { "1": "#eeeeee" } }
parameters:
  speed:
    type: number
    default: 1
    min: 0.1
    max: 3
    step: 0.1
    label: 開閉速度
  automatic:
    type: boolean
    default: true
assembly:
  parts:
    panel:
      origin: [0, 0, 0]
      grid:
        size: [1, 1, 1]
        materials: [{ id: 1, name: wood, render: { mode: opaque, color: "#805030" } }]
        boxes: [{ from: [0, 0, 0], to: [1, 1, 1], material: 1 }]
  joints: {}
methods: { open: {} }
scripts:
  methods:
    open:
      - setPart: { part: panel, property: visible, value: true }
`;
  const loader = new SceneLoader(async (url) => {
    if (url.endsWith("scene.yaml")) return response(scene);
    if (url.endsWith("door.yaml")) return response(door);
    return response("missing", 404);
  });
  const loaded = await loader.load("https://example.test/scene.yaml");
  const instance = loaded.space.getObject("door-a");
  assert.ok(instance);
  assert.equal(instance.definition.name, "自動扉");
  assert.equal(instance.definition.category, "fixtures");
  assert.deepEqual(instance.definition.tags, ["door", "automatic"]);
  assert.equal(instance.variant, "white");
  assert.deepEqual(instance.parameters, { speed: 2.5, automatic: false });
  assert.equal(instance.definition.metadata?.scripts?.methods?.open?.length, 1);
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

test("loads world chunks independently and groups their objects into sections", async () => {
  const chunkYaml = `version: 1\nkind: world-chunk\ncoordinates: [0, 0]\nobjects:\n  - id: chunk-object\n    asset: /assets/grid.yaml\n    transform:\n      position: [1, 2, 17]\n`;
  const loader = new SceneLoader(async (url) => {
    if (url.endsWith("chunk.yaml")) return response(chunkYaml);
    if (url.endsWith("grid.yaml")) return response(gridYaml);
    return response("missing", 404);
  });
  const chunk = await loader.loadChunk(
    "https://example.test/chunks/chunk.yaml",
  );
  assert.equal(chunk.x, 0);
  assert.equal(chunk.y, 0);
  assert.equal(chunk.getSection(1)?.objectsView[0]?.id, "chunk-object");
  assert.equal(chunk.sectionsView.length, 1);
});

test("keeps voxel data independent when the same asset is loaded in different chunks", async () => {
  const manifest = `version: 1\nname: Chunk scene\ncamera:\n  position: [1, 1, 1]\n  target: [0, 0, 0]\n  fov: 50\n  near: 0.1\n  far: 100\nspace:\n  chunks: [../chunks/0_0.yaml, ../chunks/1_0.yaml]\n`;
  const firstChunk = `version: 1\nkind: world-chunk\ncoordinates: [0, 0]\nobjects:\n  - id: first-ground\n    asset: ../assets/grid.yaml\n    transform: { position: [1, 1, 0] }\n`;
  const secondChunk = `version: 1\nkind: world-chunk\ncoordinates: [1, 0]\nobjects:\n  - id: second-ground\n    asset: ../assets/grid.yaml\n    transform: { position: [33, 1, 0] }\n`;
  const loader = new SceneLoader(async (url) => {
    if (url.endsWith("scene.yaml")) return response(manifest);
    if (url.endsWith("0_0.yaml")) return response(firstChunk);
    if (url.endsWith("1_0.yaml")) return response(secondChunk);
    if (url.endsWith("grid.yaml")) return response(gridYaml);
    return response("missing", 404);
  });
  const scene = await loader.load("https://example.test/scenes/scene.yaml");
  const firstGrid =
    scene.space.getObject("first-ground")?.definition.rig.roots[0]?.assembly
      .placementsView[0]?.grid;
  const secondGrid =
    scene.space.getObject("second-ground")?.definition.rig.roots[0]?.assembly
      .placementsView[0]?.grid;
  assert.ok(firstGrid);
  assert.ok(secondGrid);
  firstGrid.set(0, 0, 0, 0);
  assert.equal(secondGrid.get(0, 0, 0), 4);
});

test("loads scene manifests as independently stored chunk files", async () => {
  const manifest = `version: 1\nname: Chunk scene\ncamera:\n  position: [1, 1, 1]\n  target: [0, 0, 0]\n  fov: 50\n  near: 0.1\n  far: 100\nspace:\n  chunks: [../chunks/0_0.yaml]\n`;
  const chunk = `version: 1\nkind: world-chunk\ncoordinates: [0, 0]\nobjects:\n  - id: chunk-object\n    asset: ../assets/grid.yaml\n`;
  const loader = new SceneLoader(async (url) => {
    if (url.endsWith("scene.yaml")) return response(manifest);
    if (url.endsWith("0_0.yaml")) return response(chunk);
    if (url.endsWith("grid.yaml")) return response(gridYaml);
    return response("missing", 404);
  });
  const scene = await loader.load("https://example.test/scenes/scene.yaml");
  assert.equal(scene.space.size, 1);
  assert.equal(scene.space.getChunk(0, 0)?.size, 1);
});

test("loads YAML character skeleton nodes, part assets, and motion tracks", async () => {
  const character = `version: 1
kind: character
id: human
nodes:
  - id: root
    position: [0, 0, 0]
  - id: torso
    parent: root
    position: [0, 0, 8]
    asset: /assets/grid.yaml
    assetOffset: [-1, -1, 0]
motions:
  - id: walk
    activation: { type: moving, minSpeed: 0.1 }
    duration: 1
    loop: true
    playback: movement
    cycleDistance: 3
    tracks:
      - target: torso
        property: position
        keyframes:
          - time: 0
            value: [0, 0, 0]
          - time: 1
            value: [0, 0, 1]
`;
  const loader = new SceneLoader(async (url) => {
    if (url.endsWith("human.yaml")) return response(character);
    if (url.endsWith("grid.yaml")) return response(gridYaml);
    return response("missing", 404);
  });
  const definition = await loader.loadCharacter(
    "https://example.test/characters/human.yaml",
  );
  assert.equal(definition.id, "human");
  assert.equal(definition.nodes[1]?.parent, "root");
  assert.equal(definition.nodes[1]?.position.z, 8);
  assert.equal(definition.nodes[1]?.asset?.size, 1);
  assert.equal(definition.nodes[1]?.assetOffset?.x, -1);
  assert.equal(definition.motions[0]?.tracks[0]?.target, "torso");
});

test("loads a game manifest and resolves its scene and player resources", async () => {
  const game = `version: 1
kind: game
id: test-game
scene: ../scenes/scene.yaml
settings:
  defaultMode: game
  view:
    default: third-person
    permissions:
      overview: false
      third-person: true
      first-person: true
  editing:
    rayPlacement: true
    region1D: true
    region2D: false
    region3D: false
    hollowPlacement: false
    floodFill: true
    blockRemoval: true
    blockReplacement: false
controls:
  - name: move
    type: joystick
    screen: gameplay
    position: { x: 0.1, y: 0.8 }
  - name: jump
    type: button
    screen: gameplay
    position: { x: 0.9, y: 0.8 }
player:
  character: ../characters/human.yaml
  behavior: ../behaviors/player.yaml
  spawn:
    position: [12, -4, 3]
    rotation: 1.25
`;
  const character = `version: 1
kind: character
id: human
nodes:
  - id: root
    position: [0, 0, 0]
motions: []
`;
  const behavior = `version: 1
kind: behavior
id: player
variables: { speed: 0 }
functions: []
`;
  const requests: string[] = [];
  const loader = new SceneLoader(async (url) => {
    requests.push(url);
    if (url.endsWith("game.yaml")) return response(game);
    if (url.endsWith("scene.yaml")) return response(sceneYaml);
    if (url.endsWith("human.yaml")) return response(character);
    if (url.endsWith("player.yaml")) return response(behavior);
    if (url.endsWith("assembly.yaml")) return response(assemblyYaml);
    if (url.endsWith("component.yaml")) return response(componentYaml);
    if (url.endsWith("grid.yaml")) return response(gridYaml);
    return response("missing", 404);
  });

  const loaded = await loader.loadGame("https://example.test/games/game.yaml");
  assert.equal(loaded.id, "test-game");
  assert.deepEqual(loaded.settings, {
    defaultMode: "game",
    view: {
      default: "third-person",
      permissions: {
        overview: false,
        "third-person": true,
        "first-person": true,
      },
    },
    editing: {
      rayPlacement: true,
      region1D: true,
      region2D: false,
      region3D: false,
      hollowPlacement: false,
      floodFill: true,
      blockRemoval: true,
      blockReplacement: false,
    },
  });
  assert.equal(loaded.scene.name, "Test scene");
  assert.equal(loaded.player.behavior.id, "player");
  assert.deepEqual(
    loaded.controls.map((control) => control.name),
    ["move", "jump"],
  );
  assert.equal(loaded.player.character.id, "human");
  assert.deepEqual(loaded.player.spawn, {
    position: [12, -4, 3],
    rotation: 1.25,
  });
  assert.ok(requests.includes("https://example.test/scenes/scene.yaml"));
  assert.ok(requests.includes("https://example.test/characters/human.yaml"));
});

test("rejects invalid player spawn values in a game manifest", async () => {
  const invalid = `version: 1
kind: game
id: test-game
scene: ../scenes/scene.yaml
controls:
  - name: move
    type: joystick
    screen: gameplay
    position: { x: 0.1, y: 0.8 }
  - name: jump
    type: button
    screen: gameplay
    position: { x: 0.9, y: 0.8 }
player:
  character: ../characters/human.yaml
  behavior: ../behaviors/player.yaml
  spawn:
    position: [0, 0]
`;
  const loader = new SceneLoader(async () => response(invalid));
  await assert.rejects(
    loader.loadGame("https://example.test/games/game.yaml"),
    /Player spawn position/,
  );
});

test("loads fixed mob instances and world-targeted scripts from a game manifest", async () => {
  const game = `version: 1
kind: game
id: test-game
scene: ../scenes/scene.yaml
controls: []
player:
  character: ../characters/player.yaml
  behavior: ../behaviors/player.yaml
  spawn:
    position: [0, 0, 3]
mobs:
  - id: rabbit-a
    character: ../characters/rabbit.yaml
    behavior: ../behaviors/rabbit.yaml
    spawn:
      position: [4, 5, 3]
      rotation: 90
scripts:
  - name: world-rules
    target: world
    script: ../behaviors/world.yaml
`;
  const scene = `version: 1
name: Empty scene
camera:
  position: [4, 5, 6]
  target: [0, 0, 0]
  fov: 50
  near: 0.1
  far: 100
space:
  objects: []
`;
  const character = `version: 1
kind: character
id: test-character
nodes:
  - id: root
    position: [0, 0, 0]
motions: []
`;
  const behavior = `version: 1
kind: behavior
id: test-behavior
variables: {}
functions: []
`;
  const loader = new SceneLoader(async (url) => {
    if (url.endsWith("game.yaml")) return response(game);
    if (url.endsWith("scene.yaml")) return response(scene);
    if (url.includes("/characters/")) return response(character);
    if (url.includes("/behaviors/")) return response(behavior);
    return response("missing", 404);
  });
  const loaded = await loader.loadGame("https://example.test/games/game.yaml");
  assert.deepEqual(
    loaded.mobs.map((mob) => mob.id),
    ["rabbit-a"],
  );
  assert.deepEqual(loaded.mobs[0]?.spawn, {
    position: [4, 5, 3],
    rotation: 90,
  });
  assert.deepEqual(loaded.scripts, [
    {
      name: "world-rules",
      target: "world",
      program: {
        version: 1,
        kind: "behavior",
        id: "test-behavior",
        variables: {},
        functions: [],
      },
    },
  ]);
});

test("uses safe game settings defaults when settings are omitted", async () => {
  const game = `version: 1
kind: game
id: test-game
scene: ../scenes/scene.yaml
controls: []
player:
  character: ../characters/human.yaml
  behavior: ../behaviors/player.yaml
  spawn:
    position: [0, 0, 3]
`;
  const character = `version: 1
kind: character
id: human
nodes:
  - id: root
    position: [0, 0, 0]
motions: []
`;
  const behavior = `version: 1
kind: behavior
id: player
variables: {}
functions: []
`;
  const loader = new SceneLoader(async (url) => {
    if (url.endsWith("game.yaml")) return response(game);
    if (url.endsWith("scene.yaml")) return response(sceneYaml);
    if (url.endsWith("human.yaml")) return response(character);
    if (url.endsWith("player.yaml")) return response(behavior);
    if (url.endsWith("assembly.yaml")) return response(assemblyYaml);
    if (url.endsWith("component.yaml")) return response(componentYaml);
    if (url.endsWith("grid.yaml")) return response(gridYaml);
    return response("missing", 404);
  });
  const loaded = await loader.loadGame("https://example.test/games/game.yaml");
  assert.equal(loaded.settings.defaultMode, "game");
  assert.equal(loaded.settings.view.default, "overview");
  assert.deepEqual(loaded.settings.view.permissions, {
    overview: true,
    "third-person": true,
    "first-person": true,
  });
  assert.ok(
    Object.values(loaded.settings.editing).every((allowed) => !allowed),
  );
});

test("rejects a default view that is not permitted", async () => {
  const game = `version: 1
kind: game
id: test-game
scene: ../scenes/scene.yaml
settings:
  view:
    default: overview
    permissions:
      overview: false
controls: []
player:
  character: ../characters/human.yaml
  behavior: ../behaviors/player.yaml
  spawn:
    position: [0, 0, 3]
`;
  const loader = new SceneLoader(async () => response(game));
  await assert.rejects(
    loader.loadGame("https://example.test/games/game.yaml"),
    /Default view must be permitted/,
  );
});

test("loads inline Object definitions with grid-local transparent and emissive materials", async () => {
  const scene = `version: 1\nname: Object test\ncamera: { position: [1, 1, 1], target: [0, 0, 0], fov: 50, near: 0.1, far: 100 }\nspace:\n  objects:\n    - id: crystal\n      asset: /assets/crystal.yaml\n`;
  const object = `version: 1
kind: object-definition
id: crystal
name: Crystal
assembly:
  parts:
    body:
      origin: [0, 0, 0]
      grid:
        size: [1, 1, 2]
        materials:
          - id: 1
            name: glow
            render:
              mode: opaque
              color: "#8040ff"
              emission: { color: "#8040ff", intensity: 2 }
          - id: 2
            name: glass
            render:
              mode: transparent
              color: "#80ffff"
              opacity: 0.4
        boxes:
          - from: [0, 0, 0]
            to: [1, 1, 1]
            material: 1
          - from: [0, 0, 1]
            to: [1, 1, 2]
            material: 2
`;
  const loader = new SceneLoader(async (url) => {
    if (url.endsWith("scene.yaml")) return response(scene);
    if (url.endsWith("crystal.yaml")) return response(object);
    return response("missing", 404);
  });
  const loaded = await loader.load("https://example.test/scene.yaml");
  const instance = loaded.space.getObject("crystal");
  assert.ok(instance);
  const mesh = instance.definition.rig.roots[0]!.assembly.build();
  assert.equal(mesh.materials.size, 2);
  assert.equal(mesh.materials.get(1)?.render.emission?.intensity, 2);
  assert.equal(mesh.materials.get(2)?.render.mode, "transparent");
  assert.equal(mesh.materialIds.includes(1), true);
  assert.equal(mesh.materialIds.includes(2), true);
});

test("keeps grid-local material palettes independent across named Object parts", async () => {
  const object = `version: 1
kind: object-definition
id: two-crystals
name: Two crystals
assembly:
  parts:
    first:
      origin: [0, 0, 0]
      grid:
        size: [1, 1, 1]
        materials:
          - id: 1
            name: red
            render: { mode: opaque, color: "#ff0000" }
        boxes:
          - from: [0, 0, 0]
            to: [1, 1, 1]
            material: 1
    second:
      origin: [1, 0, 0]
      grid:
        size: [1, 1, 1]
        materials:
          - id: 1
            name: blue
            render: { mode: opaque, color: "#0000ff" }
        boxes:
          - from: [0, 0, 0]
            to: [1, 1, 1]
            material: 1
`;
  const scene = `version: 1\nname: Assembly test\ncamera: { position: [1, 1, 1], target: [0, 0, 0], fov: 50, near: 0.1, far: 100 }\nspace:\n  objects:\n    - id: combined\n      asset: /assets/combined.yaml\n`;
  const loader = new SceneLoader(async (url) => {
    if (url.endsWith("scene.yaml")) return response(scene);
    if (url.endsWith("combined.yaml")) return response(object);
    return response("missing", 404);
  });
  const loaded = await loader.load("https://example.test/scene.yaml");
  const instance = loaded.space.getObject("combined");
  assert.ok(instance);
  assert.equal(instance.definition.rig.size, 2);
  const definitions = instance.definition.rig.roots.map(
    (part) => part.assembly.build().materials.values().next().value,
  );
  assert.deepEqual(
    definitions.map((definition) => definition?.render.color).sort(),
    ["#0000ff", "#ff0000"],
  );
});
