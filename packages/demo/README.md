# Cubica Demo

The browser demo loads a scene through an HTTP API intercepted by Mock Service
Worker (MSW). The demo's mock API returns YAML documents, while the engine only
knows how to fetch and deserialize scene and voxel asset documents.

## Data flow

1. `GET {base}/api/scenes/meadow-village` returns the scene manifest and camera
   settings. The manifest references four independent files under `space.chunks`.
2. `GET {base}/api/chunks/{chunk-id}` returns one `world-chunk` YAML document
   containing the placements anchored to that horizontal region.
3. `GET {base}/api/assets/{asset-id}` returns an individual voxel-grid or
   voxel-assembly YAML document. Assembly documents can reference other assets,
   allowing windows, doors, trees, and building parts to be reused.
4. `SceneLoader` in `@cubica/engine` asynchronously fetches the manifest, its
   chunk files, and referenced assets, caching repeated asset requests.
5. The demo asks each loaded `Section` to build its render items and passes those
   items to `@cubica/renderer` and Three.js.

MSW handlers and their YAML fixtures live under `src/mocks`. They are only the
API provider for this demo; the engine has no MSW dependency. The same loader
can use a real HTTP API by changing the scene URL or supplying another fetcher.

## Scene and asset format

- Scene YAML: version, name, camera projection/pose, and a `space.chunks` list
  of relative chunk-document URLs. Legacy `space.objects` is also supported.
- Chunk YAML: `kind: world-chunk`, integer horizontal coordinates, and object
  placements. Each object is assigned to the chunk and section containing its
  anchor position; a large object is not split at chunk or section boundaries.
- Default world partition: 32 × 32 blocks per horizontal chunk and 16 blocks
  per vertical section. These dimensions are engine configuration, not voxel-grid
  dimensions.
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

## Character demo

The demo loads the articulated human from `src/mocks/characters/human.yaml`. Its skeleton nodes define parent-relative joint positions and optional voxel part assets; motion clips define position/rotation keyframes in degrees and world units. The walk clip is movement-driven, so its cycle advances by distance travelled rather than wall-clock time.

Use **WASD**, the **arrow keys**, or the on-screen joystick to move the character across the world. These inputs are interpreted by the player behavior script relative to the camera heading; the resulting character facing angle follows the world-angle convention (+X is 0°, counterclockwise is positive). The character has a 1 × 1 × 2 block collision body; every non-empty voxel cell is solid, and movement stops before entering an occupied cell. A single step up or down of up to 0.5 world units is allowed when the character has headroom. Press **Space** or the on-screen **Jump** button to jump; the default jump height is 1.1 blocks and can be changed in the character physics settings. Gravity, floor landing, and ceiling collision are handled with swept vertical checks. Falling speed is capped at 20 blocks per second by default. If the character falls below Z=0, it is restored to its most recent grounded position and facing direction. The head collision height has a 0.3-block downward tolerance so a falling character can fit through a two-block-high opening despite small fractional-position offsets. Collision shapes are generated from the loaded voxel placements, including their object and assembly transforms. Dynamic collision updates are not implemented yet.

### Game settings and HUD

The game manifest can declare its initial `defaultMode` (`edit` or `game`), a
`view.default` camera mode, and independent view permissions for `overview`,
`third-person`, and `first-person`. It can also declare independent editing
permissions for Ray placement, 1D/2D/3D region placement, hollow placement,
Flood Fill, removal, and replacement. When omitted, the mode defaults to
`game`, all views are permitted with `overview` as the default, and editing
operations are denied. Edit mode bypasses these game-mode permissions; game
mode enforces them. The demo HUD displays the active mode and view, and exposes
an editing status panel while in Edit mode.

### Player behavior and controls

`src/mocks/games/meadow-village.yaml` declares the `move` joystick and `jump`
button, including their screen name and normalized position. The separate
`src/mocks/behaviors/player.yaml` program uses the engine-provided camera and
joystick context variables to calculate direction and speed, then reads the
named `jump` control. Its `control` instruction can show or hide a named control.
The demo currently renders the `gameplay` screen; the manifest format carries a
screen name so additional screens can be introduced independently.

