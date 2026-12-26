import { parse } from "yaml";
import { ObjectDefinition } from "../object/object-definition.ts";
import { ObjectInstance } from "../object/object-instance.ts";
import { Part } from "../object/part.ts";
import { Rig } from "../object/rig.ts";
import type {
  CharacterDefinition,
  MotionClipDefinition,
} from "../object/character.ts";
import { Space } from "../world/space.ts";
import { Chunk } from "../world/chunk.ts";
import {
  identityTransform,
  type Transform,
  validateTransform,
} from "../math/transform.ts";
import { VoxelAssembly } from "../voxel/voxel-assembly.ts";
import { VoxelGrid } from "../voxel/voxel-grid.ts";
import { VoxelGridPlacement } from "../voxel/voxel-grid-placement.ts";
import type { BehaviorDocument } from "../behavior-runtime.ts";

/** Camera coordinates use the engine world convention: right-handed, Z-up. */
export type SceneCamera = {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  near: number;
  far: number;
};

export type LoadedScene = {
  name: string;
  camera: SceneCamera;
  space: Space;
};

export type LoadedControl = {
  name: string;
  type: "joystick" | "button";
  screen: string;
  position: { x: number; y: number };
  label?: string;
};

export type LoadedMob = {
  id: string;
  behavior: BehaviorDocument;
  character: CharacterDefinition;
  spawn: { position: [number, number, number]; rotation: number };
};

export type LoadedWorldScript = {
  name: string;
  target: "world";
  program: BehaviorDocument;
};

export type CameraMode = "overview" | "third-person" | "first-person";

export type GamePermissions = {
  rayPlacement: boolean;
  region1D: boolean;
  region2D: boolean;
  region3D: boolean;
  hollowPlacement: boolean;
  floodFill: boolean;
  blockRemoval: boolean;
  blockReplacement: boolean;
};

export type GameSettings = {
  defaultMode: "edit" | "game";
  view: {
    default: CameraMode;
    permissions: Record<CameraMode, boolean>;
  };
  editing: GamePermissions;
};

export type LoadedGame = {
  id: string;
  settings: GameSettings;
  controls: LoadedControl[];
  mobs: LoadedMob[];
  scripts: LoadedWorldScript[];
  player: {
    behavior: BehaviorDocument;
    character: CharacterDefinition;
    spawn: { position: [number, number, number]; rotation: number };
  };
  scene: LoadedScene;
};

type GridAsset = {
  version: 1;
  kind: "voxel-grid";
  size: [number, number, number];
  boxes: Array<{
    from: [number, number, number];
    to: [number, number, number];
    material: number;
  }>;
};

type AssemblyAsset = {
  version: 1;
  kind: "voxel-assembly";
  placements: Array<{
    asset: string;
    transform?: SerializedTransform;
  }>;
};

type SerializedTransform = {
  position?: [number, number, number];
  rotation?: [number, number, number, number];
  scale?: [number, number, number];
};

type ChunkDocument = {
  version: 1;
  kind: "world-chunk";
  coordinates: [number, number];
  objects: Array<{
    id: string;
    asset: string;
    transform?: SerializedTransform;
  }>;
};

type CharacterDocument = {
  version: 1;
  kind: "character";
  id: string;
  nodes: Array<{
    id: string;
    parent?: string;
    position: [number, number, number];
    rotation?: [number, number, number];
    asset?: string;
    assetOffset?: [number, number, number];
  }>;
  motions: Array<{
    id: string;
    activation: { type: "always" } | { type: "moving"; minSpeed?: number };
    duration: number;
    loop: boolean;
    playback: "time" | "movement";
    cycleDistance?: number;
    tracks: Array<{
      target: string;
      property: "position" | "rotation";
      keyframes: Array<{
        time: number;
        value: [number, number, number];
        interpolation?: "linear" | "smooth" | "step";
      }>;
    }>;
  }>;
};

