import "./style.css";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { parse } from "yaml";
import {
  VoxelAssembly,
  VoxelGrid,
  VoxelGridPlacement,
  type Transform,
} from "@cubica/engine";
import { createThreeMesh } from "@cubica/renderer";

const GRID_SIZE = 16;
const palette = {
  grass: 1,
  dirt: 2,
  stone: 3,
  wood: 4,
  planks: 5,
  brick: 6,
  roof: 7,
  glass: 8,
  leaves: 9,
  sand: 10,
} as const;

const colors: Record<number, number> = {
  [palette.grass]: 0x78a957,
  [palette.dirt]: 0x80583d,
  [palette.stone]: 0x858b8d,
  [palette.wood]: 0x65452f,
  [palette.planks]: 0xb88755,
  [palette.brick]: 0xb9674e,
  [palette.roof]: 0x485d70,
  [palette.glass]: 0x9ed8dc,
  [palette.leaves]: 0x4f874d,
  [palette.sand]: 0xc7b47b,
};

const paletteLabels: Record<number, string> = {
  [palette.grass]: "Grass",
  [palette.dirt]: "Dirt",
  [palette.stone]: "Stone",
  [palette.wood]: "Dark timber",
  [palette.planks]: "Oak planks",
  [palette.brick]: "Brick",
  [palette.roof]: "Slate roof",
  [palette.glass]: "Glass",
  [palette.leaves]: "Leaves",
  [palette.sand]: "Sand",
};

type SceneConfig = {
  version: number;
  scene: {
    name: string;
    description: string;
    terrain: { chunks: number; seed: number };
    buildings: Array<{
      type: "cottage" | "workshop" | "tower";
      name: string;
      position: [number, number, number];
      rotation: number;
    }>;
  };
};

function grid(): VoxelGrid {
  return new VoxelGrid({ x: GRID_SIZE, y: GRID_SIZE, z: GRID_SIZE });
}

function box(
  target: VoxelGrid,
  from: [number, number, number],
  to: [number, number, number],
  material: number,
): void {
  for (let z = from[2]; z < to[2]; z += 1) {
    for (let y = from[1]; y < to[1]; y += 1) {
      for (let x = from[0]; x < to[0]; x += 1) target.set(x, y, z, material);
    }
  }
}

function transform(
  position: [number, number, number],
  rotation = 0,
): Transform {
  return {
    position: { x: position[0], y: position[1], z: position[2] },
    rotation: {
      x: 0,
      y: Math.sin(rotation / 2),
      z: 0,
      w: Math.cos(rotation / 2),
    },
    scale: { x: 1, y: 1, z: 1 },
  };
}

function addGrid(
  assembly: VoxelAssembly,
  voxelGrid: VoxelGrid,
  position: [number, number, number],
): void {
  assembly.add(new VoxelGridPlacement(voxelGrid, transform(position)));
}

function addSubAssembly(
  target: VoxelAssembly,
  source: VoxelAssembly,
  offset: [number, number, number],
): void {
  for (const placement of source.placementsView) {
    const local = placement.transform;
    target.add(
      new VoxelGridPlacement(placement.grid, {
        position: {
          x: local.position.x + offset[0],
          y: local.position.y + offset[1],
          z: local.position.z + offset[2],
        },
        rotation: local.rotation,
        scale: local.scale,
      }),
    );
  }
}

