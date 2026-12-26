export type GridPoint = readonly [number, number, number];
export type PlaneFill = "fill" | "frame";
export type RangeAxes = "x" | "y" | "z" | "xy" | "yz" | "xz" | "xyz";

const axisIndices: Record<RangeAxes, readonly number[]> = {
  x: [0],
  y: [1],
  z: [2],
  xy: [0, 1],
  yz: [1, 2],
  xz: [0, 2],
  xyz: [0, 1, 2],
};

/** Builds a line, plane, or volume within the selected axes. */
export function buildRangeCells(
  start: GridPoint,
  end: GridPoint,
  axes: RangeAxes,
  fill: PlaneFill,
): [number, number, number][] {
  const selectedAxes = axisIndices[axes];
  const bounds = selectedAxes.map((axis) => [
    Math.min(start[axis]!, end[axis]!),
    Math.max(start[axis]!, end[axis]!),
  ]);
  const min = [start[0], start[1], start[2]];
  const max = [start[0], start[1], start[2]];
  selectedAxes.forEach((axis, index) => {
    min[axis] = bounds[index]![0]!;
    max[axis] = bounds[index]![1]!;
  });

  const cells: [number, number, number][] = [];
  for (let x = min[0]!; x <= max[0]!; x += 1) {
    for (let y = min[1]!; y <= max[1]!; y += 1) {
      for (let z = min[2]!; z <= max[2]!; z += 1) {
        const coordinate = [x, y, z];
        const isBoundary =
          selectedAxes.length === 1 ||
          selectedAxes.some(
            (axis) =>
              coordinate[axis] === min[axis] || coordinate[axis] === max[axis],
          );
        if (fill === "frame" && !isBoundary) continue;
        cells.push([x, y, z]);
      }
    }
  }
  return cells;
}
