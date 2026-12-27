import type { Vector3Tuple } from "../math/transform-document.ts";

export type MotionTarget =
  | { readonly type: "part"; readonly name: string }
  | { readonly type: "joint"; readonly name: string };

export type MotionValue = number | Vector3Tuple;

export interface MotionKeyframeDefinition {
  readonly time: number;
  readonly value: MotionValue;
  readonly interpolation?: "linear" | "smooth" | "step";
}

export interface MotionTrackDefinition {
  readonly target: MotionTarget;
  readonly property:
    "position" | "rotation" | "scale" | "jointValue" | "opacity";
  readonly keyframes: readonly MotionKeyframeDefinition[];
}

export interface MotionDefinition {
  readonly id: string;
  readonly duration: number;
  readonly loop: boolean;
  readonly tracks: readonly MotionTrackDefinition[];
}
