# Cubica Demo

The browser demo loads a scene through an HTTP API intercepted by Mock Service
Worker (MSW). The demo's mock API returns YAML documents, while the engine only
knows how to fetch and deserialize scene and voxel asset documents.

## Data flow

1. `GET {base}/api/scenes/meadow-village` returns the scene YAML. It contains fixed
   placements under `space.objects` and camera settings, plus references
   to object assets.
2. `GET {base}/api/assets/{asset-id}` returns an individual voxel-grid or
   voxel-assembly YAML document. Assembly documents can reference other assets,
   allowing windows, doors, trees, and building parts to be reused.
3. `SceneLoader` in `@cubica/engine` asynchronously fetches the scene and its
   referenced assets, caches repeated asset requests, and builds `Space`,
   `ObjectInstance`, `ObjectDefinition`, `Rig`, `Part`, `VoxelAssembly`, and
   `VoxelGrid` instances.
4. The demo passes the loaded model to `@cubica/renderer` and Three.js.

MSW handlers and their YAML fixtures live under `src/mocks`. They are only the
API provider for this demo; the engine has no MSW dependency. The same loader
can use a real HTTP API by changing the scene URL or supplying another fetcher.

## Scene and asset format

- Scene YAML: version, name, camera projection/pose, and ordered
  `space.objects` entries with relative asset URL and position/rotation/scale.
- Voxel-grid YAML: dimensions and material cuboids. Cuboid `from` coordinates
  are inclusive and `to` coordinates are exclusive.
- Voxel-assembly YAML: ordered references to grid or assembly assets with local
  transforms. Nested assemblies are flattened into grid placements when loaded.
- The current format is intentionally small and versioned; it is not yet a
  general-purpose editor serialization format.

All reusable voxel grids in the sample scene are 16 × 16 × 16. The village has
nine terrain tiles, a winding sand path, three buildings, and four trees.

## Development

From the repository root:

- `pnpm --filter @cubica/demo dev` — start the local development server.
- `pnpm --filter @cubica/demo build` — type-check and build the static site.
- `pnpm --filter @cubica/demo preview` — preview the production site.

Drag to orbit, use the wheel to zoom, and right-drag to pan. The toolbar resets
the camera or toggles wireframe rendering.

## GitHub Pages

The MSW worker script is served from the Vite base path, so the mock API also
works in the GitHub Pages deployment. The deployment workflow builds
`packages/demo/dist` on pushes to `main`.

## Coordinate system

The engine and demo use a right-handed Z-up coordinate system: X and Y are
horizontal axes, and positive Z is height. Scene camera positions, targets,
object transforms, and voxel-grid coordinates follow this convention.
