/** Pəncərə koordinatlarında: sahəni (və altındakı `below` px-i) görünən zonaya gətirmək üçün lazım olan sürüşmə. 0 = artıq görünür; müsbət = aşağı sürüşdür. */
export function scrollDelta(
  fieldTop: number,
  fieldBottom: number,
  visibleTop: number,
  visibleBottom: number,
  below = 0,
  margin = 16,
): number {
  const wantBottom = fieldBottom + below + margin
  if (wantBottom > visibleBottom) {
    return Math.min(wantBottom - visibleBottom, fieldTop - visibleTop - margin)
  }
  if (fieldTop < visibleTop + margin) {
    return fieldTop - visibleTop - margin
  }
  return 0
}