type GameDocument = {
  version: 1;
  kind: "game";
  id: string;
  scene: string;
  controls: LoadedControl[];
  player: {
    character: string;
    behavior: string;
    spawn: { position: [number, number, number]; rotation?: number };
  };
  mobs?: Array<{
    id: string;
    character: string;
    behavior: string;
    spawn: { position: [number, number, number]; rotation?: number };
  }>;
  scripts?: Array<{ name: string; target: "world"; script: string }>;
  settings?: {
    defaultMode?: "edit" | "game";
    view?: {
      default?: CameraMode;
      permissions?: Partial<Record<CameraMode, boolean>>;
    };
    editing?: Partial<GamePermissions>;
  };
};

type SceneDocument = {
  version: 1;
  name: string;
  camera: SceneCamera;
  space: {
    objects?: Array<{
      id: string;
      asset: string;
      transform?: SerializedTransform;
    }>;
    chunks?: string[];
  };
};

export type FetchText = (url: string) => Promise<Response>;

function toTransform(value?: SerializedTransform): Transform {
  const identity = identityTransform();
  if (value?.position) assertTuple(value.position, 3, "Transform position");
  if (value?.rotation) assertTuple(value.rotation, 4, "Transform rotation");
  if (value?.scale) assertTuple(value.scale, 3, "Transform scale");
  const transform: Transform = {
    position: value?.position
      ? { x: value.position[0]!, y: value.position[1]!, z: value.position[2]! }
      : identity.position,
    rotation: value?.rotation
      ? {
          x: value.rotation[0]!,
          y: value.rotation[1]!,
          z: value.rotation[2]!,
          w: value.rotation[3]!,
        }
      : identity.rotation,
    scale: value?.scale
      ? { x: value.scale[0]!, y: value.scale[1]!, z: value.scale[2]! }
      : identity.scale,
  };
  validateTransform(transform);
  return transform;
}

function rotateVector(
  vector: Transform["position"],
  rotation: Transform["rotation"],
): Transform["position"] {
  const qx = rotation.x;
  const qy = rotation.y;
  const qz = rotation.z;
  const qw = rotation.w;
  const ix = qw * vector.x + qy * vector.z - qz * vector.y;
  const iy = qw * vector.y + qz * vector.x - qx * vector.z;
  const iz = qw * vector.z + qx * vector.y - qy * vector.x;
  const iw = -qx * vector.x - qy * vector.y - qz * vector.z;
  return {
    x: ix * qw + iw * -qx + iy * -qz - iz * -qy,
    y: iy * qw + iw * -qy + iz * -qx - ix * -qz,
    z: iz * qw + iw * -qz + ix * -qy - iy * -qx,
  };
}

