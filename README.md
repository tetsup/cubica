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

## Game manifests and behavior scripts

A game manifest can define fixed mob instances under `mobs`. Each instance points to
its character and behavior documents and owns an independent behavior runtime and
action queue. Player input and mob AI both produce the same resolved low-level
move/jump actions; the frame loop only executes those actions. The same behavior
document can therefore be reused by multiple instances without sharing their
variables or scheduling state.

```yaml
mobs:
  - id: rabbit-1
    character: ../characters/rabbit
    behavior: ../behaviors/rabbit
    spawn:
      position: [18, -26, 3]
      rotation: 0
```

World-scoped programs can be registered separately under `scripts` with
`target: world`. Behavior functions run on `tick`; an optional `interval` schedules
that function independently of the render frame rate. Intervals can be phase-shifted
per runtime instance to avoid synchronizing every mob's decisions. Behavior
expressions support arithmetic, comparisons, random ranges, named control inputs,
and world sensors. `enqueue` resolves expressions immediately and emits FIFO-ready
low-level move or jump actions; the character action queue does not retain script
variables or expressions.