function makeTerrainChunk(
  seed: number,
  chunkX: number,
  chunkZ: number,
): VoxelAssembly {
  const assembly = new VoxelAssembly();
  const ground = grid();
  const random = (x: number, z: number) => {
    const value =
      Math.sin((x + seed * 13) * 12.9898 + (z - seed) * 78.233) * 43758.5453;
    return value - Math.floor(value);
  };
  for (let z = 0; z < GRID_SIZE; z += 1) {
    for (let x = 0; x < GRID_SIZE; x += 1) {
      const height =
        3 +
        Math.floor(random(x + chunkX * GRID_SIZE, z + chunkZ * GRID_SIZE) * 3);
      for (let y = 0; y < height; y += 1) {
        ground.set(
          x,
          y,
          z,
          y === height - 1
            ? palette.grass
            : y === 0
              ? palette.stone
              : palette.dirt,
        );
      }
    }
  }
  addGrid(assembly, ground, [0, 0, 0]);

  // A sandy footpath winds through the settlement.
  const path = grid();
  for (let z = 0; z < GRID_SIZE; z += 1) {
    const worldZ = chunkZ * GRID_SIZE + z;
    const center = 8 + Math.round(Math.sin(worldZ * 0.13) * 3);
    for (
      let x = Math.max(0, center - 1);
      x <= Math.min(15, center + 1);
      x += 1
    ) {
      const height =
        3 +
        Math.floor(random(x + chunkX * GRID_SIZE, z + chunkZ * GRID_SIZE) * 3);
      path.set(x, height, z, palette.sand);
    }
  }
  addGrid(assembly, path, [0, 0, 0]);
  return assembly;
}

function makeWall(
  material: number,
  face: "front" | "back" | "left" | "right",
  openings = false,
): VoxelGrid {
  const wall = grid();
  if (face === "front") box(wall, [1, 0, 0], [16, 10, 2], material);
  if (face === "back") box(wall, [1, 0, 14], [16, 10, 16], material);
  if (face === "left") box(wall, [0, 0, 2], [2, 10, 14], material);
  if (face === "right") box(wall, [14, 0, 2], [16, 10, 14], material);
  if (openings && face === "front") {
    box(wall, [6, 1, 0], [10, 7, 2], 0);
    box(wall, [3, 5, 0], [8, 8, 2], 0);
    box(wall, [10, 5, 0], [16, 8, 2], 0);
  }
  if (openings && face === "left") box(wall, [0, 5, 6], [2, 8, 11], 0);
  if (openings && face === "right") box(wall, [14, 5, 6], [16, 8, 11], 0);
  return wall;
}

function makeWindow(): VoxelAssembly {
  const assembly = new VoxelAssembly();
  const frame = grid();
  box(frame, [0, 0, 0], [5, 1, 2], palette.wood);
  box(frame, [0, 5, 0], [5, 6, 2], palette.wood);
  box(frame, [0, 1, 0], [1, 5, 2], palette.wood);
  box(frame, [4, 1, 0], [5, 5, 2], palette.wood);
  box(frame, [2, 1, 0], [3, 5, 2], palette.wood);
  const pane = grid();
  box(pane, [1, 1, 1], [4, 5, 2], palette.glass);
  addGrid(assembly, frame, [0, 0, 0]);
  addGrid(assembly, pane, [0, 0, 0]);
  return assembly;
}

function makeSideWindow(): VoxelAssembly {
  const assembly = new VoxelAssembly();
  const frame = grid();
  box(frame, [0, 0, 0], [2, 1, 5], palette.wood);
  box(frame, [0, 5, 0], [2, 6, 5], palette.wood);
  box(frame, [0, 1, 0], [2, 5, 1], palette.wood);
  box(frame, [0, 1, 4], [2, 5, 5], palette.wood);
  box(frame, [0, 1, 2], [2, 5, 3], palette.wood);
  const pane = grid();
  box(pane, [0, 1, 1], [1, 5, 4], palette.glass);
  addGrid(assembly, frame, [0, 0, 0]);
  addGrid(assembly, pane, [0, 0, 0]);
  return assembly;
}

function makeDoor(): VoxelAssembly {
  const assembly = new VoxelAssembly();
  const door = grid();
  box(door, [0, 0, 0], [4, 7, 2], palette.planks);
  box(door, [3, 3, 0], [4, 4, 1], palette.sand);
  addGrid(assembly, door, [0, 0, 0]);
  return assembly;
}

function makeRoof(): VoxelGrid {
  const roof = grid();
  for (let layer = 0; layer < 5; layer += 1) {
    box(roof, [layer, 0, layer], [16 - layer, 2, 16 - layer], palette.roof);
  }
  return roof;
}

