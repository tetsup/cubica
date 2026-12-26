export type MovementInput = {
  x: number;
  y: number;
};

/** Combines keyboard and joystick axes, limiting the resulting magnitude to one. */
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
