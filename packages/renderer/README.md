# @cubica/renderer

Three.js adapter for displaying geometry built by `@cubica/engine`. The engine
produces renderer-independent typed-array meshes; this package converts them to
indexed Three.js `BufferGeometry` and creates material groups by voxel material ID.

```ts
import { VoxelAssembly, VoxelGrid, VoxelGridPlacement } from "@cubica/engine";
import { createThreeMesh } from "@cubica/renderer";
import { MeshStandardMaterial, Scene } from "three";

const grid = new VoxelGrid({ x: 2, y: 2, z: 2 });
grid.fill(1);
const assembly = new VoxelAssembly();
assembly.add(new VoxelGridPlacement(grid));
const mesh = createThreeMesh(
  assembly.build(),
  (materialId) => new MeshStandardMaterial({ color: materialId }),
);
const scene = new Scene();
scene.add(mesh);
```

The caller owns the Three.js scene, camera, WebGL renderer, and disposal of the
created geometry and materials. The adapter does not start a render loop.
