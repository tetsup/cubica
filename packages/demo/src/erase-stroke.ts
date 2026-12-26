/** Returns whether a ray hit belongs to the object selected at stroke start. */
export function canEraseStrokeTarget(
  activeTarget: string | undefined,
  candidateTarget: string,
): boolean {
  return activeTarget === undefined || activeTarget === candidateTarget;
}
