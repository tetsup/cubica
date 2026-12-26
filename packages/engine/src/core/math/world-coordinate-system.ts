/** The engine uses a right-handed coordinate system with Z as the up axis. */
export const WORLD_UP = Object.freeze({ x: 0, y: 0, z: 1 });

/** World angles are degrees, measured counterclockwise from the positive X axis. */
export const WORLD_ANGLE_ZERO_DIRECTION = Object.freeze({ x: 1, y: 0 });

/** Converts a world angle in degrees to a horizontal unit direction. */
export function worldDirectionFromAngle(angle: number): {
  x: number;
  y: number;
} {
  const radians = (angle * Math.PI) / 180;
  return { x: Math.cos(radians), y: Math.sin(radians) };
}