function multiplyRotation(
  a: Transform["rotation"],
  b: Transform["rotation"],
): Transform["rotation"] {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

function composeTransform(parent: Transform, child: Transform): Transform {
  const scaled = {
    x: child.position.x * parent.scale.x,
    y: child.position.y * parent.scale.y,
    z: child.position.z * parent.scale.z,
  };
  const offset = rotateVector(scaled, parent.rotation);
  return {
    position: {
      x: parent.position.x + offset.x,
      y: parent.position.y + offset.y,
      z: parent.position.z + offset.z,
    },
    rotation: multiplyRotation(parent.rotation, child.rotation),
    scale: {
      x: parent.scale.x * child.scale.x,
      y: parent.scale.y * child.scale.y,
      z: parent.scale.z * child.scale.z,
    },
  };
}

function assertTuple(
  value: unknown,
  length: number,
  label: string,
): asserts value is number[] {
  if (
    !Array.isArray(value) ||
    value.length !== length ||
    !value.every((item) => typeof item === "number" && Number.isFinite(item))
  ) {
    throw new TypeError(
      `${label} must be an array of ${length} finite numbers`,
    );
  }
}

function cloneVoxelAssembly(source: VoxelAssembly): VoxelAssembly {
  const clone = new VoxelAssembly();
  for (const placement of source.placementsView) {
    clone.add(
      new VoxelGridPlacement(
        new VoxelGrid(placement.grid.size, placement.grid.copyData()),
        placement.transform,
      ),
    );
  }
  return clone;
}

export class SceneLoader {
  private readonly fetchText: FetchText;
  private readonly assetPromises = new Map<string, Promise<VoxelAssembly>>();

  constructor(fetchText: FetchText = (url) => fetch(url)) {
    this.fetchText = fetchText;
  }

  /** Loads a game manifest and all resources required for its initial playable state. */
  async loadGame(url: string): Promise<LoadedGame> {
    const document = await this.fetchYaml<GameDocument>(url);
    if (
      document.version !== 1 ||
      document.kind !== "game" ||
      !document.id ||
      !document.scene ||
      !document.player?.character ||
      !document.player.behavior ||
      !document.player.spawn ||
      !Array.isArray(document.controls)
    ) {
      throw new TypeError("Invalid game manifest");
    }
    assertTuple(document.player.spawn.position, 3, "Player spawn position");
    const settings = this.validateGameSettings(document.settings);
    const rotation = document.player.spawn.rotation ?? 0;
    if (!Number.isFinite(rotation)) {
      throw new TypeError("Player spawn rotation must be a finite number");
    }

    const [scene, character, behavior, mobs, scripts] = await Promise.all([
      this.load(new URL(document.scene, url).toString()),
      this.loadCharacter(new URL(document.player.character, url).toString()),
      this.loadBehavior(new URL(document.player.behavior, url).toString()),
      Promise.all(
        (document.mobs ?? []).map(async (mob): Promise<LoadedMob> => {
          if (!mob.id || !mob.character || !mob.behavior || !mob.spawn)
            throw new TypeError(
              "Mob definitions require id, character, behavior, and spawn",
            );
          assertTuple(mob.spawn.position, 3, `Mob ${mob.id} spawn position`);
          const rotation = mob.spawn.rotation ?? 0;
          if (!Number.isFinite(rotation))
            throw new TypeError(`Mob ${mob.id} spawn rotation must be finite`);
          const [mobCharacter, mobBehavior] = await Promise.all([
            this.loadCharacter(new URL(mob.character, url).toString()),
            this.loadBehavior(new URL(mob.behavior, url).toString()),
          ]);
          return {
            id: mob.id,
            character: mobCharacter,
            behavior: mobBehavior,
            spawn: { position: [...mob.spawn.position], rotation },
          };
        }),
      ),
      Promise.all(
        (document.scripts ?? []).map(
          async (script): Promise<LoadedWorldScript> => {
            if (!script.name || script.target !== "world" || !script.script)
              throw new TypeError(
                "World scripts require a name, target, and script path",
              );
            return {
              name: script.name,
              target: script.target,
              program: await this.loadBehavior(
                new URL(script.script, url).toString(),
              ),
            };
          },
        ),
      ),
    ]);
    const mobIds = new Set<string>();
    for (const mob of mobs) {
      if (mobIds.has(mob.id))
        throw new TypeError(`Duplicate mob id: ${mob.id}`);
      mobIds.add(mob.id);
    }
    const scriptNames = new Set<string>();
    for (const script of scripts) {
      if (scriptNames.has(script.name))
        throw new TypeError(`Duplicate world script name: ${script.name}`);
      scriptNames.add(script.name);
    }
    const controlNames = new Set<string>();
    for (const control of document.controls) {
      if (
        !control.name ||
        controlNames.has(control.name) ||
        ![control.position?.x, control.position?.y].every(
          (value) =>
            typeof value === "number" &&
            Number.isFinite(value) &&
            value >= 0 &&
            value <= 1,
        ) ||
        !["joystick", "button"].includes(control.type) ||
        !control.screen
      )
        throw new TypeError("Invalid control definition");
      controlNames.add(control.name);
    }
    return {
      id: document.id,
      settings,
      scene,
      controls: document.controls,
      mobs,
      scripts,
      player: {
        behavior,
        character,
        spawn: {
          position: [...document.player.spawn.position],
          rotation,
        },
      },
    };
  }

  private validateGameSettings(value?: GameDocument["settings"]): GameSettings {
    const defaultMode = value?.defaultMode ?? "game";
    if (defaultMode !== "edit" && defaultMode !== "game") {
      throw new TypeError("Game defaultMode must be edit or game");
    }

    const viewPermissions: Record<CameraMode, boolean> = {
      overview: value?.view?.permissions?.overview ?? true,
      "third-person": value?.view?.permissions?.["third-person"] ?? true,
      "first-person": value?.view?.permissions?.["first-person"] ?? true,
    };
    for (const [mode, allowed] of Object.entries(viewPermissions)) {
      if (typeof allowed !== "boolean") {
        throw new TypeError(`View permission ${mode} must be a boolean`);
      }
    }
    const defaultView = value?.view?.default ?? "overview";
    if (!(defaultView in viewPermissions)) {
      throw new TypeError(`Unsupported default view: ${defaultView}`);
    }
    if (!viewPermissions[defaultView as CameraMode]) {
      throw new TypeError("Default view must be permitted");
    }

    const editing: GamePermissions = {
      rayPlacement: value?.editing?.rayPlacement ?? false,
      region1D: value?.editing?.region1D ?? false,
      region2D: value?.editing?.region2D ?? false,
      region3D: value?.editing?.region3D ?? false,
      hollowPlacement: value?.editing?.hollowPlacement ?? false,
      floodFill: value?.editing?.floodFill ?? false,
      blockRemoval: value?.editing?.blockRemoval ?? false,
      blockReplacement: value?.editing?.blockReplacement ?? false,
    };
    for (const [operation, allowed] of Object.entries(editing)) {
      if (typeof allowed !== "boolean") {
        throw new TypeError(
          `Editing permission ${operation} must be a boolean`,
        );
      }
    }

    return {
      defaultMode,
      view: { default: defaultView, permissions: viewPermissions },
      editing,
    };
  }

  async load(url: string): Promise<LoadedScene> {
    const document = await this.fetchYaml<SceneDocument>(url);
    if (document.version !== 1)
      throw new Error(`Unsupported scene version: ${document.version}`);
    if (
      !document.name ||
      (!Array.isArray(document.space?.objects) &&
        !Array.isArray(document.space?.chunks))
    ) {
      throw new TypeError("Invalid scene document");
    }
    this.validateCamera(document.camera);

    const space = new Space();
    if (document.space.chunks) {
      const chunks = await Promise.all(
        document.space.chunks.map((path) =>
          this.loadChunk(new URL(path, url).toString()),
        ),
      );
      for (const chunk of chunks) space.addChunk(chunk);
    }
    const instances = await Promise.all(
      (document.space.objects ?? []).map(async (object) => {
        if (!object.id || !object.asset)
          throw new TypeError("Scene objects require id and asset");
        const assetUrl = new URL(object.asset, url).toString();
        return this.instantiateObjects(
          object.id,
          assetUrl,
          await this.loadAsset(assetUrl, new Set()),
          toTransform(object.transform),
        );
      }),
    );
    for (const group of instances) {
      for (const instance of group) space.addObject(instance);
    }

    return { name: document.name, camera: document.camera, space };
  }

  /** Loads a version-1 YAML behavior program. */
  async loadBehavior(url: string): Promise<BehaviorDocument> {
    const document = await this.fetchYaml<BehaviorDocument>(url);
    if (
      document.version !== 1 ||
      document.kind !== "behavior" ||
      !document.id ||
      !document.variables ||
      !Array.isArray(document.functions)
    )
      throw new TypeError("Invalid behavior document");
    return document;
  }

  /** Loads a YAML character definition and the voxel assets referenced by its skeleton nodes. */
  async loadCharacter(url: string): Promise<CharacterDefinition> {
    const document = await this.fetchYaml<CharacterDocument>(url);
    if (
      document.version !== 1 ||
      document.kind !== "character" ||
      !document.id ||
      !Array.isArray(document.nodes) ||
      !Array.isArray(document.motions)
    ) {
      throw new TypeError("Invalid character document");
    }
    const nodes = await Promise.all(
      document.nodes.map(async (node) => {
        if (!node.id) throw new TypeError("Character nodes require an id");
        assertTuple(node.position, 3, `Character node ${node.id} position`);
        if (node.rotation)
          assertTuple(node.rotation, 3, `Character node ${node.id} rotation`);
        if (node.assetOffset)
          assertTuple(
            node.assetOffset,
            3,
            `Character node ${node.id} asset offset`,
          );
        const asset = node.asset
          ? cloneVoxelAssembly(
              await this.loadAsset(
                new URL(node.asset, url).toString(),
                new Set(),
              ),
            )
          : undefined;
        return {
          id: node.id,
          ...(node.parent ? { parent: node.parent } : {}),
          position: {
            x: node.position[0]!,
            y: node.position[1]!,
            z: node.position[2]!,
          },
          rotation: {
            x: node.rotation?.[0] ?? 0,
            y: node.rotation?.[1] ?? 0,
            z: node.rotation?.[2] ?? 0,
          },
          ...(node.assetOffset
            ? {
                assetOffset: {
                  x: node.assetOffset[0]!,
                  y: node.assetOffset[1]!,
                  z: node.assetOffset[2]!,
                },
              }
            : {}),
          ...(asset ? { asset } : {}),
        };
      }),
    );
    const motions = document.motions.map((motion) => ({
      ...motion,
      tracks: motion.tracks.map((track) => ({
        ...track,
        keyframes: track.keyframes.map((frame) => {
          assertTuple(frame.value, 3, `Motion ${motion.id} keyframe value`);
          return {
            ...frame,
            value: {
              x: frame.value[0]!,
              y: frame.value[1]!,
              z: frame.value[2]!,
            },
          };
        }),
      })),
    })) as MotionClipDefinition[];
    return { id: document.id, nodes, motions };
  }

  /** Loads one independently addressable world chunk and expands its assets into block objects. */
  async loadChunk(url: string): Promise<Chunk> {
    const document = await this.fetchYaml<ChunkDocument>(url);
    if (document.version !== 1 || document.kind !== "world-chunk") {
      throw new TypeError("Invalid world chunk document");
    }
    assertTuple(document.coordinates, 2, "Chunk coordinates");
    if (!Array.isArray(document.objects))
      throw new TypeError("Chunk objects must be an array");
    const chunk = new Chunk(document.coordinates[0]!, document.coordinates[1]!);
    const groups = await Promise.all(
      document.objects.map(async (object) => {
        if (!object.id || !object.asset)
          throw new TypeError("Chunk objects require id and asset");
        const assetUrl = new URL(object.asset, url).toString();
        return this.instantiateObjects(
          object.id,
          assetUrl,
          await this.loadAsset(assetUrl, new Set()),
          toTransform(object.transform),
        );
      }),
    );
    for (const group of groups) {
      for (const instance of group) chunk.addObject(instance);
    }
    return chunk;
  }

  private instantiateObjects(
    id: string,
    assetUrl: string,
    source: VoxelAssembly,
    transform: Transform,
  ): ObjectInstance[] {
    return source.placementsView.map((placement, index) => {
      const assembly = new VoxelAssembly();
      assembly.add(
        new VoxelGridPlacement(
          new VoxelGrid(placement.grid.size, placement.grid.copyData()),
        ),
      );
      const rig = new Rig();
      rig.addPart(new Part("root", assembly));
      return new ObjectInstance(
        source.placementsView.length === 1 ? id : `${id}#${index}`,
        new ObjectDefinition(assetUrl, rig),
        composeTransform(transform, placement.transform),
      );
    });
  }

  private async loadAsset(
    url: string,
    ancestors: Set<string>,
  ): Promise<VoxelAssembly> {
    if (ancestors.has(url))
      throw new Error(`Circular voxel asset reference: ${url}`);
    const cached = this.assetPromises.get(url);
    if (cached) return cached;

    const nextAncestors = new Set(ancestors);
    nextAncestors.add(url);
    const promise = this.fetchYaml<GridAsset | AssemblyAsset>(url).then(
      async (asset) => {
        if (asset.version !== 1)
          throw new Error(`Unsupported voxel asset version: ${asset.version}`);
        if (asset.kind === "voxel-grid") return this.loadGrid(asset);
        if (asset.kind === "voxel-assembly") {
          const assembly = new VoxelAssembly();
          const childAssemblies = await Promise.all(
            asset.placements.map(async (placement) => {
              if (!placement.asset)
                throw new TypeError("Assembly placements require an asset URL");
              const childUrl = new URL(placement.asset, url).toString();
              return {
                child: await this.loadAsset(childUrl, nextAncestors),
                transform: toTransform(placement.transform),
              };
            }),
          );
          for (const { child, transform } of childAssemblies) {
            for (const childPlacement of child.placementsView) {
              assembly.add(
                new VoxelGridPlacement(
                  childPlacement.grid,
                  composeTransform(transform, childPlacement.transform),
                ),
              );
            }
          }
          return assembly;
        }
        throw new TypeError("Unknown voxel asset kind");
      },
    );
    this.assetPromises.set(url, promise);
    try {
      return await promise;
    } catch (error) {
      this.assetPromises.delete(url);
      throw error;
    }
  }

  private loadGrid(asset: GridAsset): VoxelAssembly {
    assertTuple(asset.size, 3, "Grid size");
    const grid = new VoxelGrid({
      x: asset.size[0]!,
      y: asset.size[1]!,
      z: asset.size[2]!,
    });
    if (!Array.isArray(asset.boxes))
      throw new TypeError("Voxel grid boxes must be an array");
    for (const box of asset.boxes) {
      assertTuple(box.from, 3, "Box from");
      assertTuple(box.to, 3, "Box to");
      const from = box.from;
      const to = box.to;
      const dimensions = [asset.size[0]!, asset.size[1]!, asset.size[2]!];
      for (let axis = 0; axis < 3; axis += 1) {
        if (
          !Number.isInteger(from[axis]) ||
          !Number.isInteger(to[axis]) ||
          from[axis]! < 0 ||
          to[axis]! < from[axis]! ||
          to[axis]! > dimensions[axis]!
        ) {
          throw new RangeError("Voxel box coordinates are outside the grid");
        }
      }
      if (
        !Number.isInteger(box.material) ||
        box.material < 0 ||
        box.material > 0xffff
      ) {
        throw new RangeError(
          "Voxel material must be an unsigned 16-bit integer",
        );
      }
      for (let z = box.from[2]!; z < box.to[2]!; z += 1) {
        for (let y = box.from[1]!; y < box.to[1]!; y += 1) {
          for (let x = box.from[0]!; x < box.to[0]!; x += 1)
            grid.set(x, y, z, box.material);
        }
      }
    }
    const assembly = new VoxelAssembly();
    assembly.add(new VoxelGridPlacement(grid));
    return assembly;
  }

  private async fetchYaml<T>(url: string): Promise<T> {
    const response = await this.fetchText(url);
    if (!response.ok)
      throw new Error(`Failed to load ${url}: HTTP ${response.status}`);
    const content = await response.text();
    return parse(content) as T;
  }

  private validateCamera(camera: SceneCamera): void {
    if (!camera) throw new TypeError("Scene camera settings are required");
    assertTuple(camera.position, 3, "Camera position");
    assertTuple(camera.target, 3, "Camera target");
    if (
      ![camera.fov, camera.near, camera.far].every(Number.isFinite) ||
      !(
        camera.fov > 0 &&
        camera.fov < 180 &&
        camera.near > 0 &&
        camera.far > camera.near
      )
    ) {
      throw new RangeError("Invalid camera projection settings");
    }
  }
}
