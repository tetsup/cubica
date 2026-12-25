export const CHARACTER_MOVE_SPEED = 5;

export type MovementInput = {
  x: number;
  y: number;
};

/** Combines digital keyboard input and analog joystick input into a unit-limited vector. */
export function combineMovementInput(
  keyboard: MovementInput,
  joystick: MovementInput,
): MovementInput {
  const x = keyboard.x + joystick.x;
  const y = keyboard.y + joystick.y;
  const length = Math.hypot(x, y);
  if (length <= 1) return { x, y };
  return { x: x / length, y: y / length };
}

export type MovementDirection = {
  x: number;
  y: number;
  z: number;
};

/** Converts stick axes into world movement using the camera's forward direction. */
export function cameraRelativeMovement(
  input: MovementInput,
  cameraForward: MovementDirection,
  includeVertical: boolean,
): MovementDirection {
  const horizontalLength = Math.hypot(cameraForward.x, cameraForward.y);
  const forwardLength = includeVertical
    ? Math.hypot(horizontalLength, cameraForward.z)
    : horizontalLength;
  if (forwardLength === 0) return { x: 0, y: 0, z: 0 };

  const forward = {
    x: cameraForward.x / forwardLength,
    y: cameraForward.y / forwardLength,
    z: includeVertical ? cameraForward.z / forwardLength : 0,
  };
  const rightLength = horizontalLength || 1;
  const right = {
    x: horizontalLength ? cameraForward.y / rightLength : 1,
    y: horizontalLength ? -cameraForward.x / rightLength : 0,
    z: 0,
  };

  return {
    x: right.x * input.x + forward.x * input.y,
    y: right.y * input.x + forward.y * input.y,
    z: forward.z * input.y,
  };
}
