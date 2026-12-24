# Cubica

Cubica is organized as a pnpm workspace so the engine and editor can be developed,
tested, and versioned as separate packages within one repository.

## Workspace layout

- `packages/engine` — engine domain model and runtime functionality.
- `packages/editor` — editor package; depends on the engine through `workspace:*`.
- `packages/renderer` — Three.js adapter for rendering built voxel meshes.
- `packages/demo` — browser voxel scene demo, MSW-backed YAML API fixtures, and GitHub Pages build.

## Development

Run these commands from the repository root:

- `pnpm install` — install workspace dependencies.
- `pnpm test` — run tests in all packages that define a test script.
- `pnpm typecheck` — type-check all packages that define a typecheck script.
- `pnpm format` — format the repository with Prettier.
- `pnpm format:check` — verify formatting.
- `pnpm demo:dev` — start the demo app locally.
- `pnpm demo:build` — type-check and build the demo app.
