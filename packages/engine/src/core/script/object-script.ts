import type { Vector3Tuple } from "../math/transform-document.ts";

export type ScriptPrimitive = string | number | boolean | null;

export type ScriptExpression =
  | ScriptPrimitive
  | Vector3Tuple
  | { readonly state: string }
  | { readonly property: string }
  | { readonly parameter: string }
  | { readonly argument: string }
  | { readonly not: ScriptExpression }
  | { readonly equals: readonly [ScriptExpression, ScriptExpression] }
  | { readonly lessThan: readonly [ScriptExpression, ScriptExpression] }
  | { readonly greaterThan: readonly [ScriptExpression, ScriptExpression] }
  | { readonly add: readonly ScriptExpression[] }
  | { readonly subtract: readonly [ScriptExpression, ScriptExpression] }
  | { readonly multiply: readonly ScriptExpression[] };

export type PartProperty =
  "visible" | "opacity" | "position" | "rotation" | "scale";

export type ScriptInstruction =
  | {
      readonly setState: {
        readonly name: string;
        readonly value: ScriptExpression;
      };
    }
  | {
      readonly setPart: {
        readonly part: string;
        readonly property: PartProperty;
        readonly value: ScriptExpression;
      };
    }
  | {
      readonly setJoint: {
        readonly joint: string;
        readonly value: ScriptExpression;
      };
    }
  | {
      readonly setComponent: {
        readonly component: string;
        readonly property: string;
        readonly value: ScriptExpression;
      };
    }
  | {
      readonly setTransform: {
        readonly property: "position" | "rotation" | "scale";
        readonly value: ScriptExpression;
      };
    }
  | {
      readonly playMotion: { readonly motion: string; readonly loop?: boolean };
    }
  | {
      readonly callMethod: {
        readonly method: string;
        readonly arguments?: Readonly<Record<string, ScriptExpression>>;
      };
    }
  | {
      readonly emit: {
        readonly event: string;
        readonly payload?: Readonly<Record<string, ScriptExpression>>;
      };
    }
  | { readonly wait: { readonly seconds: ScriptExpression } }
  | {
      readonly if: {
        readonly condition: ScriptExpression;
        readonly then: readonly ScriptInstruction[];
        readonly else?: readonly ScriptInstruction[];
      };
    };

export interface ScriptParameterDefinition {
  readonly type: "number" | "boolean" | "string";
  readonly required?: boolean;
  readonly default?: ScriptPrimitive;
}

export interface MethodDefinition {
  readonly parameters?: Readonly<Record<string, ScriptParameterDefinition>>;
}

export interface EventDefinition {
  readonly parameters?: Readonly<Record<string, ScriptParameterDefinition>>;
}

export interface ObjectScriptDefinition {
  readonly methods?: Readonly<Record<string, readonly ScriptInstruction[]>>;
  readonly events?: Readonly<Record<string, readonly ScriptInstruction[]>>;
}
