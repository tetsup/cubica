import type { VoxelGrid } from "@cubica/engine";

export type VoxelCell = [number, number, number];

export interface VoxelClipboard {
  cells: { offset: VoxelCell; material: number }[];
}

const NEIGHBORS: readonly VoxelCell[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

export function findConnectedVoxelCells(
  grid: VoxelGrid,
  start: VoxelCell,
  normalAxis?: 0 | 1 | 2,
): VoxelCell[] {
  const material = grid.get(...start);
  if (material === 0) return [];

  const queue: VoxelCell[] = [[...start]];
  const visited = new Set<string>();
  const result: VoxelCell[] = [];

  while (queue.length > 0) {
    const cell = queue.pop()!;
    const key = cell.join(",");
    if (visited.has(key)) continue;
    visited.add(key);

    if (
      cell[0] < 0 ||
      cell[0] >= grid.size.x ||
      cell[1] < 0 ||
      cell[1] >= grid.size.y ||
      cell[2] < 0 ||
      cell[2] >= grid.size.z ||
      grid.get(...cell) !== material
    ) {
      continue;
    }

    result.push(cell);
    for (const [dx, dy, dz] of NEIGHBORS) {
      if (normalAxis === 0 && dx !== 0) continue;
      if (normalAxis === 1 && dy !== 0) continue;
      if (normalAxis === 2 && dz !== 0) continue;
      queue.push([cell[0] + dx, cell[1] + dy, cell[2] + dz]);
    }
  }

  return result;
}

export function copyVoxelCells(
  grid: VoxelGrid,
  cells: readonly VoxelCell[],
): VoxelClipboard {
  if (cells.length === 0) return { cells: [] };
  const min: VoxelCell = [
    Math.min(...cells.map((cell) => cell[0])),
    Math.min(...cells.map((cell) => cell[1])),
    Math.min(...cells.map((cell) => cell[2])),
  ];
  return {
    cells: cells.map((cell) => ({
      offset: [cell[0] - min[0], cell[1] - min[1], cell[2] - min[2]],
      material: grid.get(...cell),
    })),
  };
}

export function pasteVoxelCells(
  grid: VoxelGrid,
  clipboard: VoxelClipboard,
  anchor: VoxelCell,
): number {
  let pasted = 0;
  for (const cell of clipboard.cells) {
    const target: VoxelCell = [
      anchor[0] + cell.offset[0],
      anchor[1] + cell.offset[1],
      anchor[2] + cell.offset[2],
    ];
    if (
      target[0] < 0 ||
      target[0] >= grid.size.x ||
      target[1] < 0 ||
      target[1] >= grid.size.y ||
      target[2] < 0 ||
      target[2] >= grid.size.z
    ) {
      continue;
    }
    grid.set(...target, cell.material);
    pasted += 1;
  }
  return pasted;
}

export function interpolateVoxelStrokeCells(
  from: VoxelCell,
  to: VoxelCell,
): VoxelCell[] {
  const steps = Math.max(
    Math.abs(to[0] - from[0]),
    Math.abs(to[1] - from[1]),
    Math.abs(to[2] - from[2]),
  );
  const cells: VoxelCell[] = [[...from]];
  const current: VoxelCell = [...from];

  for (let step = 1; step <= steps; step += 1) {
    const ratio = step / steps;
    const target: VoxelCell = [
      Math.round(from[0] + (to[0] - from[0]) * ratio),
      Math.round(from[1] + (to[1] - from[1]) * ratio),
      Math.round(from[2] + (to[2] - from[2]) * ratio),
    ];
    while (current.some((value, axis) => value !== target[axis])) {
      const axis = [0, 1, 2].reduce((best, candidate) =>
        Math.abs(target[candidate]! - current[candidate]!) >
        Math.abs(target[best]! - current[best]!)
          ? candidate
          : best,
      );
      current[axis] += Math.sign(target[axis]! - current[axis]!);
      cells.push([...current]);
    }
  }

  return cells;
}
