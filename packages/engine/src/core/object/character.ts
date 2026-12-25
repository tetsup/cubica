import type { Vector3 } from "../math/transform.ts";
import type { VoxelAssembly } from "../voxel/voxel-assembly.ts";

export interface CharacterNodeDefinition {
  readonly id: string;
  readonly parent?: string;
  readonly position: Vector3;
  readonly rotation: Vector3;
  readonly assetOffset?: Vector3;
  readonly asset?: VoxelAssembly;
}

export interface MotionKeyframe {
  readonly time: number;
  readonly value: Vector3;
  readonly interpolation?: "linear" | "smooth" | "step";
}

export interface MotionTrack {
  readonly target: string;
  readonly property: "position" | "rotation";
  readonly keyframes: readonly MotionKeyframe[];
}

export type MotionActivation =
  | { readonly type: "always" }
  | { readonly type: "moving"; readonly minSpeed?: number };

export interface MotionClipDefinition {
  readonly id: string;
  readonly activation: MotionActivation;
  readonly duration: number;
  readonly loop: boolean;
  readonly playback: "time" | "movement";
  readonly cycleDistance?: number;
  readonly tracks: readonly MotionTrack[];
}

export interface CharacterDefinition {
  readonly id: string;
  readonly nodes: readonly CharacterNodeDefinition[];
  readonly motions: readonly MotionClipDefinition[];
}

export interface CharacterNodePose {
  position: Vector3;
  rotation: Vector3;
}

export class CharacterAnimationPlayer {
  private readonly elapsed = new Map<string, number>();
  constructor(private readonly definition: CharacterDefinition) {
    this.validate();
  }

  update(
    deltaSeconds: number,
    speed: number,
    distanceMoved: number,
  ): Map<string, CharacterNodePose> {
    if (
      ![deltaSeconds, speed, distanceMoved].every(Number.isFinite) ||
      deltaSeconds < 0 ||
      speed < 0 ||
      distanceMoved < 0
    ) {
      throw new RangeError(
        "Animation time, speed, and distance must be non-negative finite numbers",
      );
    }

    const poses = new Map<string, CharacterNodePose>();
    for (const node of this.definition.nodes) {
      poses.set(node.id, {
        position: { ...node.position },
        rotation: { ...node.rotation },
      });
    }

    for (const clip of this.definition.motions) {
      const active =
        clip.activation.type === "always" ||
        speed > (clip.activation.minSpeed ?? 0);
      const previous = this.elapsed.get(clip.id) ?? 0;
      if (!active) {
        this.elapsed.set(clip.id, 0);
        continue;
      }
      const advance =
        clip.playback === "movement"
          ? (distanceMoved / (clip.cycleDistance ?? 2.4)) * clip.duration
          : deltaSeconds;
      let elapsed = previous + advance;
      if (clip.loop) elapsed %= clip.duration;
      else elapsed = Math.min(elapsed, clip.duration);
      this.elapsed.set(clip.id, elapsed);

      for (const track of clip.tracks) {
        const value = sampleTrack(track.keyframes, elapsed);
        const pose = poses.get(track.target)!;
        if (track.property === "position") {
          pose.position = add(pose.position, value);
        } else {
          pose.rotation = add(pose.rotation, value);
        }
      }
    }
    return poses;
  }

  reset(): void {
    this.elapsed.clear();
  }

  private validate(): void {
    if (!this.definition.id.trim())
      throw new TypeError("Character ID must not be empty");
    const ids = new Set<string>();
    for (const node of this.definition.nodes) {
      if (!node.id.trim() || ids.has(node.id))
        throw new TypeError(`Invalid or duplicate character node: ${node.id}`);
      ids.add(node.id);
      if (
        ![
          node.position.x,
          node.position.y,
          node.position.z,
          node.rotation.x,
          node.rotation.y,
          node.rotation.z,
        ].every(Number.isFinite)
      ) {
        throw new TypeError(
          `Character node ${node.id} has invalid transform values`,
        );
      }
    }
    const parents = new Map(
      this.definition.nodes.map((node) => [node.id, node.parent]),
    );
    for (const node of this.definition.nodes) {
      if (node.parent && !ids.has(node.parent))
        throw new Error(`Missing parent node ${node.parent} for ${node.id}`);
      const visited = new Set<string>([node.id]);
      let parent = node.parent;
      while (parent) {
        if (visited.has(parent))
          throw new Error("Character skeleton must not contain cycles");
        visited.add(parent);
        parent = parents.get(parent);
      }
    }
    const clipIds = new Set<string>();
    for (const clip of this.definition.motions) {
      if (!clip.id.trim() || clipIds.has(clip.id))
        throw new TypeError(`Invalid or duplicate motion clip: ${clip.id}`);
      clipIds.add(clip.id);
      if (
        !Number.isFinite(clip.duration) ||
        clip.duration <= 0 ||
        (clip.cycleDistance !== undefined &&
          (!Number.isFinite(clip.cycleDistance) || clip.cycleDistance <= 0)) ||
        (clip.activation.type === "moving" &&
          clip.activation.minSpeed !== undefined &&
          (!Number.isFinite(clip.activation.minSpeed) ||
            clip.activation.minSpeed < 0))
      )
        throw new RangeError(`Invalid motion clip settings: ${clip.id}`);
      if (clip.playback !== "time" && clip.playback !== "movement")
        throw new TypeError(`Invalid playback mode in motion clip: ${clip.id}`);
      for (const track of clip.tracks) {
        if (!ids.has(track.target))
          throw new Error(
            `Motion ${clip.id} targets unknown node: ${track.target}`,
          );
        if (track.keyframes.length === 0)
          throw new TypeError(`Motion track ${track.target} has no keyframes`);
        let previous = -Infinity;
        for (const frame of track.keyframes) {
          if (
            !Number.isFinite(frame.time) ||
            frame.time < 0 ||
            frame.time > clip.duration ||
            frame.time <= previous ||
            ![frame.value.x, frame.value.y, frame.value.z].every(
              Number.isFinite,
            )
          ) {
            throw new TypeError(
              `Motion ${clip.id} has invalid keyframes for ${track.target}`,
            );
          }
          previous = frame.time;
        }
      }
    }
  }
}

function add(a: Vector3, b: Vector3): Vector3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function sampleTrack(frames: readonly MotionKeyframe[], time: number): Vector3 {
  if (time <= frames[0]!.time) return frames[0]!.value;
  const last = frames[frames.length - 1]!;
  if (time >= last.time) return last.value;
  let index = 0;
  while (index < frames.length - 1 && frames[index + 1]!.time < time)
    index += 1;
  const from = frames[index]!;
  const to = frames[index + 1]!;
  const span = to.time - from.time;
  let amount = span === 0 ? 0 : (time - from.time) / span;
  const interpolation = from.interpolation ?? "linear";
  if (interpolation === "step") amount = 0;
  if (interpolation === "smooth") amount = amount * amount * (3 - 2 * amount);
  return {
    x: from.value.x + (to.value.x - from.value.x) * amount,
    y: from.value.y + (to.value.y - from.value.y) * amount,
    z: from.value.z + (to.value.z - from.value.z) * amount,
  };
}
