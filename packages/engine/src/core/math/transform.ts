export interface Vector3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface Quaternion {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
}

export interface Transform {
  readonly position: Vector3;
  readonly rotation: Quaternion;
  readonly scale: Vector3;
}

export const ZERO: Vector3 = { x: 0, y: 0, z: 0 };
export const ONE: Vector3 = { x: 1, y: 1, z: 1 };
export const IDENTITY_ROTATION: Quaternion = { x: 0, y: 0, z: 0, w: 1 };

export function identityTransform(): Transform {
  return {
    position: { ...ZERO },
    rotation: { ...IDENTITY_ROTATION },
    scale: { ...ONE },
  };
}

export function validateTransform(transform: Transform): void {
  const values = [
    transform.position.x,
    transform.position.y,
    transform.position.z,
    transform.rotation.x,
    transform.rotation.y,
    transform.rotation.z,
    transform.rotation.w,
    transform.scale.x,
    transform.scale.y,
    transform.scale.z,
  ];

  if (!values.every(Number.isFinite)) {
    throw new RangeError("Transform components must be finite numbers");
  }

  if (
    transform.scale.x === 0 ||
    transform.scale.y === 0 ||
    transform.scale.z === 0
  ) {
    throw new RangeError("Transform scale components must be non-zero");
  }

  const { x, y, z, w } = transform.rotation;
  const length = Math.hypot(x, y, z, w);
  if (length === 0) {
    throw new RangeError("Transform rotation must be a non-zero quaternion");
  }
}

export function copyTransform(transform: Transform): Transform {
  return {
    position: { ...transform.position },
    rotation: { ...transform.rotation },
    scale: { ...transform.scale },
  };
}
