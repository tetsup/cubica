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
object instances and their root parts. Repeated asset URLs are fetched once per
loader instance; the loader accepts a fetch function for alternate transports
and tests. The engine does not depend on MSW or a particular API provider.

The current YAML format supports scene camera settings, ordered fixed object
placements, grid dimensions with material cuboids, and nested assembly asset
references with local transforms.