function makeBuilding(type: "cottage" | "workshop" | "tower"): VoxelAssembly {
  const assembly = new VoxelAssembly();
  const foundation = grid();
  box(foundation, [1, 0, 1], [15, 2, 15], palette.stone);
  addGrid(assembly, foundation, [0, 0, 0]);

  if (type === "tower") {
    const shaft = grid();
    box(shaft, [3, 0, 3], [13, 15, 13], palette.wood);
    box(shaft, [4, 1, 4], [12, 15, 12], 0);
    box(shaft, [3, 3, 3], [13, 4, 13], palette.planks);
    box(shaft, [3, 8, 3], [13, 9, 13], palette.planks);
    box(shaft, [6, 5, 2], [10, 8, 4], palette.glass);
    addGrid(assembly, shaft, [0, 2, 0]);
    const cap = makeRoof();
    addGrid(assembly, cap, [0, 15, 0]);
    return assembly;
  }

  const wallMaterial = type === "workshop" ? palette.brick : palette.planks;
  addGrid(assembly, makeWall(wallMaterial, "front", true), [0, 2, 0]);
  addGrid(assembly, makeWall(wallMaterial, "back"), [0, 2, 0]);
  addGrid(assembly, makeWall(wallMaterial, "left", true), [0, 2, 0]);
  addGrid(assembly, makeWall(wallMaterial, "right", true), [0, 2, 0]);
  addSubAssembly(assembly, makeDoor(), [6, 2, -0.5]);
  addSubAssembly(assembly, makeWindow(), [3, 7, -0.5]);
  addSubAssembly(assembly, makeWindow(), [10, 7, -0.5]);
  addSubAssembly(assembly, makeSideWindow(), [-0.5, 7, 5.5]);
  addSubAssembly(assembly, makeSideWindow(), [14.5, 7, 5.5]);

  const roof = makeRoof();
  addGrid(assembly, roof, [0, 12, 0]);
  const chimney = grid();
  box(chimney, [6, 0, 6], [10, 8, 10], palette.brick);
  box(chimney, [7, 0, 7], [9, 8, 9], 0);
  addGrid(assembly, chimney, [0, 12, 10]);

  if (type === "workshop") {
    const awning = grid();
    box(awning, [1, 0, 1], [15, 2, 8], palette.roof);
    addGrid(assembly, awning, [0, 8, -5]);
    const post = grid();
    box(post, [7, 0, 7], [9, 8, 9], palette.wood);
    addGrid(assembly, post, [0, 0, -5]);
  }
  return assembly;
}

function materialForId(id: number): THREE.Material {
  return new THREE.MeshStandardMaterial({
    color: colors[id] ?? 0xff00ff,
    roughness: id === palette.glass ? 0.25 : 0.88,
    metalness: 0,
    transparent: id === palette.glass,
    opacity: id === palette.glass ? 0.72 : 1,
  });
}

function addAssembly(
  parent: THREE.Group,
  assembly: VoxelAssembly,
  position: [number, number, number],
  rotation = 0,
): void {
  const mesh = createThreeMesh(assembly.build(), materialForId);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.position.set(...position);
  mesh.rotation.y = rotation * (Math.PI / 2);
  parent.add(mesh);
}

function addTree(parent: THREE.Group, x: number, z: number, height = 7): void {
  const trunk = grid();
  box(trunk, [6, 0, 6], [10, height, 10], palette.wood);
  const crown = grid();
  box(crown, [2, 5, 2], [14, 13, 14], palette.leaves);
  box(crown, [4, 3, 4], [12, 15, 12], palette.leaves);
  const tree = new VoxelAssembly();
  addGrid(tree, trunk, [0, 0, 0]);
  addGrid(tree, crown, [0, 0, 0]);
  addAssembly(parent, tree, [x, 2, z]);
}

