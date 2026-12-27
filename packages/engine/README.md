# @cubica/engine

Core Cubica domain model and renderer-independent engine functionality. It is
independent of editor UI and rendering applications.

`VoxelGrid.build()` performs greedy meshing within one grid and returns typed
arrays for positions, normals, material IDs, and triangle indices.
`VoxelAssembly.build()` builds each placement's grid, applies its local transform,
and merges the resulting arrays into one mesh. It intentionally does not remove
internal faces or merge geometry across separate placements.

`SceneLoader` fetches versioned YAML scene documents and recursively fetches
referenced voxel-grid and voxel-assembly assets. It builds a `Space` containing
objects grouped into horizontal `Chunk`s and vertical `Section`s. `loadChunk()`
can load one chunk document independently; `Space.addChunk()` and
`Space.removeChunk()` provide chunk-level residency management. `Section.build()`
builds render items independently for each section. Each object belongs to the
chunk and section containing its anchor position; geometry is not split when it
extends beyond those bounds. Repeated asset URLs are fetched once per
loader instance; the loader accepts a fetch function for alternate transports
and tests. The engine does not depend on MSW or a particular API provider.

Scene YAML can contain legacy `space.objects` placements or a `space.chunks`
manifest. Each referenced chunk is a separate `kind: world-chunk` YAML document
with integer `coordinates: [chunkX, chunkY]` and its own object placements.
Chunk files reference reusable grid and assembly assets. The default horizontal
chunk size is 32 × 32 blocks; each chunk is divided into 16-block-high sections.

## Coordinate system

The engine uses a right-handed Z-up coordinate system. X and Y span the
horizontal plane, and positive Z is height. Voxel-grid coordinates, placement
transforms, object transforms, and scene camera coordinates use this convention.
`WORLD_UP` exports the canonical up direction for rendering integrations. World
angles are degrees measured counterclockwise from +X (+X = 0°, +Y = 90°).
Character facing and camera heading use this same convention. Three.js rotations
are converted to radians at the renderer boundary. Character models whose local
forward axis is +Y are mounted below a visual pivot with a fixed -90° Z rotation,
so the character root rotation remains the world-facing angle. The player spawn
`rotation` in a game manifest is also a world angle in degrees.

## Characters and motion clips

`SceneLoader.loadCharacter()` loads a version-1 `kind: character` YAML document and its referenced voxel assets. Skeleton nodes use parent-relative positions and Euler rotations (degrees); optional `assetOffset` positions each node's voxel part relative to its joint. Motion clips target any node's `position` or `rotation`, interpolate YAML keyframes, and can activate continuously or while moving. `playback: movement` advances the clip from travelled distance, while `playback: time` advances it from elapsed seconds. `CharacterAnimationPlayer` evaluates clip poses independently of rendering and character world movement.

## Behavior runtime

`SceneLoader.loadGame()` loads the player's version-1 `kind: behavior` YAML
program alongside the character, plus named input controls from the game
manifest. `BehaviorRuntime` owns per-character variables and evaluates the
program's `on: tick` function each frame. The initial instruction set supports
`set`, arithmetic expressions (`sum`, `subtract`, `multiply`), named `input`
references, `if`, `move`, `jump`, control visibility, and `yield`.

The engine supplies read-only context values such as `camera_direction`,
`joystick_direction`, `joystick_velocity`, `jump_pressed`, and `delta_time`.
Scripts calculate movement using ordinary expressions and publish it through
`move`; input devices themselves are declared in the game manifest by name,
type, screen, and normalized position. A script can read a named device's
properties and change its visibility without knowing its UI implementation.
The player example is stored in `packages/demo/src/mocks/behaviors/player.yaml`.

## Object and Part data definitions

The exported `*Document` types describe the YAML data model for Object
assets. Existing `voxel-grid` and `voxel-assembly` assets remain supported
unchanged. `SceneLoader` also accepts `kind: object-definition` assets directly
from scene and chunk placements. Each named Assembly part is loaded into the
same `ObjectInstance` as a named runtime `Part`; its local transform and
self-contained voxel grid are preserved.

- `PartDefinitionDocument` is a standalone `kind: object-part` document. It
  owns its complete `VoxelGridDocument`, including its grid-local material
  palette. It never refers to another Part asset.
- `AssemblyDefinition` stores named `parts` and `joints` as mappings. Each
  Assembly part embeds its complete grid data. Importing a saved Part into an
  Assembly therefore means copying its data, not keeping a live reference.
- `VoxelMaterialDefinition` describes opaque or transparent rendering and may
  add self-emission. Emission affects the voxel's own appearance; it does not
  imply light propagation. A light that illuminates nearby geometry is a
  separate Object component.
- `ObjectDefinitionDocument` combines optional collision, Assembly, properties,
  per-instance state declarations, components, methods, events, scripts, and
  named motions. Part and Joint mapping keys are the identifiers used by
  scripts and motion tracks.
- `ObjectInstanceDocument` distinguishes initial grid placement from free
  world placement. Both become ordinary world transforms at runtime; this
  placement mode does not prohibit later scripted movement.
- `SpaceDefinitionDocument` and `SpaceSaveDataDocument` separate authored
  placements from per-instance runtime state. `GameDefinitionDocument` and
  `GameSaveDataDocument` provide the top-level game and save manifests.

Grid-local material palettes are retained by `VoxelGrid`, carried through
meshing, and passed to the renderer. When multiple palette-bearing grids are
merged into one `VoxelAssembly` mesh, local material IDs are remapped so
identically numbered materials from different grids do not collide. The demo
renderer maps `render.mode`, `opacity`, and `emission` to Three.js materials.
Self-emission changes the voxel's appearance only; it does not illuminate
nearby geometry or create a bloom halo.

This is an initial runtime slice, not full Object execution support. Collision
metadata, Object state, components, methods, events, scripts, Motion tracks,
and Assembly joint behavior are represented by document types but are not yet
executed by the runtime. Standalone `PartDefinitionDocument` files are data
contracts for the editor/library workflow; the scene loader currently loads
the inline grids embedded in an Object's Assembly.

A standalone Part stores its own grid and palette:

```yaml
version: 1
kind: object-part
id: neon-panel
name: Neon panel
origin: [0, 0, 0]
grid:
  size: [1, 1, 2]
  materials:
    - id: 1
      name: cyan-glow
      render:
        mode: transparent
        color: "#80dfff"
        opacity: 0.35
        emission:
          color: "#40cfff"
          intensity: 2.0
  boxes:
    - from: [0, 0, 0]
      to: [1, 1, 2]
      material: 1
```

An Object embeds its Assembly parts directly. The mapping keys (`panel` and
`hinge` below) are the identifiers used by Script and Motion definitions:

```yaml
version: 1
kind: object-definition
id: neon-door
name: Neon door
assembly:
  parts:
    frame:
      origin: [0, 0, 0]
      grid: { size: [1, 1, 2], materials: [], boxes: [] }
    panel:
      origin: [0, 0, 0]
      grid: { size: [1, 1, 2], materials: [], boxes: [] }
  joints:
    hinge:
      type: revolute
      parent: frame
      child: panel
      anchor: [0, 0, 0]
      axis: [0, 0, 1]
      limits: [0, 90]
states:
  opened:
    type: boolean
    initial: false
methods:
  check: {}
scripts:
  methods:
    check:
      - setState:
          name: opened
          value: { not: { state: opened } }
      - if:
          condition: { state: opened }
          then:
            - setJoint: { joint: hinge, value: 90 }
          else:
            - setJoint: { joint: hinge, value: 0 }
```
