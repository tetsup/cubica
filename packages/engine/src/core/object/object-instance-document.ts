import type {
  TransformDocument,
  Vector3Tuple,
} from "../math/transform-document.ts";
import type { ObjectPropertyValue } from "./object-definition-document.ts";

/** Placement describes initial placement only; runtime movement is not restricted by this mode. */
export type ObjectPlacementDefinition =
  | {
      readonly mode: "grid";
      readonly position: Vector3Tuple;
      readonly rotation?: 0 | 90 | 180 | 270;
    }
  | {
      readonly mode: "free";
      readonly transform: TransformDocument;
    };

export interface ObjectInstanceDocument {
  readonly id: string;
  readonly object: string;
  readonly placement: ObjectPlacementDefinition;
  readonly initialState?: Readonly<Record<string, ObjectPropertyValue>>;
  readonly variant?: string;
  readonly parameters?: Readonly<Record<string, string | number | boolean>>;
}

export interface ObjectInstanceSaveData {
  readonly id: string;
  readonly transform: TransformDocument;
  readonly state: Readonly<Record<string, ObjectPropertyValue>>;
  readonly variant?: string;
  readonly parameters?: Readonly<Record<string, string | number | boolean>>;
  readonly componentState?: Readonly<
    Record<string, Readonly<Record<string, ObjectPropertyValue>>>
  >;
}
