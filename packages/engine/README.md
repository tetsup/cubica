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
`WORLD_UP` exports the canonical up direction for rendering integrations.

## Characters and motion clips

`SceneLoader.loadCharacter()` loads a version-1 `kind: character` YAML document and its referenced voxel assets. Skeleton nodes use parent-relative positions and Euler rotations (degrees); optional `assetOffset` positions each node's voxel part relative to its joint. Motion clips target any node's `position` or `rotation`, interpolate YAML keyframes, and can activate continuously or while moving. `playback: movement` advances the clip from travelled distance, while `playback: time` advances it from elapsed seconds. `CharacterAnimationPlayer` evaluates clip poses independently of rendering and character world movement.
