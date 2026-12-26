export type GridPoint = readonly [number, number, number];
export type PlaneAxis = 0 | 1 | 2;
export type PlaneFill = "fill" | "frame";

/** Returns the axis normal to an axis-aligned voxel face. */
export function getPlaneAxis(
  normal: GridPoint,
): { axis: PlaneAxis; direction: -1 | 1 } | undefined {
  const axis = normal.findIndex((value) => Math.abs(value) === 1);
  if (
    axis < 0 ||
    normal.some((value, index) => index !== axis && value !== 0)
  ) {
    return undefined;
  }
  return { axis: axis as PlaneAxis, direction: normal[axis]! as -1 | 1 };
}

/** Creates a filled or framed rectangle on the plane through start. */
export function buildPlaneCells(
  start: GridPoint,
  end: GridPoint,
  normalAxis: PlaneAxis,
  fill: PlaneFill,
): [number, number, number][] {
  const axes = ([0, 1, 2] as const).filter((axis) => axis !== normalAxis);
  const [u, v] = axes;
  const minU = Math.min(start[u], end[u]);
  const maxU = Math.max(start[u], end[u]);
  const minV = Math.min(start[v], end[v]);
  const maxV = Math.max(start[v], end[v]);
  const cells: [number, number, number][] = [];

  for (let first = minU; first <= maxU; first += 1) {
    for (let second = minV; second <= maxV; second += 1) {
      if (
        fill === "frame" &&
        first !== minU &&
        first !== maxU &&
        second !== minV &&
        second !== maxV
      ) {
        continue;
      }
      const cell: [number, number, number] = [...start];
      cell[u] = first;
      cell[v] = second;
      cells.push(cell);
    }
  }
  return cells;
}

/** Extrudes a plane in its selected normal direction, including the base face. */
export function extrudePlaneCells(
  planeCells: readonly GridPoint[],
  normalAxis: PlaneAxis,
  direction: -1 | 1,
  endCoordinate: number,
): [number, number, number][] {
  if (planeCells.length === 0) return [];
  const startCoordinate = planeCells[0]![normalAxis];
  const depth = Math.max(
    0,
    Math.floor((endCoordinate - startCoordinate) * direction),
  );
  const cells: [number, number, number][] = [];
  for (let offset = 0; offset <= depth; offset += 1) {
    for (const source of planeCells) {
      const cell: [number, number, number] = [...source];
      cell[normalAxis] = startCoordinate + offset * direction;
      cells.push(cell);
    }
  }
  return cells;
}
