import "./style.css";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  BehaviorRuntime,
  CharacterActionQueue,
  CharacterAnimationPlayer,
  SceneLoader,
  WORLD_UP,
  worldDirectionFromAngle,
  type VoxelMaterialDefinition,
} from "@cubica/engine";
import { createThreeMesh } from "@cubica/renderer";
import { VoxelGridEditor } from "./voxel-grid-editor.ts";
import { VoxelAssemblyEditor } from "./voxel-assembly-editor.ts";
import { ObjectDefinitionEditor } from "./object-definition-editor.ts";
import { ViewportCameraControls } from "./viewport-camera-controls.ts";
import { parseEditorPalette, type PaletteEntry } from "./editor-palette.ts";
import { combineMovementInput } from "./movement-input.ts";
import { worker } from "./mocks/browser";
import {
  DEFAULT_CHARACTER_PHYSICS,
  applyGravity,
  jumpVelocity,
  restoreBelowVoid,
} from "./block-collision.ts";
import {
  applySceneVoxelRemoval,
  buildSceneCollisionWorld,
  removeSceneVoxel,
} from "./scene-collision.ts";
import { samplePointerSegment } from "./erase-stroke.ts";
import {
  buildRangeCells,
  type PlaneFill,
  type RangeAxes,
} from "./object-placement.ts";
import {
  createInitialSaveData,
  isSaveData,
  type SaveData,
} from "./save-data.ts";
import {
  adjacentCell,
  advancePlacementCell,
  isWorldEditDocument,
  type WorldEditDocument,
  type WorldEditPlacement,
} from "./world-edits.ts";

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
  11: 0xd7d1c7,
  12: 0xe9a6a8,
  13: 0xb9b2a8,
  14: 0xf4eee4,
};

function findPaletteBlock(
  entries: readonly PaletteEntry[],
  materialId: number,
): Extract<PaletteEntry, { type: "block" }> | undefined {
  for (const entry of entries) {
    if (entry.type === "block" && entry.materialId === materialId) return entry;
    if (entry.type === "category") {
      const found = findPaletteBlock(entry.children, materialId);
      if (found) return found;
    }
  }
  return undefined;
}

function materialForId(
  id: number,
  definition?: VoxelMaterialDefinition,
): THREE.Material {
  const render = definition?.render;
  const emission = render?.emission;
  return new THREE.MeshStandardMaterial({
    color: render?.color ?? colors[id] ?? 0xff00ff,
    roughness: render?.mode === "transparent" || id === 8 ? 0.25 : 0.88,
    metalness: 0,
    transparent: render?.mode === "transparent" || id === 8,
    opacity:
      render?.mode === "transparent" ? render.opacity : id === 8 ? 0.72 : 1,
    depthWrite: render?.mode !== "transparent" && id !== 8,
    emissive: emission?.color ?? 0x000000,
    emissiveIntensity: emission?.intensity ?? 0,
  });
}

