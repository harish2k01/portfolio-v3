/**
 * Draws a shape with soft edges. Canvas filters are missing in older versions
 * of Safari, so this draws the shape far off to the side and keeps its shadow.
 */
export function softly(
  g: CanvasRenderingContext2D,
  blur: number,
  color: string,
  shape: () => void,
) {
  const away = 4096;
  g.save();
  g.shadowColor = color;
  g.shadowBlur = blur * 2;
  g.shadowOffsetX = away;
  g.translate(-away, 0);
  shape();
  g.restore();
}
