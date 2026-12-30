import { http, HttpResponse } from "msw";
import { isWorldEditDocument } from "../world-edits.ts";

const games = import.meta.glob<string>("./games/*.yaml", {
  eager: true,
  query: "?raw",
  import: "default",
});
const scenes = import.meta.glob<string>("./scenes/*.yaml", {
  eager: true,
  query: "?raw",
  import: "default",
});
const chunks = import.meta.glob<string>("./chunks/*.yaml", {
  eager: true,
  query: "?raw",
  import: "default",
});
const behaviors = import.meta.glob<string>("./behaviors/*.yaml", {
  eager: true,
  query: "?raw",
  import: "default",
});
const characters = import.meta.glob<string>("./characters/*.yaml", {
  eager: true,
  query: "?raw",
  import: "default",
});
const palettes = import.meta.glob<string>("./palettes/*.yaml", {
  eager: true,
  query: "?raw",
  import: "default",
});
const assets = import.meta.glob<string>("./assets/*.yaml", {
  eager: true,
  query: "?raw",
  import: "default",
});

// The checked-in YAML files are immutable starter templates. Writes are kept in
// these maps for the lifetime of the MSW worker and never modify the templates.
const gameDocuments = new Map(
  Object.entries(games).map(([key, value]) => [
    key.replace("./games/", "").replace(/\.yaml$/, ""),
    value,
  ]),
);
const saveDocuments = new Map<string, unknown>();
const worldEditDocuments = new Map<string, unknown>();
const objectDefinitionDocuments = new Map<string, string>();
const voxelGridDocuments = new Map<
  string,
  { id: string; name: string; document: unknown }
>();

function yamlResponse(content: string | undefined, path: string): Response {
  if (content === undefined) {
    return HttpResponse.text(`Not found: ${path}`, { status: 404 });
  }
  return HttpResponse.text(content, {
    headers: { "Content-Type": "application/yaml; charset=utf-8" },
  });
}

