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
): MovementDirection {
  const horizontalLength = Math.hypot(cameraForward.x, cameraForward.y);
  if (horizontalLength === 0) return { x: 0, y: 0, z: 0 };

  const forward = {
    x: cameraForward.x / horizontalLength,
    y: cameraForward.y / horizontalLength,
    z: 0,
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
    z: 0,
  };
}

/** Maximum speed for the first-person camera to follow the character's facing direction. */
export const FIRST_PERSON_TURN_RATE = Math.PI;

/** Moves an angle toward its target along the shortest arc, with a per-frame limit. */
export function approachAngle(
  current: number,
  target: number,
  maxDelta: number,
): number {
  const difference = Math.atan2(
    Math.sin(target - current),
    Math.cos(target - current),
  );
  return current + Math.max(-maxDelta, Math.min(maxDelta, difference));
}
