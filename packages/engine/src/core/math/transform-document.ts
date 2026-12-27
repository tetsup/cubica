export type Vector3Tuple = readonly [number, number, number];
export type QuaternionTuple = readonly [number, number, number, number];

/** Tuple-based representation used in YAML documents. */
export interface TransformDocument {
  readonly position?: Vector3Tuple;
  readonly rotation?: QuaternionTuple;
  readonly scale?: Vector3Tuple;
}
