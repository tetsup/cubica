import type { AssemblyDefinition } from "./assembly-definition.ts";
import type { MotionDefinition } from "../motion/motion-definition.ts";
import type {
  EventDefinition,
  MethodDefinition,
  ObjectScriptDefinition,
} from "../script/object-script.ts";
import type { Vector3Tuple } from "../math/transform-document.ts";

export type ObjectPropertyValue = string | number | boolean | Vector3Tuple;
export type ObjectValueType = "string" | "number" | "boolean" | "vector3";

export interface PropertyDefinition {
  readonly type: ObjectValueType;
  readonly default: ObjectPropertyValue;
  readonly description?: string;
}

export interface StateDefinition {
  readonly type: ObjectValueType;
  readonly initial: ObjectPropertyValue;
  readonly description?: string;
}

export interface CollisionDefinition {
  readonly enabled: boolean;
  readonly shape: "box";
  readonly size: Vector3Tuple;
}

export interface LightComponentDefinition {
  readonly type: "light";
  readonly kind: "point" | "spot";
  readonly enabled?: boolean;
  readonly color: string;
  readonly intensity: number;
  readonly range: number;
}

export interface SoundComponentDefinition {
  readonly type: "sound";
  readonly source: string;
  readonly volume?: number;
  readonly loop?: boolean;
}

export interface ParticleComponentDefinition {
  readonly type: "particle";
  readonly effect: string;
  readonly enabled?: boolean;
}

export type ObjectComponentDefinition =
  | LightComponentDefinition
  | SoundComponentDefinition
  | ParticleComponentDefinition;

export interface ObjectDefinitionDocument {
  readonly version: 1;
  readonly kind: "object-definition";
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly collision?: CollisionDefinition;
  /** Assembly is embedded by value; it does not link to external Part assets. */
  readonly assembly?: AssemblyDefinition;
  readonly properties?: Readonly<Record<string, PropertyDefinition>>;
  readonly states?: Readonly<Record<string, StateDefinition>>;
  readonly components?: Readonly<Record<string, ObjectComponentDefinition>>;
  readonly methods?: Readonly<Record<string, MethodDefinition>>;
  readonly events?: Readonly<Record<string, EventDefinition>>;
  readonly scripts?: ObjectScriptDefinition;
  readonly motions?: Readonly<Record<string, MotionDefinition>>;
}
