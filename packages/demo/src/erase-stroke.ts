export type PointerPoint = { x: number; y: number };

/** Samples a pointer segment densely enough to avoid skipping narrow targets. */
export function samplePointerSegment(
  start: PointerPoint,
  end: PointerPoint,
  maxSpacing = 2,
): PointerPoint[] {
  if (!Number.isFinite(maxSpacing) || maxSpacing <= 0) {
    throw new RangeError("Maximum pointer spacing must be positive");
  }
  const distance = Math.hypot(end.x - start.x, end.y - start.y);
  const steps = Math.max(1, Math.ceil(distance / maxSpacing));
  return Array.from({ length: steps }, (_, index) => {
    const progress = (index + 1) / steps;
    return {
      x: start.x + (end.x - start.x) * progress,
      y: start.y + (end.y - start.y) * progress,
    };
  });
}
