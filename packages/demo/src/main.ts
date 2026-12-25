import "./style.css";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { SceneLoader, WORLD_UP } from "@cubica/engine";
import { createThreeMesh } from "@cubica/renderer";
import { worker } from "./mocks/browser";

const colors: Record<number, number> = {
  1: 0x78a957,
  2: 0x80583d,
  3: 0x858b8d,
  4: 0x65452f,
  5: 0xb88755,
  6: 0xb9674e,
  7: 0x485d70,
  8: 0x9ed8dc,
  9: 0x4f874d,
  10: 0xc7b47b,
};

const paletteLabels: Record<number, string> = {
  1: "Grass",
  2: "Dirt",
  3: "Stone",
  4: "Dark timber",
  5: "Oak planks",
  6: "Brick",
  7: "Slate roof",
  8: "Glass",
  9: "Leaves",
  10: "Sand",
};

function materialForId(id: number): THREE.Material {
  return new THREE.MeshStandardMaterial({
    color: colors[id] ?? 0xff00ff,
    roughness: id === 8 ? 0.25 : 0.88,
    metalness: 0,
    transparent: id === 8,
    opacity: id === 8 ? 0.72 : 1,
  });
}

async function main(): Promise<void> {
  const viewport = document.querySelector<HTMLElement>("#viewport");
  const status = document.querySelector<HTMLElement>("#engine-status");
  const worldStatus = document.querySelector<HTMLElement>("#world-status");
  const loading = document.querySelector<HTMLElement>("#loading-message");
  if (!viewport || !status || !worldStatus || !loading) {
    throw new Error("Demo UI is incomplete");
  }

  await worker.start({
    serviceWorker: { url: `${import.meta.env.BASE_URL}mockServiceWorker.js` },
    onUnhandledFrame: "bypass",
  });
  status.textContent = "Loading scene assets…";

  const sceneUrl = new URL(
    `${import.meta.env.BASE_URL}api/scenes/meadow-village`,
    window.location.origin,
  ).toString();
  const loadedScene = await new SceneLoader().load(sceneUrl);
  document.querySelector("#scene-name")!.textContent = loadedScene.name;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xa9c9d0);
  scene.fog = new THREE.Fog(0xa9c9d0, 65, 145);
  const camera = new THREE.PerspectiveCamera(
    loadedScene.camera.fov,
    1,
    loadedScene.camera.near,
    loadedScene.camera.far,
  );
  camera.up.set(WORLD_UP.x, WORLD_UP.y, WORLD_UP.z);
  camera.position.set(...loadedScene.camera.position);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  viewport.append(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(...loadedScene.camera.target);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.48;
  controls.minDistance = 18;
  controls.maxDistance = 115;

  const hemisphereLight = new THREE.HemisphereLight(0xe8f5ff, 0x65734c, 2.0);
  hemisphereLight.position.set(WORLD_UP.x, WORLD_UP.y, WORLD_UP.z);
  scene.add(hemisphereLight);
  const sunlight = new THREE.DirectionalLight(0xfff0d8, 3.0);
  sunlight.position.set(-35, -28, 65);
  sunlight.castShadow = true;
  sunlight.shadow.mapSize.set(2048, 2048);
  sunlight.shadow.camera.up.set(WORLD_UP.x, WORLD_UP.y, WORLD_UP.z);
  sunlight.shadow.camera.left = -75;
  sunlight.shadow.camera.right = 75;
  sunlight.shadow.camera.top = 75;
  sunlight.shadow.camera.bottom = -75;
  scene.add(sunlight);

  const world = new THREE.Group();
  scene.add(world);
  for (const chunk of loadedScene.space.chunksView) {
    for (const section of chunk.sectionsView) {
      for (const item of section.build()) {
        const mesh = createThreeMesh(item.mesh, materialForId);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.position.set(
          item.transform.position.x,
          item.transform.position.y,
          item.transform.position.z,
        );
        mesh.quaternion.set(
          item.transform.rotation.x,
          item.transform.rotation.y,
          item.transform.rotation.z,
          item.transform.rotation.w,
        );
        mesh.scale.set(
          item.transform.scale.x,
          item.transform.scale.y,
          item.transform.scale.z,
        );
        mesh.userData.objectId = item.objectId;
        mesh.userData.section = `${chunk.x},${chunk.y},${section.z}`;
        world.add(mesh);
      }
    }
  }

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
      camera.up.set(WORLD_UP.x, WORLD_UP.y, WORLD_UP.z);
      camera.position.set(...loadedScene.camera.position);
      controls.target.set(...loadedScene.camera.target);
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
    paletteElement.innerHTML = Object.entries(colors)
      .map(([id, color]) => {
        const label = paletteLabels[Number(id)];
        return `<span class="palette-item"><i style="--swatch: #${color.toString(16).padStart(6, "0")}"></i>${label}</span>`;
      })
      .join("");
  }

  loading.remove();
  status.textContent = "Engine ready · MSW API";
  worldStatus.textContent = `${loadedScene.space.size} placed objects · ${world.children.length} meshes · async YAML assets`;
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