### Game data and save data

The demo keeps the starter game YAML under `src/mocks/games` as an immutable
initial template. The Meadow Village demo defaults to Edit mode and the overview camera. `GET /api/games/{game-id}` reads the current game document;
`POST` to the same endpoint replaces its in-memory editable copy. The template
is not modified. The mock implementation also provides
`GET`/`POST /api/games/{game-id}/saves/{save-id}` for independent save slots.

Game data describes the authored game: manifest, world definition, entity
spawns, assets, and behavior definitions. Save data describes one playthrough:
world block changes, player and mob state, inventory/health, progress variables,
and elapsed play time. The demo initializes a missing default save from the
manifest and restores saved player and mob positions. The Save progress action
writes the current entity positions and play time to the save API.

The Edit/Game toggle now pauses simulation and hides gameplay entities and
controls in Edit mode; the shared camera remains independent of the player.
Game mode resumes the existing runtime state. MSW stores POST results in
memory only, so they survive mode changes and API requests during the current
page session, but are reset by a page reload. The API shape is intended to be
replaceable by a persistent backend. Actual world editing tools, serialization
of edited scene/chunk documents through the editor UI, and script access to
shared progress variables are not implemented yet; the API and save-data model
provide the persistence boundary for those next steps.

### Touch-first world editing

The demo starts in Edit mode with the overview camera. In the viewport, tap a
visible surface to cast a selection ray from the camera through the tapped
screen position. The adjacent unit voxel is shown as a wireframe preview; the
ray is also drawn to make the target clear. Select a material in the horizontal
palette, then tap Place to add one block. Press and hold Place to build a
straight line of blocks outward from the selected face; releasing the button
stops immediately. The selected face normal determines the build direction,
and placement stops at an already occupied cell. Dragging still belongs to the
shared camera controls, so a short tap selects while a drag orbits/pans the
view. The same pointer interaction works with a mouse. Toggle Erase mode to
swipe the beam across the world; it removes the voxel under the beam regardless
of whether it came from the starter YAML or was added in the editor. Pointer
movement is sampled along the swipe so fast strokes are less likely to skip
narrow blocks. Camera orbit is suspended during an erase stroke and resumes
when the pointer is released. Removed starter voxels are persisted as world-cell
coordinates in the world-edit document and applied again when the game loads.

Added voxel placements are stored in a separate game-owned world-edit document
at `GET/POST /api/games/{game-id}/world-edits`. This is distinct from save data:
these edits are part of the authored game and remain visible in Game mode,
whereas runtime changes belong in save slots. The MSW endpoint is in-memory
only. The current editor supports single and held continuous placement of unit
blocks, swipe erasing of both starter and editor-placed voxels, and live
collision updates. Region tools, flood fill, conflict handling, chunk YAML
serialization, and persistent storage are not implemented yet.

### VoxelGrid asset editor

The **VoxelGrid Editor** toolbar action opens a standalone 16 × 16 × 16 asset
editor. Shape mode starts with a one-voxel-thick hollow cuboid; its dimensions
and origin can be changed, and additional solid cuboids can be added or cut
away. Surface mode provides a continuous brush, a same-material flood fill on
the selected face plane, multi-cell selection, and an in-editor copy/paste
clipboard. The brush interpolates between pointer samples so quick drags do not
leave gaps. While any surface tool is active, pointer movement is reserved for
editing and does not orbit the camera; camera orbit remains available in Shape
mode. Surface painting uses an editable 16-by-2 color palette by default, with
an Add action for additional entries. Each palette entry stores its color,
opacity, and emission setting; editing an entry updates every voxel already
using that material ID. One material is shared by all six directions of each
voxel. The preview rebuilds its cached mesh after
edits and exports the resulting grid document as YAML for use in an object
asset. Opaque-to-opaque internal faces are culled; boundaries involving
transparent materials retain both sides so geometry behind glass remains
visible.
