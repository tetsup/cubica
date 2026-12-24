# Cubica Demo

The demo is a browser-based voxel scene built with the workspace engine and
Three.js renderer. It loads `public/assets/scenes/starter-scene.yaml`, creates
16 × 16 × 16 `VoxelGrid` assets, combines building components with
`VoxelAssembly`, and renders the resulting meshes in an interactive viewport.

## Scene contents

- A 3 × 3 field of terrain chunks with varied grass, dirt, and stone layers.
- A winding sand path, trees, and a small group of buildings.
- Cottage, workshop, and watchtower structures. Walls, foundations, roofs,
  windows, doors, and other details are assembled from independent voxel grids.
- A shared material palette for grass, dirt, stone, timber, planks, brick,
  slate, glass, leaves, and sand.

The YAML scene asset selects terrain settings and building placements. The demo
currently owns the procedural voxel asset definitions; this file is a small
scene configuration, not yet a general-purpose serialized engine format.

## Development

From the repository root:

- `pnpm --filter @cubica/demo dev` — start the local development server.
- `pnpm --filter @cubica/demo build` — type-check and build the static site.
- `pnpm --filter @cubica/demo preview` — preview the production build.

Drag to orbit, use the wheel to zoom, and right-drag to pan. The toolbar resets
the camera or toggles wireframe rendering.

## GitHub Pages

The `Deploy demo to GitHub Pages` workflow builds this package when changes are
pushed to `main` and deploys `packages/demo/dist`. The Vite base path is set to
`/cubica/` in GitHub Actions for the repository Pages URL.