async function main(): Promise<void> {
  const viewport = document.querySelector<HTMLElement>("#viewport");
  const status = document.querySelector<HTMLElement>("#engine-status");
  const worldStatus = document.querySelector<HTMLElement>("#world-status");
  const loading = document.querySelector<HTMLElement>("#loading-message");
  if (!viewport || !status || !worldStatus || !loading)
    throw new Error("Demo UI is incomplete");

  const response = await fetch(
    `${import.meta.env.BASE_URL}assets/scenes/starter-scene.yaml`,
  );
  if (!response.ok)
    throw new Error(`Could not load scene asset (${response.status})`);
  const config = parse(await response.text()) as SceneConfig;
  if (config.version !== 1)
    throw new Error(`Unsupported scene version: ${config.version}`);
  document.querySelector("#scene-name")!.textContent = config.scene.name;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xa9c9d0);
  scene.fog = new THREE.Fog(0xa9c9d0, 65, 145);
  const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 240);
  camera.position.set(52, 48, 66);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  viewport.append(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(24, 3, 24);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.48;
  controls.minDistance = 18;
  controls.maxDistance = 115;

  scene.add(new THREE.HemisphereLight(0xe8f5ff, 0x65734c, 2.0));
  const sunlight = new THREE.DirectionalLight(0xfff0d8, 3.0);
  sunlight.position.set(-35, 65, 28);
  sunlight.castShadow = true;
  sunlight.shadow.mapSize.set(2048, 2048);
  sunlight.shadow.camera.left = -75;
  sunlight.shadow.camera.right = 75;
  sunlight.shadow.camera.top = 75;
  sunlight.shadow.camera.bottom = -75;
  scene.add(sunlight);

  const world = new THREE.Group();
  scene.add(world);
  for (let z = 0; z < config.scene.terrain.chunks; z += 1) {
    for (let x = 0; x < config.scene.terrain.chunks; x += 1) {
      addAssembly(world, makeTerrainChunk(config.scene.terrain.seed, x, z), [
        x * GRID_SIZE,
        0,
        z * GRID_SIZE,
      ]);
    }
  }

  for (const building of config.scene.buildings) {
    addAssembly(
      world,
      makeBuilding(building.type),
      building.position,
      building.rotation,
    );
  }

  addTree(world, 4, 27, 8);
  addTree(world, 38, 7, 9);
  addTree(world, 42, 39, 8);
  addTree(world, 2, 45, 7);

  const groundPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(180, 180),
    new THREE.MeshStandardMaterial({ color: 0x8da77a, roughness: 1 }),
  );
  groundPlane.rotation.x = -Math.PI / 2;
  groundPlane.position.set(24, -0.12, 24);
  groundPlane.receiveShadow = true;
  scene.add(groundPlane);

  const resize = () => {
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(viewport);
  resize();

  document
    .querySelector<HTMLButtonElement>("#reset-camera")
    ?.addEventListener("click", () => {
      camera.position.set(52, 48, 66);
      controls.target.set(24, 3, 24);
      controls.update();
    });
  let wireframe = false;
  document
    .querySelector<HTMLButtonElement>("#toggle-wireframe")
    ?.addEventListener("click", (event) => {
      wireframe = !wireframe;
      world.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          const materials = Array.isArray(object.material)
            ? object.material
            : [object.material];
          for (const material of materials) material.wireframe = wireframe;
        }
      });
      (event.currentTarget as HTMLButtonElement).textContent = wireframe
        ? "Solid view"
        : "Wireframe";
    });

  const paletteElement = document.querySelector<HTMLElement>("#palette");
  if (paletteElement) {
    paletteElement.innerHTML = Object.entries(palette)
      .map(
        ([name, id]) =>
          `<span class="palette-item"><i style="--swatch: #${colors[id]!.toString(16).padStart(6, "0")}"></i>${paletteLabels[id]}</span>`,
      )
      .join("");
  }

  loading.remove();
  status.textContent = "Engine ready";
  worldStatus.textContent = `${config.scene.terrain.chunks ** 2} terrain chunks · ${config.scene.buildings.length} buildings · ${world.children.length} meshes`;
  const animate = () => {
    controls.update();
    renderer.render(scene, camera);
    requestAnimationFrame(animate);
  };
  animate();
}

main().catch((error: unknown) => {
  const status = document.querySelector<HTMLElement>("#engine-status");
  const loading = document.querySelector<HTMLElement>("#loading-message");
  if (status) status.textContent = "Scene failed";
  if (loading)
    loading.textContent =
      error instanceof Error ? error.message : String(error);
  console.error(error);
});