async function main(): Promise<void> {
  const viewport = document.querySelector<HTMLElement>("#viewport");
  const status = document.querySelector<HTMLElement>("#engine-status");
  const worldStatus = document.querySelector<HTMLElement>("#world-status");
  const characterCoordinates = document.querySelector<HTMLElement>(
    "#character-coordinates",
  );
  const loading = document.querySelector<HTMLElement>("#loading-message");
  if (
    !viewport ||
    !status ||
    !worldStatus ||
    !characterCoordinates ||
    !loading
  ) {
    throw new Error("Demo UI is incomplete");
  }

  await worker.start({
    serviceWorker: { url: `${import.meta.env.BASE_URL}mockServiceWorker.js` },
    onUnhandledFrame: "bypass",
  });
  const paletteUrl = new URL(
    `${import.meta.env.BASE_URL}api/palettes/default`,
    window.location.origin,
  ).toString();
  const paletteResponse = await fetch(paletteUrl);
  if (!paletteResponse.ok) throw new Error("Unable to load editor palette");
  const editorPaletteDocument = parseEditorPalette(
    await paletteResponse.text(),
  );
  const paletteLabels: Record<number, string> = {};
  const collectPaletteLabels = (entries: readonly PaletteEntry[]) => {
    for (const entry of entries) {
      if (entry.type === "category") collectPaletteLabels(entry.children);
      else paletteLabels[entry.materialId] = entry.name;
    }
  };
  collectPaletteLabels(editorPaletteDocument.entries);
  status.textContent = "Loading scene assets…";

  const gameUrl = new URL(
    `${import.meta.env.BASE_URL}api/games/meadow-village`,
    window.location.origin,
  ).toString();
  const loader = new SceneLoader();
  const loadedGame = await loader.loadGame(gameUrl);
  const saveId = "default";
  const saveUrl = new URL(
    `${import.meta.env.BASE_URL}api/games/${loadedGame.id}/saves/${saveId}`,
    window.location.origin,
  ).toString();
  const initialSave = createInitialSaveData(
    loadedGame.id,
    loadedGame.player.spawn,
    loadedGame.mobs.map((mob) => ({
      id: mob.id,
      position: mob.spawn.position,
      rotation: mob.spawn.rotation,
    })),
  );
  const saveResponse = await fetch(saveUrl);
  const storedSave: unknown = saveResponse.ok
    ? await saveResponse.json()
    : null;
  let saveData: SaveData = isSaveData(storedSave, loadedGame.id)
    ? storedSave
    : initialSave;
  const worldEditsUrl = new URL(
    `${import.meta.env.BASE_URL}api/games/${loadedGame.id}/world-edits`,
    window.location.origin,
  ).toString();
  const worldEditsResponse = await fetch(worldEditsUrl);
  const storedWorldEdits: unknown = worldEditsResponse.ok
    ? await worldEditsResponse.json()
    : null;
  let worldEditDocument: WorldEditDocument = isWorldEditDocument(
    storedWorldEdits,
  )
    ? storedWorldEdits
    : { version: 1, placements: [], removals: [] };
  let worldEditsDirty = false;
  const loadedScene = loadedGame.scene;
  worldEditDocument.removals ??= [];
  for (const removal of worldEditDocument.removals) {
    applySceneVoxelRemoval(loadedScene.space, removal);
  }
  const characterDefinition = loadedGame.player.character;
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
  const editorPlacements = new THREE.Group();
  editorPlacements.name = "editor-world-placements";
  scene.add(editorPlacements);
  const rebuildWorldMeshes = () => {
    for (const child of world.children) {
      child.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material)
            ? object.material
            : [object.material];
          materials.forEach((material) => material.dispose());
        }
      });
    }
    world.clear();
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
  };
  rebuildWorldMeshes();

  let collisionWorld = buildSceneCollisionWorld(loadedScene.space);

  const characterRoot = new THREE.Group();
  characterRoot.name = "player-character";
  const characterHeight = 2;
  const characterModelHeight = 15;
  characterRoot.scale.setScalar(characterHeight / characterModelHeight);
  characterRoot.position.set(...saveData.player.position);
  characterRoot.rotation.z = THREE.MathUtils.degToRad(saveData.player.rotation);
  const characterVisualRoot = new THREE.Group();
  characterVisualRoot.rotation.z = -Math.PI / 2;
  characterRoot.add(characterVisualRoot);
  scene.add(characterRoot);

  const originMarker = new THREE.AxesHelper(3);
  originMarker.position.set(0, 0, 3);
  originMarker.name = "world-origin-on-ground";
  scene.add(originMarker);

  type CameraMode = "overview" | "third-person" | "first-person";
  type GameMode = "edit" | "game";
  let gameMode: GameMode = loadedGame.settings.defaultMode;
  let cameraMode: CameraMode =
    gameMode === "edit" ? "overview" : loadedGame.settings.view.default;
  const viewportCameraControls = new ViewportCameraControls({
    container: viewport,
    camera,
    controls,
    center: controls.target.clone(),
    visible: () => gameMode === "edit" && cameraMode === "overview",
  });
  const cameraModeButtons =
    document.querySelectorAll<HTMLButtonElement>("[data-camera-mode]");
  const gameModeToggle =
    document.querySelector<HTMLButtonElement>("#game-mode-toggle");
  const worldHud = document.querySelector<HTMLElement>("#world-hud");
  const hudMode = document.querySelector<HTMLElement>("#hud-mode");
  const hudView = document.querySelector<HTMLElement>("#hud-view");
  const editorHud = document.querySelector<HTMLElement>("#editor-hud");
  const editorDock = document.querySelector<HTMLElement>("#editor-dock");
  const editorPaletteDialog = document.querySelector<HTMLElement>(
    "#editor-palette-dialog",
  );
  const editorPaletteTree = document.querySelector<HTMLElement>(
    "#editor-palette-tree",
  );
  const editorPaletteGrid = document.querySelector<HTMLElement>(
    "#editor-palette-grid",
  );
  const palettePreviewName = document.querySelector<HTMLElement>(
    "#palette-preview-name",
  );
  const currentBlockButton = document.querySelector<HTMLButtonElement>(
    "#editor-current-block",
  );
  const currentBlockSwatch = document.querySelector<HTMLElement>(
    "#editor-current-block-swatch",
  );
  const currentBlockName = document.querySelector<HTMLElement>(
    "#editor-current-block-name",
  );
  const placeBlockButton =
    document.querySelector<HTMLButtonElement>("#place-block");
  const saveWorldButton =
    document.querySelector<HTMLButtonElement>("#save-world");
  const eraseBlocksButton =
    document.querySelector<HTMLButtonElement>("#erase-blocks");
  const objectPlacementButton =
    document.querySelector<HTMLButtonElement>("#object-placement");
  const shapeFillButton =
    document.querySelector<HTMLButtonElement>("#shape-fill");
  const shapeFrameButton =
    document.querySelector<HTMLButtonElement>("#shape-frame");
  const shapeApplyButton =
    document.querySelector<HTMLButtonElement>("#shape-apply");
  const shapeCancelButton =
    document.querySelector<HTMLButtonElement>("#shape-cancel");
  const shapeAxisButtons =
    document.querySelectorAll<HTMLButtonElement>("[data-shape-axis]");
  const shapeAxisMenu = document.querySelector<HTMLElement>("#shape-axis-menu");
  const selectionHint = document.querySelector<HTMLElement>(
    "#editor-selection-hint",
  );
  const hudTool = document.querySelector<HTMLElement>("#hud-tool");
  const hudBlock = document.querySelector<HTMLElement>("#hud-block");
  const hudTarget = document.querySelector<HTMLElement>("#hud-target");
  const hudCursor = document.querySelector<HTMLElement>("#hud-cursor");
  const controlRoot = document.querySelector<HTMLElement>("#game-controls");
  if (!controlRoot) throw new Error("Game control container is missing");
  let setRabbitsVisible = (_visible: boolean) => {};
  let selectedMaterialId = 1;
  let selectedCell: [number, number, number] | undefined;
  let selectedNormal: [number, number, number] | undefined;
  let eraseMode = false;
  let objectPlacementMode = false;
  let objectPlacementStage: "anchor" | "axes" | "endpoint" | "preview" =
    "anchor";
  let objectPlacementAnchor: [number, number, number] | undefined;
  let objectPlacementAxes: RangeAxes | undefined;
  let objectPlacementCells: [number, number, number][] = [];
  let objectPlacementEnd: [number, number, number] | undefined;
  let objectPlacementFill: PlaneFill = "fill";
  let objectPlacementPointerType: string | undefined;
  let shapePreviewMesh: THREE.InstancedMesh | undefined;
  let erasePointerId: number | undefined;
  let lastErasePointer: { x: number; y: number } | undefined;
  let placementInterval: number | undefined;
  const eyeOffset = new THREE.Vector3(0, 0, 1.65);
  const thirdPersonOffset = new THREE.Vector3(0, -8, 4);
  let firstPersonYaw = characterRoot.rotation.z;
  let firstPersonPitch = 0;
  let lookPointerId: number | undefined;
  let previousLookX = 0;
  let previousLookY = 0;

  const firstPersonForward = () =>
    new THREE.Vector3(
      Math.cos(firstPersonPitch) * Math.cos(firstPersonYaw),
      Math.cos(firstPersonPitch) * Math.sin(firstPersonYaw),
      Math.sin(firstPersonPitch),
    );
  const updateFirstPersonCamera = () => {
    camera.position.copy(characterRoot.position).add(eyeOffset);
    camera.up.set(WORLD_UP.x, WORLD_UP.y, WORLD_UP.z);
    camera.lookAt(camera.position.clone().add(firstPersonForward()));
  };
  const isViewAllowed = (mode: CameraMode) =>
    gameMode === "edit" || loadedGame.settings.view.permissions[mode];
  const updateModeHud = () => {
    if (gameModeToggle) {
      gameModeToggle.textContent = `${gameMode.toUpperCase()} MODE`;
      gameModeToggle.classList.toggle("edit-mode", gameMode === "edit");
      gameModeToggle.setAttribute("aria-pressed", String(gameMode === "edit"));
    }
    if (hudMode) hudMode.textContent = `${gameMode.toUpperCase()} MODE`;
    if (hudView) hudView.textContent = cameraMode.toUpperCase();
    viewportCameraControls.setVisible(
      gameMode === "edit" && cameraMode === "overview",
    );
    const saveProgressButton =
      document.querySelector<HTMLButtonElement>("#save-progress");
    if (saveProgressButton) saveProgressButton.disabled = gameMode !== "game";
    worldHud?.classList.toggle("is-editing", gameMode === "edit");
    if (editorHud) editorHud.hidden = gameMode !== "edit";
    if (editorDock) editorDock.hidden = gameMode !== "edit";
    if (hudTool)
      hudTool.textContent = objectPlacementMode
        ? `Shape · ${objectPlacementStage}`
        : eraseMode
          ? "Erase"
          : "Ray placement";
    if (hudBlock)
      hudBlock.textContent =
        paletteLabels[selectedMaterialId] ?? `Block ${selectedMaterialId}`;
    for (const button of cameraModeButtons) {
      const mode = button.dataset.cameraMode as CameraMode | undefined;
      if (mode) {
        button.hidden = !isViewAllowed(mode);
        button.disabled = !isViewAllowed(mode);
      }
    }
  };
  const targetPreview = new THREE.Mesh(
    new THREE.BoxGeometry(1.015, 1.015, 1.015),
    new THREE.MeshBasicMaterial({
      color: 0x5fe3dc,
      wireframe: true,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
    }),
  );
  targetPreview.name = "editor-target-preview";
  targetPreview.visible = false;
  targetPreview.renderOrder = 10;
  scene.add(targetPreview);
  const beamLine = new THREE.Line(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({
      color: 0x5fe3dc,
      transparent: true,
      opacity: 0.75,
      depthTest: false,
    }),
  );
  beamLine.visible = false;
  beamLine.renderOrder = 9;
  scene.add(beamLine);
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const clearShapePreview = () => {
    if (!shapePreviewMesh) return;
    scene.remove(shapePreviewMesh);
    shapePreviewMesh.geometry.dispose();
    const material = shapePreviewMesh.material;
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else material.dispose();
    shapePreviewMesh = undefined;
  };
  const showShapePreview = (
    cells: readonly (readonly [number, number, number])[],
  ) => {
    clearShapePreview();
    if (cells.length === 0) return;
    const mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1.015, 1.015, 1.015),
      new THREE.MeshBasicMaterial({
        color: 0x5fe3dc,
        wireframe: true,
        transparent: true,
        opacity: 0.72,
        depthTest: false,
      }),
      cells.length,
    );
    const matrix = new THREE.Matrix4();
    cells.forEach((cell, index) => {
      matrix.makeTranslation(cell[0] + 0.5, cell[1] + 0.5, cell[2] + 0.5);
      mesh.setMatrixAt(index, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.renderOrder = 10;
    mesh.frustumCulled = false;
    shapePreviewMesh = mesh;
    scene.add(mesh);
  };
  const makePlacementMesh = (placement: WorldEditPlacement) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      materialForId(placement.materialId),
    );
    mesh.position.set(
      placement.position[0] + 0.5,
      placement.position[1] + 0.5,
      placement.position[2] + 0.5,
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.editorPlacement = true;
    mesh.userData.placementPosition = [...placement.position];
    return mesh;
  };
  for (const placement of worldEditDocument.placements) {
    editorPlacements.add(makePlacementMesh(placement));
    collisionWorld.addBox({
      minX: placement.position[0],
      minY: placement.position[1],
      minZ: placement.position[2],
      maxX: placement.position[0] + 1,
      maxY: placement.position[1] + 1,
      maxZ: placement.position[2] + 1,
    });
  }
  const updateEditorTarget = (clientX: number, clientY: number) => {
    const bounds = renderer.domElement.getBoundingClientRect();
    pointerNdc.set(
      ((clientX - bounds.left) / bounds.width) * 2 - 1,
      -((clientY - bounds.top) / bounds.height) * 2 + 1,
    );
    camera.updateMatrixWorld();
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects([world, editorPlacements], true);
    const hit = hits.find((candidate) => candidate.object !== targetPreview);
    if (!hit?.face) {
      selectedCell = undefined;
      selectedNormal = undefined;
      targetPreview.visible = false;
      beamLine.visible = false;
      if (placeBlockButton) placeBlockButton.disabled = true;
      if (selectionHint) selectionHint.textContent = "Tap a surface to aim";
      if (hudTarget) hudTarget.textContent = "No target";
      if (hudCursor) hudCursor.textContent = "—";
      return;
    }
    const normal = hit.face.normal
      .clone()
      .applyMatrix3(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld))
      .normalize();
    selectedNormal = [
      Math.round(normal.x),
      Math.round(normal.y),
      Math.round(normal.z),
    ];
    selectedCell = adjacentCell(
      [hit.point.x, hit.point.y, hit.point.z],
      selectedNormal,
    );
    targetPreview.position.set(
      selectedCell[0] + 0.5,
      selectedCell[1] + 0.5,
      selectedCell[2] + 0.5,
    );
    targetPreview.visible = true;
    beamLine.geometry.setFromPoints([camera.position, hit.point]);
    beamLine.visible = true;
    const alreadyPlaced = worldEditDocument.placements.some(
      (placement) =>
        placement.position[0] === selectedCell![0] &&
        placement.position[1] === selectedCell![1] &&
        placement.position[2] === selectedCell![2],
    );
    if (placeBlockButton) placeBlockButton.disabled = alreadyPlaced;
    const coordinateText = selectedCell.join(", ");
    if (selectionHint)
      selectionHint.textContent = alreadyPlaced
        ? `Occupied ${coordinateText}`
        : `Target ${coordinateText}`;
    if (hudTarget)
      hudTarget.textContent = hit.object.userData.objectId ?? "Placed block";
    if (hudCursor) hudCursor.textContent = coordinateText;
  };
  const setSelectedMaterial = (materialId: number) => {
    selectedMaterialId = materialId;
    const name = paletteLabels[materialId] ?? `Block ${materialId}`;
    if (hudBlock) hudBlock.textContent = name;
    const selected = findPaletteBlock(
      editorPaletteDocument.entries,
      materialId,
    );
    if (currentBlockName) currentBlockName.textContent = name;
    if (currentBlockSwatch && selected)
      currentBlockSwatch.style.setProperty("--swatch", selected.color);
    editorPaletteGrid
      ?.querySelectorAll<HTMLButtonElement>("[data-material-id]")
      .forEach((button) => {
        const active = Number(button.dataset.materialId) === materialId;
        button.classList.toggle("selected", active);
        button.setAttribute("aria-pressed", String(active));
      });
  };
  let pendingTouchMaterialId: number | null = null;
  const setPalettePreview = (name: string) => {
    if (palettePreviewName) palettePreviewName.textContent = name;
  };
  const initialPaletteCategory = editorPaletteDocument.entries.find(
    (entry): entry is Extract<PaletteEntry, { type: "category" }> =>
      entry.type === "category",
  );
  let activePaletteCategory: readonly PaletteEntry[] =
    initialPaletteCategory?.children ?? editorPaletteDocument.entries;
  let activePalettePath: { id: string; name: string }[] = initialPaletteCategory
    ? [{ id: initialPaletteCategory.id, name: initialPaletteCategory.name }]
    : [];
  const renderPaletteGrid = () => {
    if (!editorPaletteGrid) return;
    editorPaletteGrid.replaceChildren();
    for (const entry of activePaletteCategory) {
      if (entry.type !== "block") continue;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "palette-icon-item";
      button.dataset.materialId = String(entry.materialId);
      button.dataset.name = entry.name;
      button.style.setProperty("--swatch", entry.color);
      button.setAttribute("aria-label", entry.name);
      button.setAttribute(
        "aria-pressed",
        String(entry.materialId === selectedMaterialId),
      );
      const icon = document.createElement("i");
      icon.setAttribute("aria-hidden", "true");
      button.append(icon);
      let lastPointerType = "mouse";
      button.addEventListener("pointerdown", (event) => {
        lastPointerType = event.pointerType;
      });
      button.addEventListener("pointerenter", (event) => {
        if (event.pointerType === "mouse") setPalettePreview(entry.name);
      });
      button.addEventListener("focus", () => setPalettePreview(entry.name));
      button.addEventListener("click", (event) => {
        if (lastPointerType === "touch" && event.detail > 0) {
          if (pendingTouchMaterialId === entry.materialId) {
            setSelectedMaterial(entry.materialId);
            pendingTouchMaterialId = null;
            closePaletteDialog();
          } else {
            pendingTouchMaterialId = entry.materialId;
            setPalettePreview(entry.name);
            editorPaletteGrid
              ?.querySelectorAll(".palette-icon-item.preview")
              .forEach((item) => item.classList.remove("preview"));
            button.classList.add("preview");
          }
          return;
        }
        setSelectedMaterial(entry.materialId);
        pendingTouchMaterialId = null;
        closePaletteDialog();
      });
      editorPaletteGrid.append(button);
    }
    setSelectedMaterial(selectedMaterialId);
    pendingTouchMaterialId = null;
    setPalettePreview(
      paletteLabels[selectedMaterialId] ?? `Block ${selectedMaterialId}`,
    );
  };
  const renderPaletteTree = () => {
    if (!editorPaletteTree) return;
    editorPaletteTree.replaceChildren();
    const appendCategories = (
      entries: readonly PaletteEntry[],
      parent: HTMLElement,
      path: { id: string; name: string }[],
    ) => {
      for (const entry of entries) {
        if (entry.type !== "category") continue;
        const row = document.createElement("div");
        row.className = "palette-tree-node";
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = entry.name;
        const nextPath = [...path, { id: entry.id, name: entry.name }];
        const active = activePalettePath.at(-1)?.id === entry.id;
        button.classList.toggle("active", active);
        button.setAttribute("aria-current", active ? "page" : "false");
        button.addEventListener("click", () => {
          activePaletteCategory = entry.children;
          activePalettePath = nextPath;
          renderPaletteTree();
          renderPaletteGrid();
        });
        row.append(button);
        const children = document.createElement("div");
        children.className = "palette-tree-children";
        appendCategories(entry.children, children, nextPath);
        if (children.childElementCount) row.append(children);
        parent.append(row);
      }
    };
    appendCategories(editorPaletteDocument.entries, editorPaletteTree, []);
  };
  function closePaletteDialog() {
    if (!editorPaletteDialog) return;
    editorPaletteDialog.hidden = true;
    currentBlockButton?.focus();
  }
  const openPaletteDialog = () => {
    if (!editorPaletteDialog) return;
    editorPaletteDialog.hidden = false;
    pendingTouchMaterialId = null;
    activePaletteCategory =
      initialPaletteCategory?.children ?? editorPaletteDocument.entries;
    activePalettePath = initialPaletteCategory
      ? [{ id: initialPaletteCategory.id, name: initialPaletteCategory.name }]
      : [];
    setPalettePreview(
      paletteLabels[selectedMaterialId] ?? `Block ${selectedMaterialId}`,
    );
    renderPaletteTree();
    renderPaletteGrid();
    document.querySelector<HTMLButtonElement>("#editor-palette-close")?.focus();
  };
  currentBlockButton?.addEventListener("click", openPaletteDialog);
  document
    .querySelector("#editor-palette-close")
    ?.addEventListener("click", closePaletteDialog);
  document
    .querySelector(".palette-dialog-backdrop")
    ?.addEventListener("click", closePaletteDialog);
  document.addEventListener("keydown", (event) => {
    if (
      event.key === "Escape" &&
      editorPaletteDialog &&
      !editorPaletteDialog.hidden
    )
      closePaletteDialog();
  });
  renderPaletteTree();
  renderPaletteGrid();
  const refreshPlacementTarget = () => {
    if (!selectedCell || !selectedNormal) return;
    targetPreview.position.set(
      selectedCell[0] + 0.5,
      selectedCell[1] + 0.5,
      selectedCell[2] + 0.5,
    );
    const coordinateText = selectedCell.join(", ");
    const occupied = worldEditDocument.placements.some(
      (placement) =>
        placement.position[0] === selectedCell![0] &&
        placement.position[1] === selectedCell![1] &&
        placement.position[2] === selectedCell![2],
    );
    if (placeBlockButton) placeBlockButton.disabled = occupied;
    if (selectionHint)
      selectionHint.textContent = occupied
        ? `Occupied ${coordinateText}`
        : `Target ${coordinateText}`;
    if (hudCursor) hudCursor.textContent = coordinateText;
  };
  const placeOneBlock = () => {
    if (gameMode !== "edit" || !selectedCell || !selectedNormal) return false;
    const occupied = worldEditDocument.placements.some(
      (placement) =>
        placement.position[0] === selectedCell![0] &&
        placement.position[1] === selectedCell![1] &&
        placement.position[2] === selectedCell![2],
    );
    if (occupied) {
      if (placementInterval !== undefined) stopContinuousPlacement();
      refreshPlacementTarget();
      return false;
    }
    const position: [number, number, number] = [...selectedCell];
    const placement: WorldEditPlacement = {
      position,
      materialId: selectedMaterialId,
    };
    worldEditDocument.placements.push(placement);
    editorPlacements.add(makePlacementMesh(placement));
    collisionWorld.addBox({
      minX: position[0],
      minY: position[1],
      minZ: position[2],
      maxX: position[0] + 1,
      maxY: position[1] + 1,
      maxZ: position[2] + 1,
    });
    worldEditsDirty = true;
    if (saveWorldButton) {
      saveWorldButton.disabled = false;
      saveWorldButton.textContent = "Save world";
    }
    selectedCell = advancePlacementCell(position, selectedNormal);
    targetPreview.visible = true;
    refreshPlacementTarget();
    beamLine.geometry.setFromPoints([camera.position, targetPreview.position]);
    beamLine.visible = true;
    return true;
  };
  const stopContinuousPlacement = () => {
    if (placementInterval !== undefined) {
      window.clearInterval(placementInterval);
      placementInterval = undefined;
    }
    placeBlockButton?.classList.remove("is-placing");
    if (placeBlockButton) placeBlockButton.textContent = "Place";
  };
  const startContinuousPlacement = (pointerId?: number) => {
    if (placementInterval !== undefined || gameMode !== "edit") return;
    if (!selectedCell || !selectedNormal) return;
    if (!placeOneBlock() || placeBlockButton?.disabled) return;
    placeBlockButton?.classList.add("is-placing");
    if (placeBlockButton) placeBlockButton.textContent = "Building…";
    if (pointerId !== undefined) {
      // Keep receiving pointerup even if the finger drifts off the button.
      placeBlockButton?.setPointerCapture(pointerId);
    }
    placementInterval = window.setInterval(() => {
      if (!placeOneBlock()) stopContinuousPlacement();
    }, 140);
  };
  placeBlockButton?.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.preventDefault();
    startContinuousPlacement(event.pointerId);
  });
  placeBlockButton?.addEventListener("click", (event) => {
    // Pointer activation already placed immediately and starts the repeat loop.
    // A zero-detail click is keyboard activation and places exactly one block.
    if (event.detail === 0) placeOneBlock();
  });
  const stopPlacementPointer = () => stopContinuousPlacement();
  window.addEventListener("pointerup", stopPlacementPointer);
  window.addEventListener("pointercancel", stopPlacementPointer);
  placeBlockButton?.addEventListener(
    "lostpointercapture",
    stopPlacementPointer,
  );
  window.addEventListener("blur", stopPlacementPointer);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopContinuousPlacement();
  });
  const setEraseMode = (enabled: boolean) => {
    if (enabled && objectPlacementMode) setObjectPlacementMode(false);
    eraseMode = enabled;
    if (eraseBlocksButton) {
      eraseBlocksButton.setAttribute("aria-pressed", String(enabled));
      eraseBlocksButton.classList.toggle("is-active", enabled);
      eraseBlocksButton.textContent = enabled ? "Exit erase" : "Erase";
    }
    if (selectionHint) {
      selectionHint.textContent = enabled
        ? "Drag across blocks to erase"
        : "Tap a surface to aim";
    }
    if (!enabled) {
      erasePointerId = undefined;
      lastErasePointer = undefined;
      controls.enabled = true;
    }
    updateModeHud();
  };
  const updateShapeControls = () => {
    for (const button of shapeAxisButtons) {
      const selected = button.dataset.shapeAxis === objectPlacementAxes;
      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-pressed", String(selected));
    }
    for (const [button, fill] of [
      [shapeFillButton, "fill"],
      [shapeFrameButton, "frame"],
    ] as const) {
      button?.classList.toggle("is-active", objectPlacementFill === fill);
      button?.setAttribute(
        "aria-pressed",
        String(objectPlacementFill === fill),
      );
    }
  };
  const updateShapeHint = () => {
    if (!selectionHint) return;
    switch (objectPlacementStage) {
      case "anchor":
        selectionHint.textContent = "Tap a starting block";
        break;
      case "axes":
        selectionHint.textContent = "Choose range axes below";
        break;
      case "endpoint":
        selectionHint.textContent =
          objectPlacementPointerType === "mouse"
            ? "Move cursor to preview; click to apply"
            : "Tap the opposite corner";
        break;
      case "preview":
        selectionHint.textContent = `${objectPlacementCells.length} blocks · Apply or Cancel`;
        break;
    }
  };
  const setObjectPlacementMode = (enabled: boolean) => {
    if (enabled && eraseMode) setEraseMode(false);
    objectPlacementMode = enabled;
    objectPlacementStage = "anchor";
    objectPlacementAnchor = undefined;
    objectPlacementAxes = undefined;
    objectPlacementCells = [];
    objectPlacementEnd = undefined;
    objectPlacementPointerType = undefined;
    clearShapePreview();
    if (objectPlacementButton) {
      objectPlacementButton.classList.toggle("is-active", enabled);
      objectPlacementButton.setAttribute("aria-pressed", String(enabled));
      objectPlacementButton.textContent = enabled ? "Cancel shape" : "Shape";
    }
    if (shapeFillButton) shapeFillButton.hidden = !enabled;
    if (shapeFrameButton) shapeFrameButton.hidden = !enabled;
    if (shapeAxisMenu) shapeAxisMenu.hidden = true;
    if (shapeApplyButton) shapeApplyButton.hidden = true;
    if (shapeCancelButton) shapeCancelButton.hidden = true;
    updateShapeControls();
    if (selectionHint)
      selectionHint.textContent = enabled
        ? "Tap a starting block"
        : "Tap a surface to aim";
    if (hudTool)
      hudTool.textContent = enabled
        ? "Shape · Start"
        : eraseMode
          ? "Erase"
          : "Ray placement";
    if (placeBlockButton) placeBlockButton.hidden = enabled;
    targetPreview.visible = !enabled && Boolean(selectedCell) && !eraseMode;
    if (enabled) beamLine.visible = false;
    updateModeHud();
  };
  const commitObjectCells = (
    cells: readonly (readonly [number, number, number])[],
  ) => {
    const occupied = new Set(
      worldEditDocument.placements.map((placement) =>
        placement.position.join(","),
      ),
    );
    let addedCount = 0;
    for (const cell of cells) {
      const key = cell.join(",");
      if (occupied.has(key)) continue;
      const position: [number, number, number] = [...cell];
      const placement: WorldEditPlacement = {
        position,
        materialId: selectedMaterialId,
      };
      worldEditDocument.placements.push(placement);
      editorPlacements.add(makePlacementMesh(placement));
      collisionWorld.addBox({
        minX: position[0],
        minY: position[1],
        minZ: position[2],
        maxX: position[0] + 1,
        maxY: position[1] + 1,
        maxZ: position[2] + 1,
      });
      occupied.add(key);
      addedCount += 1;
    }
    if (addedCount > 0) {
      worldEditsDirty = true;
      if (saveWorldButton) {
        saveWorldButton.disabled = false;
        saveWorldButton.textContent = "Save world";
      }
    }
  };
  const updateShapePreview = (cell: [number, number, number]) => {
    if (!objectPlacementAnchor || !objectPlacementAxes) return;
    objectPlacementEnd = [...cell];
    objectPlacementCells = buildRangeCells(
      objectPlacementAnchor,
      cell,
      objectPlacementAxes,
      objectPlacementFill,
    );
    showShapePreview(objectPlacementCells);
    targetPreview.visible = false;
    objectPlacementStage =
      objectPlacementPointerType === "mouse" ? "endpoint" : "preview";
    if (shapeApplyButton)
      shapeApplyButton.hidden = objectPlacementPointerType === "mouse";
    if (shapeCancelButton)
      shapeCancelButton.hidden = objectPlacementPointerType === "mouse";
    updateShapeHint();
    updateModeHud();
  };
  const applyObjectPlacement = () => {
    if (
      objectPlacementStage !== "preview" &&
      !(
        objectPlacementStage === "endpoint" &&
        objectPlacementPointerType === "mouse" &&
        objectPlacementCells.length > 0
      )
    )
      return;
    commitObjectCells(objectPlacementCells);
    setObjectPlacementMode(false);
  };
  const cancelObjectPreview = () => {
    if (objectPlacementStage !== "preview") return;
    objectPlacementCells = [];
    objectPlacementEnd = undefined;
    clearShapePreview();
    objectPlacementStage = "endpoint";
    if (shapeApplyButton) shapeApplyButton.hidden = true;
    if (shapeCancelButton) shapeCancelButton.hidden = true;
    updateShapeHint();
    updateModeHud();
  };
  objectPlacementButton?.addEventListener("click", () => {
    setObjectPlacementMode(!objectPlacementMode);
  });
  for (const button of shapeAxisButtons) {
    button.addEventListener("click", () => {
      const axes = button.dataset.shapeAxis as RangeAxes | undefined;
      if (
        !objectPlacementMode ||
        !objectPlacementAnchor ||
        !["axes", "endpoint", "preview"].includes(objectPlacementStage) ||
        !axes
      )
        return;
      objectPlacementAxes = axes;
      objectPlacementStage = "endpoint";
      updateShapeControls();
      if (objectPlacementEnd) {
        updateShapePreview(objectPlacementEnd);
      } else {
        updateShapeHint();
        updateModeHud();
      }
    });
  }
  shapeFillButton?.addEventListener("click", () => {
    objectPlacementFill = "fill";
    updateShapeControls();
    if (objectPlacementEnd) updateShapePreview(objectPlacementEnd);
  });
  shapeFrameButton?.addEventListener("click", () => {
    objectPlacementFill = "frame";
    updateShapeControls();
    if (objectPlacementEnd) updateShapePreview(objectPlacementEnd);
  });
  shapeApplyButton?.addEventListener("click", applyObjectPlacement);
  shapeCancelButton?.addEventListener("click", cancelObjectPreview);
  updateShapeControls();

  const eraseAtPointer = (clientX: number, clientY: number) => {
    const bounds = renderer.domElement.getBoundingClientRect();
    pointerNdc.set(
      ((clientX - bounds.left) / bounds.width) * 2 - 1,
      -((clientY - bounds.top) / bounds.height) * 2 + 1,
    );
    camera.updateMatrixWorld();
    raycaster.setFromCamera(pointerNdc, camera);
    const hit = raycaster.intersectObjects([world, editorPlacements], true)[0];
    if (!hit) {
      beamLine.visible = false;
      targetPreview.visible = false;
      return;
    }
    beamLine.geometry.setFromPoints([camera.position, hit.point]);
    beamLine.visible = true;
    const isEditorPlacement = hit.object.parent === editorPlacements;
    const objectId = hit.object.userData.objectId as string | undefined;
    if (isEditorPlacement) {
      const mesh = hit.object as THREE.Mesh;
      const placementPosition = mesh.userData.placementPosition as
        [number, number, number] | undefined;
      if (!placementPosition) return;
      const placementIndex = worldEditDocument.placements.findIndex(
        (placement) =>
          placement.position[0] === placementPosition[0] &&
          placement.position[1] === placementPosition[1] &&
          placement.position[2] === placementPosition[2],
      );
      if (placementIndex < 0) return;
      editorPlacements.remove(mesh);
      worldEditDocument.placements.splice(placementIndex, 1);
      collisionWorld.removeBox({
        minX: placementPosition[0],
        minY: placementPosition[1],
        minZ: placementPosition[2],
        maxX: placementPosition[0] + 1,
        maxY: placementPosition[1] + 1,
        maxZ: placementPosition[2] + 1,
      });
      targetPreview.position.set(
        placementPosition[0] + 0.5,
        placementPosition[1] + 0.5,
        placementPosition[2] + 0.5,
      );
      if (selectionHint)
        selectionHint.textContent = `Erased ${placementPosition.join(", ")}`;
      if (hudCursor) hudCursor.textContent = placementPosition.join(", ");
    } else {
      const normal = hit.face
        ? hit.face.normal
            .clone()
            .applyMatrix3(
              new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld),
            )
            .normalize()
        : new THREE.Vector3();
      if (!objectId) return;
      const removal = removeSceneVoxel(
        loadedScene.space,
        objectId,
        hit.point,
        normal,
      );
      if (!removal) {
        if (selectionHint)
          selectionHint.textContent = "No voxel at this position";
        return;
      }
      worldEditDocument.removals ??= [];
      if (
        !worldEditDocument.removals.some(
          (candidate) =>
            candidate.objectId === removal.objectId &&
            candidate.partId === removal.partId &&
            candidate.placementIndex === removal.placementIndex &&
            candidate.voxel.every(
              (coordinate, axis) => coordinate === removal.voxel[axis],
            ),
        )
      ) {
        worldEditDocument.removals.push(removal);
      }
      rebuildWorldMeshes();
      collisionWorld = buildSceneCollisionWorld(loadedScene.space);
      targetPreview.position.copy(hit.point);
      if (selectionHint)
        selectionHint.textContent = `Erased ${removal.objectId}/${removal.partId} (${removal.voxel.join(", ")})`;
      if (hudCursor) hudCursor.textContent = removal.voxel.join(", ");
    }
    worldEditsDirty = true;
    if (saveWorldButton) {
      saveWorldButton.disabled = false;
      saveWorldButton.textContent = "Save world";
    }
    targetPreview.visible = true;
  };
  eraseBlocksButton?.addEventListener("click", () => {
    setEraseMode(!eraseMode);
  });
  // Capture before OrbitControls sees the event so an erase swipe cannot orbit
  // the camera. The ray follows the finger and removes each editor block hit.
  renderer.domElement.addEventListener(
    "pointerdown",
    (event) => {
      if (!eraseMode || gameMode !== "edit" || erasePointerId !== undefined)
        return;
      event.preventDefault();
      event.stopImmediatePropagation();
      erasePointerId = event.pointerId;
      lastErasePointer = { x: event.clientX, y: event.clientY };
      controls.enabled = false;
      renderer.domElement.setPointerCapture(event.pointerId);
      eraseAtPointer(event.clientX, event.clientY);
    },
    true,
  );
  renderer.domElement.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerId !== erasePointerId) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const previous = lastErasePointer ?? {
        x: event.clientX,
        y: event.clientY,
      };
      for (const point of samplePointerSegment(previous, {
        x: event.clientX,
        y: event.clientY,
      })) {
        eraseAtPointer(point.x, point.y);
      }
      lastErasePointer = { x: event.clientX, y: event.clientY };
    },
    true,
  );
  const stopEraseStroke = (event: PointerEvent) => {
    if (event.pointerId !== erasePointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    erasePointerId = undefined;
    lastErasePointer = undefined;
    controls.enabled = true;
  };
  renderer.domElement.addEventListener("pointerup", stopEraseStroke, true);
  renderer.domElement.addEventListener("pointercancel", stopEraseStroke, true);
  window.addEventListener("blur", () => {
    erasePointerId = undefined;
    lastErasePointer = undefined;
    controls.enabled = true;
  });

  saveWorldButton?.addEventListener("click", async () => {
    if (!worldEditsDirty) return;
    saveWorldButton.disabled = true;
    saveWorldButton.textContent = "Saving…";
    try {
      const response = await fetch(worldEditsUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(worldEditDocument),
      });
      if (!response.ok)
        throw new Error(`World save failed: ${response.status}`);
      worldEditsDirty = false;
      saveWorldButton.textContent = "Saved";
      saveWorldButton.disabled = true;
    } catch (error) {
      console.error(error);
      saveWorldButton.textContent = "Save failed";
      saveWorldButton.disabled = false;
    }
  });
  let tapStart:
    | { pointerId: number; x: number; y: number; pointerType: string }
    | undefined;
  renderer.domElement.addEventListener("pointerdown", (event) => {
    if (gameMode !== "edit" || eraseMode || cameraMode === "first-person")
      return;
    tapStart = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      pointerType: event.pointerType,
    };
  });
  renderer.domElement.addEventListener("pointerup", (event) => {
    if (!tapStart || tapStart.pointerId !== event.pointerId) return;
    const distance = Math.hypot(
      event.clientX - tapStart.x,
      event.clientY - tapStart.y,
    );
    const pointerType = tapStart.pointerType;
    tapStart = undefined;
    if (gameMode !== "edit" || distance >= 8) return;
    updateEditorTarget(event.clientX, event.clientY);
    if (!objectPlacementMode || !selectedCell) return;

    if (objectPlacementStage === "anchor") {
      objectPlacementAnchor = [...selectedCell];
      objectPlacementStage = "axes";
      objectPlacementPointerType = pointerType;
      if (shapeAxisMenu) shapeAxisMenu.hidden = false;
      if (selectionHint)
        selectionHint.textContent = "Choose X / Y / Z or a plane / volume";
      updateModeHud();
    } else if (objectPlacementStage === "endpoint" && objectPlacementAxes) {
      objectPlacementPointerType = pointerType;
      updateShapePreview(selectedCell);
      if (pointerType === "mouse") applyObjectPlacement();
    }
  });
  renderer.domElement.addEventListener("pointercancel", () => {
    tapStart = undefined;
  });
  renderer.domElement.addEventListener("pointermove", (event) => {
    if (
      !objectPlacementMode ||
      objectPlacementStage !== "endpoint" ||
      objectPlacementPointerType !== "mouse" ||
      !objectPlacementAxes
    ) {
      return;
    }
    updateEditorTarget(event.clientX, event.clientY);
    if (selectedCell) {
      updateShapePreview(selectedCell);
    } else {
      objectPlacementCells = [];
      objectPlacementEnd = undefined;
      clearShapePreview();
      targetPreview.visible = false;
      beamLine.visible = false;
    }
  });

  const setGameMode = (mode: GameMode) => {
    if (gameMode === mode) return;
    gameMode = mode;
    stopContinuousPlacement();
    if (mode === "game") {
      setEraseMode(false);
      setObjectPlacementMode(false);
    }
    const running = mode === "game";
    characterRoot.visible = running;
    setRabbitsVisible(running);
    controlRoot.hidden = !running;
    if (editorDock) editorDock.hidden = running;
    targetPreview.visible = !running && Boolean(selectedCell);
    beamLine.visible = !running && Boolean(selectedCell);
    if (!isViewAllowed(cameraMode)) {
      setCameraMode(loadedGame.settings.view.default);
    }
    if (!running) {
      pressedKeys.clear();
      keyboardJumpPressed = false;
      previousJumpPressed = false;
      playerActions.clearMoves();
      for (const values of Object.values(controlValues)) {
        if ("pressed" in values) values.pressed = false;
        if ("velocity" in values) values.velocity = 0;
      }
      for (const value of joystickValues.values()) {
        value.x = 0;
        value.y = 0;
      }
    }
    updateModeHud();
  };
  const setCameraMode = (mode: CameraMode) => {
    if (!isViewAllowed(mode)) return;
    cameraMode = mode;
    lookPointerId = undefined;
    for (const button of cameraModeButtons) {
      const active = button.dataset.cameraMode === mode;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    }

    updateModeHud();
    controls.enabled = mode !== "first-person";
    controls.enableDamping = true;
    controls.enablePan = mode === "overview";
    if (mode === "overview") {
      controls.minDistance = 18;
      controls.maxDistance = 115;
      camera.up.set(WORLD_UP.x, WORLD_UP.y, WORLD_UP.z);
      camera.position.set(...loadedScene.camera.position);
      controls.target.set(...loadedScene.camera.target);
      controls.update();
    } else if (mode === "third-person") {
      controls.minDistance = 2;
      controls.maxDistance = 28;
      controls.target
        .copy(characterRoot.position)
        .add(new THREE.Vector3(0, 0, 1));
      camera.position.copy(characterRoot.position).add(thirdPersonOffset);
      controls.update();
    } else {
      firstPersonYaw = characterRoot.rotation.z;
      firstPersonPitch = 0;
      updateFirstPersonCamera();
    }
  };

  for (const button of cameraModeButtons) {
    button.addEventListener("click", () => {
      const mode = button.dataset.cameraMode as CameraMode | undefined;
      if (mode) setCameraMode(mode);
    });
  }
  gameModeToggle?.addEventListener("click", () => {
    setGameMode(gameMode === "edit" ? "game" : "edit");
  });
  characterRoot.visible = gameMode === "game";
  controlRoot.hidden = gameMode !== "game";
  if (editorDock) editorDock.hidden = gameMode !== "edit";
  updateModeHud();
  setCameraMode(cameraMode);

  renderer.domElement.addEventListener("pointerdown", (event) => {
    if (cameraMode !== "first-person" || lookPointerId !== undefined) return;
    event.preventDefault();
    lookPointerId = event.pointerId;
    previousLookX = event.clientX;
    previousLookY = event.clientY;
    renderer.domElement.setPointerCapture(event.pointerId);
  });
  renderer.domElement.addEventListener("pointermove", (event) => {
    if (cameraMode !== "first-person" || event.pointerId !== lookPointerId)
      return;
    const deltaX = event.clientX - previousLookX;
    const deltaY = event.clientY - previousLookY;
    previousLookX = event.clientX;
    previousLookY = event.clientY;
    firstPersonYaw -= deltaX * 0.003;
    firstPersonPitch = THREE.MathUtils.clamp(
      firstPersonPitch - deltaY * 0.003,
      -Math.PI / 2 + 0.05,
      Math.PI / 2 - 0.05,
    );
    updateFirstPersonCamera();
  });
  const stopLooking = (event: PointerEvent) => {
    if (event.pointerId === lookPointerId) lookPointerId = undefined;
  };
  renderer.domElement.addEventListener("pointerup", stopLooking);
  renderer.domElement.addEventListener("pointercancel", stopLooking);

  const nodeGroups = new Map<string, THREE.Group>();
  for (const node of characterDefinition.nodes) {
    const group = new THREE.Group();
    group.name = node.id;
    group.position.set(node.position.x, node.position.y, node.position.z);
    group.rotation.set(
      THREE.MathUtils.degToRad(node.rotation.x),
      THREE.MathUtils.degToRad(node.rotation.y),
      THREE.MathUtils.degToRad(node.rotation.z),
    );
    nodeGroups.set(node.id, group);
    if (node.asset) {
      const partMesh = createThreeMesh(node.asset.build(), materialForId);
      partMesh.castShadow = true;
      partMesh.receiveShadow = true;
      if (node.assetOffset) {
        partMesh.position.set(
          node.assetOffset.x,
          node.assetOffset.y,
          node.assetOffset.z,
        );
      }
      group.add(partMesh);
    }
  }
  for (const node of characterDefinition.nodes) {
    const group = nodeGroups.get(node.id)!;
    const parent = node.parent ? nodeGroups.get(node.parent) : undefined;
    (parent ?? characterVisualRoot).add(group);
  }

  const animation = new CharacterAnimationPlayer(characterDefinition);
  const behavior = new BehaviorRuntime(loadedGame.player.behavior);
  const playerActions = new CharacterActionQueue();
  const worldScripts = loadedGame.scripts.map((script) => ({
    name: script.name,
    runtime: new BehaviorRuntime(script.program),
  }));
  const rabbits = loadedGame.mobs.map((mob) => {
    const root = new THREE.Group();
    root.name = mob.id;
    root.scale.setScalar(0.125);
    const savedMob = saveData.mobs[mob.id];
    root.position.set(...(savedMob?.position ?? mob.spawn.position));
    root.rotation.z = THREE.MathUtils.degToRad(
      savedMob?.rotation ?? mob.spawn.rotation,
    );
    const visualRoot = new THREE.Group();
    root.add(visualRoot);
    const nodeGroups = new Map<string, THREE.Group>();
    for (const node of mob.character.nodes) {
      const group = new THREE.Group();
      group.name = node.id;
      group.position.set(node.position.x, node.position.y, node.position.z);
      group.rotation.set(
        THREE.MathUtils.degToRad(node.rotation.x),
        THREE.MathUtils.degToRad(node.rotation.y),
        THREE.MathUtils.degToRad(node.rotation.z),
      );
      nodeGroups.set(node.id, group);
      if (node.asset) {
        const mesh = createThreeMesh(node.asset.build(), materialForId);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (node.assetOffset)
          mesh.position.set(
            node.assetOffset.x,
            node.assetOffset.y,
            node.assetOffset.z,
          );
        group.add(mesh);
      }
    }
    for (const node of mob.character.nodes) {
      const group = nodeGroups.get(node.id)!;
      const parent = node.parent ? nodeGroups.get(node.parent) : undefined;
      (parent ?? visualRoot).add(group);
    }
    scene.add(root);
    const body = { width: 0.8, depth: 0.8, height: 1 };
    return {
      id: mob.id,
      root,
      behavior: new BehaviorRuntime(mob.behavior, Math.random()),
      actions: new CharacterActionQueue(),
      animation: new CharacterAnimationPlayer(mob.character),
      nodeGroups,
      body,
      respawnPosition: root.position.clone(),
      respawnRotation: root.rotation.z,
      verticalVelocity: 0,
      grounded: collisionWorld.hasSupport(root.position, body),
      blocked: false,
      direction: mob.spawn.rotation,
    };
  });
  setRabbitsVisible = (visible) => {
    for (const rabbit of rabbits) rabbit.root.visible = visible;
  };
  setRabbitsVisible(gameMode === "game");
  const pressedKeys = new Set<string>();
  let keyboardJumpPressed = false;
  let previousJumpPressed = false;
  const controlValues: Record<string, Record<string, number | boolean>> = {};
  const controlElements = new Map<string, HTMLElement>();
  const joystickValues = new Map<string, { x: number; y: number }>();
  for (const definition of loadedGame.controls) {
    const element = document.createElement(
      definition.type === "button" ? "button" : "div",
    );
    element.className =
      definition.type === "button"
        ? "game-control game-control-button"
        : "game-control game-control-joystick";
    element.style.left = `${definition.position.x * 100}%`;
    element.style.top = `${definition.position.y * 100}%`;
    element.setAttribute("aria-label", definition.label ?? definition.name);
    if (definition.type === "button") {
      const button = element as HTMLButtonElement;
      button.type = "button";
      button.textContent = definition.label ?? definition.name;
      controlValues[definition.name] = { pressed: false };
      button.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        button.setPointerCapture(event.pointerId);
        controlValues[definition.name]!.pressed = true;
      });
      const release = () => {
        controlValues[definition.name]!.pressed = false;
      };
      button.addEventListener("pointerup", release);
      button.addEventListener("pointercancel", release);
      button.addEventListener("lostpointercapture", release);
    } else {
      const joystickElement = element as HTMLDivElement;
      element.setAttribute("role", "application");
      const knob = document.createElement("div");
      knob.className = "game-control-knob";
      element.append(knob);
      const value = { x: 0, y: 0 };
      joystickValues.set(definition.name, value);
      controlValues[definition.name] = { direction: 0, velocity: 0 };
      let pointerId: number | undefined;
      const update = (event: PointerEvent) => {
        const bounds = element.getBoundingClientRect();
        const radius = Math.min(bounds.width, bounds.height) * 0.34;
        const dx = event.clientX - (bounds.left + bounds.width / 2);
        const dy = event.clientY - (bounds.top + bounds.height / 2);
        const distance = Math.hypot(dx, dy);
        const scale = distance > radius ? radius / distance : 1;
        const x = dx * scale;
        const y = dy * scale;
        value.x = x / radius;
        value.y = -y / radius;
        controlValues[definition.name]!.direction =
          (Math.atan2(-value.x, value.y) * 180) / Math.PI;
        controlValues[definition.name]!.velocity = Math.min(
          1,
          Math.hypot(value.x, value.y),
        );
        knob.style.transform = `translate(${x}px, ${y}px)`;
      };
      const reset = () => {
        pointerId = undefined;
        value.x = 0;
        value.y = 0;
        controlValues[definition.name]!.velocity = 0;
        knob.style.transform = "translate(0, 0)";
      };
      joystickElement.addEventListener("pointerdown", (event) => {
        if (pointerId !== undefined) return;
        event.preventDefault();
        pointerId = event.pointerId;
        joystickElement.setPointerCapture(event.pointerId);
        update(event);
      });
      joystickElement.addEventListener("pointermove", (event) => {
        if (event.pointerId === pointerId) update(event);
      });
      joystickElement.addEventListener("pointerup", (event) => {
        if (event.pointerId === pointerId) reset();
      });
      joystickElement.addEventListener("pointercancel", reset);
      joystickElement.addEventListener("lostpointercapture", reset);
    }
    controlRoot.append(element);
    controlElements.set(definition.name, element);
  }
  let verticalVelocity = 0;
  const characterState = {
    position: characterRoot.position,
    respawnPosition: characterRoot.position.clone(),
    respawnRotation: characterRoot.rotation.z,
  };
  let grounded = collisionWorld.hasSupport(characterState.position);
  const movementKeys = new Set([
    "w",
    "a",
    "s",
    "d",
    "arrowup",
    "arrowdown",
    "arrowleft",
    "arrowright",
  ]);
  const onKeyDown = (event: KeyboardEvent) => {
    const key = event.key.toLowerCase();
    if (event.code === "Space") {
      event.preventDefault();
      if (!event.repeat) keyboardJumpPressed = true;
    }
    if (movementKeys.has(key)) {
      event.preventDefault();
      pressedKeys.add(key);
    }
  };
  const onKeyUp = (event: KeyboardEvent) =>
    pressedKeys.delete(event.key.toLowerCase());
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", () => {
    pressedKeys.clear();
    for (const values of Object.values(controlValues))
      if ("pressed" in values) values.pressed = false;
  });

  document
    .querySelector<HTMLButtonElement>("#save-progress")
    ?.addEventListener("click", async (event) => {
      const button = event.currentTarget as HTMLButtonElement;
      button.disabled = true;
      try {
        saveData = {
          ...saveData,
          player: {
            ...saveData.player,
            position: [
              characterRoot.position.x,
              characterRoot.position.y,
              characterRoot.position.z,
            ],
            rotation: THREE.MathUtils.radToDeg(characterRoot.rotation.z),
          },
          mobs: Object.fromEntries(
            rabbits.map((rabbit) => [
              rabbit.id,
              {
                ...(saveData.mobs[rabbit.id] ?? { health: 100 }),
                position: [
                  rabbit.root.position.x,
                  rabbit.root.position.y,
                  rabbit.root.position.z,
                ],
                rotation: THREE.MathUtils.radToDeg(rabbit.root.rotation.z),
              },
            ]),
          ),
          playTimeSeconds: saveData.playTimeSeconds,
        };
        const response = await fetch(saveUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(saveData),
        });
        if (!response.ok) throw new Error(`Save failed: ${response.status}`);
        button.textContent = "Progress saved";
      } catch (error) {
        button.textContent = "Save failed";
        console.error(error);
      } finally {
        button.disabled = false;
      }
    });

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
    ?.addEventListener("click", () => setCameraMode(cameraMode));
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

  loading.remove();
  status.textContent = "Engine ready · MSW API";
  worldStatus.textContent = `${loadedScene.space.size} placed objects · ${world.children.length} world meshes · ${collisionWorld.blockCount} collision blocks · ${rabbits.length} rabbits`;
  const clock = new THREE.Clock();
  const animate = () => {
    const frameDelta = Math.min(clock.getDelta(), 0.05);
    const delta = gameMode === "game" ? frameDelta : 0;
    if (gameMode === "game") {
      saveData.playTimeSeconds += frameDelta;
      const keyboardInput = {
        x:
          Number(pressedKeys.has("d") || pressedKeys.has("arrowright")) -
          Number(pressedKeys.has("a") || pressedKeys.has("arrowleft")),
        y:
          Number(pressedKeys.has("w") || pressedKeys.has("arrowup")) -
          Number(pressedKeys.has("s") || pressedKeys.has("arrowdown")),
      };
      const primaryJoystick = joystickValues.get("move") ?? { x: 0, y: 0 };
      const input = combineMovementInput(keyboardInput, primaryJoystick);
      const cameraForward = camera.getWorldDirection(new THREE.Vector3());
      const cameraAngle =
        (Math.atan2(cameraForward.y, cameraForward.x) * 180) / Math.PI;
      const joystickDirection =
        input.x === 0 && input.y === 0
          ? 0
          : (Math.atan2(-input.x, input.y) * 180) / Math.PI;
      if (controlValues.move) {
        controlValues.move.direction = joystickDirection;
        controlValues.move.velocity = Math.min(1, Math.hypot(input.x, input.y));
      }
      const jumpPressed =
        Boolean(controlValues.jump?.pressed) || keyboardJumpPressed;
      const jumpTriggered = jumpPressed && !previousJumpPressed;
      previousJumpPressed = jumpPressed;
      const behaviorOutput = behavior.step({
        camera_direction: cameraAngle,
        joystick_direction: joystickDirection,
        joystick_velocity: Math.min(1, Math.hypot(input.x, input.y)),
        jump_pressed: jumpTriggered,
        delta_time: delta,
        controls: controlValues,
        sensors: {},
      });
      keyboardJumpPressed = false;
      playerActions.clearMoves();
      for (const action of behaviorOutput.actions)
        playerActions.enqueue(action);
      for (const [name, visible] of Object.entries(
        behaviorOutput.controlVisibility,
      )) {
        const element = controlElements.get(name);
        if (element) element.hidden = !visible;
      }
      const previousPosition = characterRoot.position.clone();
      const queuedPlayerAction = playerActions.peek();
      if (queuedPlayerAction?.type === "jump" && grounded) {
        playerActions.shift();
        verticalVelocity = jumpVelocity(DEFAULT_CHARACTER_PHYSICS);
        grounded = false;
      }

      if (!grounded) {
        verticalVelocity = applyGravity(
          verticalVelocity,
          DEFAULT_CHARACTER_PHYSICS,
          delta,
        );
        const verticalResult = collisionWorld.moveVertical(
          characterRoot.position,
          verticalVelocity * delta,
        );
        characterRoot.position.set(
          verticalResult.position.x,
          verticalResult.position.y,
          verticalResult.position.z,
        );
        grounded = verticalResult.grounded;
        if (grounded || verticalResult.hitCeiling) verticalVelocity = 0;

        if (characterRoot.position.z < 0) {
          const respawnPosition = restoreBelowVoid(
            characterState.position,
            characterState.respawnPosition,
          );
          characterState.position.copy(respawnPosition);
          characterRoot.rotation.z = characterState.respawnRotation;
          firstPersonYaw = characterState.respawnRotation;
          verticalVelocity = 0;
          grounded = true;
        }
      }

      const activePlayerAction = playerActions.peek();
      let movementSpeed = 0;
      let movementAngle = (characterRoot.rotation.z * 180) / Math.PI;
      if (activePlayerAction?.type === "move") {
        movementSpeed = activePlayerAction.speed;
        movementAngle = activePlayerAction.direction;
        const direction = worldDirectionFromAngle(movementAngle);
        const requestedDistance = Math.min(
          activePlayerAction.distance,
          activePlayerAction.speed * delta,
        );
        const moveResult = collisionWorld.move(
          characterRoot.position,
          {
            x: direction.x * requestedDistance,
            y: direction.y * requestedDistance,
          },
          undefined,
          grounded ? 0.5 : 0,
        );
        characterRoot.position.set(
          moveResult.position.x,
          moveResult.position.y,
          moveResult.position.z,
        );
        const movedDistance = Math.hypot(
          characterRoot.position.x - previousPosition.x,
          characterRoot.position.y - previousPosition.y,
        );
        playerActions.consumeMove(movedDistance, moveResult.blocked);
      }
      if (grounded)
        grounded = collisionWorld.hasSupport(characterRoot.position);

      for (const script of worldScripts) {
        const output = script.runtime.step({
          camera_direction: cameraAngle,
          joystick_direction: joystickDirection,
          joystick_velocity: Math.min(1, Math.hypot(input.x, input.y)),
          jump_pressed: false,
          delta_time: delta,
          controls: controlValues,
          sensors: {
            player_x: characterRoot.position.x,
            player_y: characterRoot.position.y,
            player_z: characterRoot.position.z,
            mob_count: rabbits.length,
          },
        });
        for (const [name, visible] of Object.entries(
          output.controlVisibility,
        )) {
          const element = controlElements.get(name);
          if (element) element.hidden = !visible;
        }
      }

      for (const rabbit of rabbits) {
        const toPlayerX = characterRoot.position.x - rabbit.root.position.x;
        const toPlayerY = characterRoot.position.y - rabbit.root.position.y;
        const playerDistance = Math.hypot(toPlayerX, toPlayerY);
        const playerDirection =
          (Math.atan2(toPlayerY, toPlayerX) * 180) / Math.PI;
        const forward = worldDirectionFromAngle(rabbit.direction);
        const obstacleHeight = collisionWorld.obstacleHeight(
          rabbit.root.position,
          forward,
          rabbit.body,
        );
        const output = rabbit.behavior.step({
          camera_direction: 0,
          joystick_direction: 0,
          joystick_velocity: 0,
          jump_pressed: false,
          delta_time: delta,
          controls: {},
          sensors: {
            player_distance: playerDistance,
            player_direction: playerDirection,
            obstacle_height: obstacleHeight,
            movement_blocked: rabbit.blocked,
            action_queue_empty: rabbit.actions.length === 0,
          },
        });
        for (const action of output.actions) rabbit.actions.enqueue(action);
        const queuedAction = rabbit.actions.peek();
        if (queuedAction?.type === "jump" && rabbit.grounded) {
          rabbit.actions.shift();
          rabbit.verticalVelocity = jumpVelocity(DEFAULT_CHARACTER_PHYSICS);
          rabbit.grounded = false;
        }
        if (!rabbit.grounded) {
          rabbit.verticalVelocity = applyGravity(
            rabbit.verticalVelocity,
            DEFAULT_CHARACTER_PHYSICS,
            delta,
          );
          const verticalResult = collisionWorld.moveVertical(
            rabbit.root.position,
            rabbit.verticalVelocity * delta,
            rabbit.body,
          );
          rabbit.root.position.set(
            verticalResult.position.x,
            verticalResult.position.y,
            verticalResult.position.z,
          );
          rabbit.grounded = verticalResult.grounded;
          if (rabbit.grounded || verticalResult.hitCeiling)
            rabbit.verticalVelocity = 0;
          if (rabbit.root.position.z < 0) {
            rabbit.root.position.copy(rabbit.respawnPosition);
            rabbit.root.rotation.z = rabbit.respawnRotation;
            rabbit.verticalVelocity = 0;
            rabbit.grounded = collisionWorld.hasSupport(
              rabbit.root.position,
              rabbit.body,
            );
          }
        }
        const previousRabbitPosition = rabbit.root.position.clone();
        const activeAction = rabbit.actions.peek();
        if (activeAction?.type === "move") {
          const rabbitDirection = worldDirectionFromAngle(
            activeAction.direction,
          );
          const requestedDistance = Math.min(
            activeAction.distance,
            activeAction.speed * delta,
          );
          const rabbitMove = collisionWorld.move(
            rabbit.root.position,
            {
              x: rabbitDirection.x * requestedDistance,
              y: rabbitDirection.y * requestedDistance,
            },
            rabbit.body,
            rabbit.grounded ? 0.5 : 0,
          );
          rabbit.root.position.set(
            rabbitMove.position.x,
            rabbitMove.position.y,
            rabbitMove.position.z,
          );
          const movedDistance = Math.hypot(
            rabbit.root.position.x - previousRabbitPosition.x,
            rabbit.root.position.y - previousRabbitPosition.y,
          );
          rabbit.actions.consumeMove(
            movedDistance,
            rabbitMove.blocked && rabbit.grounded,
          );
          rabbit.blocked = rabbitMove.blocked;
          rabbit.direction = activeAction.direction;
          rabbit.root.rotation.z = THREE.MathUtils.degToRad(rabbit.direction);
        } else {
          rabbit.blocked = false;
        }
        if (rabbit.grounded)
          rabbit.grounded = collisionWorld.hasSupport(
            rabbit.root.position,
            rabbit.body,
          );
        const rabbitDistance = Math.hypot(
          rabbit.root.position.x - previousRabbitPosition.x,
          rabbit.root.position.y - previousRabbitPosition.y,
        );
        const rabbitPoses = rabbit.animation.update(
          delta,
          delta > 0 ? rabbitDistance / delta : 0,
          rabbitDistance,
        );
        for (const [id, pose] of rabbitPoses) {
          const group = rabbit.nodeGroups.get(id)!;
          group.position.set(pose.position.x, pose.position.y, pose.position.z);
          group.rotation.set(
            THREE.MathUtils.degToRad(pose.rotation.x),
            THREE.MathUtils.degToRad(pose.rotation.y),
            THREE.MathUtils.degToRad(pose.rotation.z),
          );
        }
      }

      const distance = Math.hypot(
        characterRoot.position.x - previousPosition.x,
        characterRoot.position.y - previousPosition.y,
      );
      characterCoordinates.textContent = `Character · X ${characterRoot.position.x.toFixed(2)}  Y ${characterRoot.position.y.toFixed(2)}  Z ${characterRoot.position.z.toFixed(2)}`;
      if (movementSpeed > 0) {
        characterRoot.rotation.z = THREE.MathUtils.degToRad(movementAngle);
        if (cameraMode === "first-person")
          firstPersonYaw = characterRoot.rotation.z;
      }
      if (cameraMode === "third-person") {
        const followDelta = characterRoot.position
          .clone()
          .sub(previousPosition);
        camera.position.add(followDelta);
        controls.target.add(followDelta);
      } else if (cameraMode === "first-person") {
        updateFirstPersonCamera();
      }
      const poses = animation.update(
        delta,
        distance > 0 ? distance / delta : 0,
        distance,
      );
      for (const [id, pose] of poses) {
        const group = nodeGroups.get(id)!;
        group.position.set(pose.position.x, pose.position.y, pose.position.z);
        group.rotation.set(
          THREE.MathUtils.degToRad(pose.rotation.x),
          THREE.MathUtils.degToRad(pose.rotation.y),
          THREE.MathUtils.degToRad(pose.rotation.z),
        );
      }
    }
    if (cameraMode !== "first-person") controls.update();
    if (gameMode === "edit" && selectedCell) {
      beamLine.geometry.setFromPoints([
        camera.position,
        targetPreview.position,
      ]);
    }
    renderer.render(scene, camera);
    requestAnimationFrame(animate);
  };
  const voxelGridEditorButton = document.querySelector<HTMLButtonElement>(
    "#open-voxel-grid-editor",
  );
  if (voxelGridEditorButton) new VoxelGridEditor(voxelGridEditorButton);
  const voxelAssemblyEditorButton = document.querySelector<HTMLButtonElement>(
    "#open-voxel-assembly-editor",
  );
  if (voxelAssemblyEditorButton)
    new VoxelAssemblyEditor(voxelAssemblyEditorButton);
  const objectDefinitionEditorButton =
    document.querySelector<HTMLButtonElement>("#open-object-definition-editor");
  if (objectDefinitionEditorButton)
    new ObjectDefinitionEditor(objectDefinitionEditorButton);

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