export const handlers = [
  http.get("*/api/object-definitions", () =>
    HttpResponse.json(
      [...objectDefinitionDocuments].map(([id, content]) => {
        const name = /^name:\s*(.+)$/m.exec(content)?.[1]?.trim() ?? id;
        return { id, name };
      }),
    ),
  ),
  http.get("*/api/object-definitions/:objectId", ({ params }) => {
    const id = String(params.objectId);
    return yamlResponse(
      objectDefinitionDocuments.get(id),
      `./object-definitions/${id}.yaml`,
    );
  }),
  http.post("*/api/object-definitions", async ({ request }) => {
    const content = await request.text();
    if (!content.trim()) {
      return HttpResponse.json(
        { error: "Package YAML must not be empty" },
        { status: 400 },
      );
    }
    const kind = /^kind:\s*object-definition\s*$/m.test(content);
    const id = /^id:\s*([a-zA-Z0-9][a-zA-Z0-9._-]*)\s*$/m.exec(content)?.[1];
    const name = /^name:\s*.+$/m.test(content);
    const assembly = /^assembly:\s*$/m.test(content);
    if (!kind || !id || !name || !assembly) {
      return HttpResponse.json(
        { error: "Package YAML must declare kind, id, name, and assembly" },
        { status: 400 },
      );
    }
    objectDefinitionDocuments.set(id, content);
    return HttpResponse.json({ id, saved: true });
  }),
  http.get("*/api/voxel-grids", () =>
    HttpResponse.json(
      [...voxelGridDocuments.values()].map(({ id, name }) => ({ id, name })),
    ),
  ),
  http.post("*/api/voxel-grids", async ({ request }) => {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return HttpResponse.json(
        { error: "VoxelGrid data must be valid JSON" },
        { status: 400 },
      );
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return HttpResponse.json(
        { error: "A name and VoxelGrid document are required" },
        { status: 400 },
      );
    }
    const payload = body as Record<string, unknown>;
    if (
      typeof payload.name !== "string" ||
      !payload.name.trim() ||
      payload.name.trim().length > 80 ||
      !payload.document ||
      typeof payload.document !== "object" ||
      Array.isArray(payload.document)
    ) {
      return HttpResponse.json(
        { error: "A name and VoxelGrid document are required" },
        { status: 400 },
      );
    }
    const document = payload.document as {
      size?: { x?: unknown; y?: unknown; z?: unknown };
      materials?: unknown;
      voxels?: unknown;
    };
    const { size, materials, voxels } = document;
    if (
      !size ||
      ![size.x, size.y, size.z].every(
        (value) => Number.isSafeInteger(value) && Number(value) > 0,
      ) ||
      !Array.isArray(materials) ||
      !Array.isArray(voxels) ||
      voxels.length !== Number(size.x) * Number(size.y) * Number(size.z) ||
      !voxels.every(
        (value) => Number.isInteger(value) && value >= 0 && value <= 0xffff,
      )
    ) {
      return HttpResponse.json(
        { error: "Invalid VoxelGrid document" },
        { status: 400 },
      );
    }
    const name = (payload.name as string).trim();
    const baseId =
      name
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "voxel-grid";
    const existing = [...voxelGridDocuments.values()].find(
      (entry) => entry.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
    );
    let id = existing?.id ?? baseId;
    let suffix = 2;
    while (!existing && voxelGridDocuments.has(id))
      id = `${baseId}-${suffix++}`;
    voxelGridDocuments.set(id, { id, name, document });
    return HttpResponse.json({ id, name, saved: true });
  }),
  http.get("*/api/voxel-grids/:gridId", ({ params }) => {
    const saved = voxelGridDocuments.get(String(params.gridId));
    if (!saved) {
      return HttpResponse.json(
        { error: "VoxelGrid not found" },
        { status: 404 },
      );
    }
    return HttpResponse.json(saved);
  }),
  http.get("*/api/games/:gameId", ({ params }) => {
    const id = String(params.gameId);
    const content = gameDocuments.get(id);
    return yamlResponse(content, `./games/${id}.yaml`);
  }),
  http.post("*/api/games/:gameId", async ({ params, request }) => {
    const id = String(params.gameId);
    const content = await request.text();
    if (!content.trim()) {
      return HttpResponse.json(
        { error: "Game document must not be empty" },
        { status: 400 },
      );
    }
    if (!/^kind:\s*game\s*$/m.test(content) || !/^id:\s*.+$/m.test(content)) {
      return HttpResponse.json(
        { error: "Game document must declare kind: game and an id" },
        { status: 400 },
      );
    }
    gameDocuments.set(id, content);
    return HttpResponse.json({ id, saved: true });
  }),
  http.get("*/api/games/:gameId/world-edits", ({ params }) => {
    const id = String(params.gameId);
    return HttpResponse.json(
      worldEditDocuments.get(id) ?? {
        version: 1,
        placements: [],
        removals: [],
      },
    );
  }),
  http.post("*/api/games/:gameId/world-edits", async ({ params, request }) => {
    const id = String(params.gameId);
    let document: unknown;
    try {
      document = await request.json();
    } catch {
      return HttpResponse.json(
        { error: "World edits must be valid JSON" },
        { status: 400 },
      );
    }
    if (!isWorldEditDocument(document)) {
      return HttpResponse.json(
        { error: "Invalid world edit document" },
        { status: 400 },
      );
    }
    worldEditDocuments.set(id, document);
    return HttpResponse.json({ gameId: id, saved: true });
  }),
  http.get("*/api/games/:gameId/saves/:saveId", ({ params }) => {
    const key = `${String(params.gameId)}:${String(params.saveId)}`;
    if (!saveDocuments.has(key)) {
      return HttpResponse.json({ error: "Save not found" }, { status: 404 });
    }
    return HttpResponse.json(saveDocuments.get(key) as Record<string, unknown>);
  }),
  http.post(
    "*/api/games/:gameId/saves/:saveId",
    async ({ params, request }) => {
      const key = `${String(params.gameId)}:${String(params.saveId)}`;
      let document: unknown;
      try {
        document = await request.json();
      } catch {
        return HttpResponse.json(
          { error: "Save data must be valid JSON" },
          { status: 400 },
        );
      }
      if (
        !document ||
        typeof document !== "object" ||
        Array.isArray(document)
      ) {
        return HttpResponse.json(
          { error: "Save data must be an object" },
          { status: 400 },
        );
      }
      saveDocuments.set(key, document);
      return HttpResponse.json({
        gameId: params.gameId,
        saveId: params.saveId,
        saved: true,
      });
    },
  ),
  http.get("*/api/scenes/:sceneId", ({ params }) => {
    const key = `./scenes/${String(params.sceneId)}.yaml`;
    return yamlResponse(scenes[key], key);
  }),
  http.get("*/api/chunks/:chunkId", ({ params }) => {
    const key = `./chunks/${String(params.chunkId)}.yaml`;
    return yamlResponse(chunks[key], key);
  }),
  http.get("*/api/behaviors/:behaviorId", ({ params }) => {
    const key = `./behaviors/${String(params.behaviorId)}.yaml`;
    return yamlResponse(behaviors[key], key);
  }),
  http.get("*/api/characters/:characterId", ({ params }) => {
    const key = `./characters/${String(params.characterId)}.yaml`;
    return yamlResponse(characters[key], key);
  }),
  http.get("*/api/palettes/:paletteId", ({ params }) => {
    const key = `./palettes/${String(params.paletteId)}.yaml`;
    return yamlResponse(palettes[key], key);
  }),
  http.get("*/api/assets/:assetId", ({ params }) => {
    const key = `./assets/${String(params.assetId)}.yaml`;
    return yamlResponse(assets[key], key);
  }),
];
