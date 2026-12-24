# @cubica/engine

Core Cubica domain model and renderer-independent engine functionality. It is
independent of editor UI and rendering applications.

`VoxelGrid.build()` performs greedy meshing within one grid and returns typed
arrays for positions, normals, material IDs, and triangle indices.
`VoxelAssembly.build()` builds each placement's grid, applies its local transform,
and merges the resulting arrays into one mesh. It intentionally does not remove
internal faces or merge geometry across separate placements.
