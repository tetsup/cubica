export type WorldEditPlacement = {
  position: [number, number, number];
  materialId: number;
};

export type WorldEditDocument = {
  version: 1;
  placements: WorldEditPlacement[];
};

export function adjacentCell(
  point: readonly [number, number, number],
  normal: readonly [number, number, number],
): [number, number, number] {
  const epsilon = 1e-4;
  return [
    Math.floor(point[0] + normal[0] * epsilon),
    Math.floor(point[1] + normal[1] * epsilon),
    Math.floor(point[2] + normal[2] * epsilon),
  ];
}

export function advancePlacementCell(
  point: readonly [number, number, number],
  normal: readonly [number, number, number],
): [number, number, number] {
  return [
    point[0] + Math.round(normal[0]),
    point[1] + Math.round(normal[1]),
    point[2] + Math.round(normal[2]),
  ];
}

export function isWorldEditDocument(
  value: unknown,
): value is WorldEditDocument {
  if (!value || typeof value !== "object") return false;
  const document = value as Partial<WorldEditDocument>;
  return (
    document.version === 1 &&
    Array.isArray(document.placements) &&
    document.placements.every(
      (placement) =>
        !!placement &&
        Array.isArray(placement.position) &&
        placement.position.length === 3 &&
        placement.position.every(Number.isFinite) &&
        placement.position.every(Number.isInteger) &&
        Number.isInteger(placement.materialId) &&
        placement.materialId > 0 &&
        placement.materialId <= 0xffff,
    )
  );
}
