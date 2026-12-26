import { http, HttpResponse } from "msw";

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
const assets = import.meta.glob<string>("./assets/*.yaml", {
  eager: true,
  query: "?raw",
  import: "default",
});

function yamlResponse(content: string | undefined, path: string): Response {
  if (content === undefined) {
    return HttpResponse.text(`Not found: ${path}`, { status: 404 });
  }
  return HttpResponse.text(content, {
    headers: { "Content-Type": "application/yaml; charset=utf-8" },
  });
}

export const handlers = [
  http.get("*/api/games/:gameId", ({ params }) => {
    const key = `./games/${String(params.gameId)}.yaml`;
    return yamlResponse(games[key], key);
  }),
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
  http.get("*/api/assets/:assetId", ({ params }) => {
    const key = `./assets/${String(params.assetId)}.yaml`;
    return yamlResponse(assets[key], key);
  }),
];
