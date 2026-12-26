import "./style.css";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  BehaviorRuntime,
  CharacterAnimationPlayer,
  SceneLoader,
  WORLD_UP,
  worldDirectionFromAngle,
} from "@cubica/engine";
import { createThreeMesh } from "@cubica/renderer";
import { combineMovementInput } from "./movement-input.ts";
import { worker } from "./mocks/browser";
import {
  DEFAULT_CHARACTER_PHYSICS,
  applyGravity,
  jumpVelocity,
  restoreBelowVoid,
} from "./block-collision.ts";
import { buildSceneCollisionWorld } from "./scene-collision.ts";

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
  status.textContent = "Loading scene assets…";

  const gameUrl = new URL(
    `${import.meta.env.BASE_URL}api/games/meadow-village`,
    window.location.origin,
  ).toString();
  const loader = new SceneLoader();
  const loadedGame = await loader.loadGame(gameUrl);
  const loadedScene = loadedGame.scene;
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

  const collisionWorld = buildSceneCollisionWorld(loadedScene.space);

  const characterRoot = new THREE.Group();
  characterRoot.name = "player-character";
  const characterHeight = 2;
  const characterModelHeight = 15;
  characterRoot.scale.setScalar(characterHeight / characterModelHeight);
  characterRoot.position.set(...loadedGame.player.spawn.position);
  characterRoot.rotation.z = THREE.MathUtils.degToRad(
    loadedGame.player.spawn.rotation,
  );
  const characterVisualRoot = new THREE.Group();
  characterVisualRoot.rotation.z = -Math.PI / 2;
  characterRoot.add(characterVisualRoot);
  scene.add(characterRoot);

  const originMarker = new THREE.AxesHelper(3);
  originMarker.position.set(0, 0, 3);
  originMarker.name = "world-origin-on-ground";
  scene.add(originMarker);

  type CameraMode = "overview" | "third-person" | "first-person";
  let cameraMode: CameraMode = "overview";
  const cameraModeButtons =
    document.querySelectorAll<HTMLButtonElement>("[data-camera-mode]");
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
  const setCameraMode = (mode: CameraMode) => {
    cameraMode = mode;
    lookPointerId = undefined;
    for (const button of cameraModeButtons) {
      const active = button.dataset.cameraMode === mode;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    }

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
  const pressedKeys = new Set<string>();
  let keyboardJumpPressed = false;
  const controlValues: Record<string, Record<string, number | boolean>> = {};
  const controlElements = new Map<string, HTMLElement>();
  const joystickValues = new Map<string, { x: number; y: number }>();
  const controlRoot = document.querySelector<HTMLElement>("#game-controls");
  if (!controlRoot) throw new Error("Game control container is missing");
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
  worldStatus.textContent = `${loadedScene.space.size} placed objects · ${world.children.length} world meshes · ${collisionWorld.blockCount} collision blocks`;
  const clock = new THREE.Clock();
  const movement = new THREE.Vector3();
  const animate = () => {
    const delta = Math.min(clock.getDelta(), 0.05);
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
    const behaviorOutput = behavior.step({
      camera_direction: cameraAngle,
      joystick_direction: joystickDirection,
      joystick_velocity: Math.min(1, Math.hypot(input.x, input.y)),
      jump_pressed: Boolean(controlValues.jump?.pressed) || keyboardJumpPressed,
      delta_time: delta,
      controls: controlValues,
    });
    keyboardJumpPressed = false;
    for (const [name, visible] of Object.entries(
      behaviorOutput.controlVisibility,
    )) {
      const element = controlElements.get(name);
      if (element) element.hidden = !visible;
    }
    const movementSpeed = behaviorOutput.movement.speed;
    const movementAngle = behaviorOutput.movement.directionAngle;
    const worldDirection = worldDirectionFromAngle(movementAngle);
    movement.set(worldDirection.x, worldDirection.y, 0);
    const previousPosition = characterRoot.position.clone();
    if (behaviorOutput.jumpRequested && grounded) {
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

    const requestedDistance = movementSpeed * delta;
    const moveResult = collisionWorld.move(
      characterRoot.position,
      {
        x: movement.x * requestedDistance,
        y: movement.y * requestedDistance,
      },
      undefined,
      grounded ? 0.5 : 0,
    );
    characterRoot.position.set(
      moveResult.position.x,
      moveResult.position.y,
      moveResult.position.z,
    );
    if (grounded) grounded = collisionWorld.hasSupport(characterRoot.position);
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
      const followDelta = characterRoot.position.clone().sub(previousPosition);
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
    if (cameraMode !== "first-person") controls.update();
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
