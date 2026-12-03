export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The smallest box holding every pixel that is not see-through, so a cut-out can be trimmed
 * to the flower itself. `rgba` is 4 bytes per pixel, row by row. Faint pixels below
 * `threshold` (0 to 255) are ignored, since background removal leaves a barely visible haze.
 * Returns null when nothing is left.
 */
export function opaqueBounds(
  rgba: ArrayLike<number>,
  width: number,
  height: number,
  threshold = 24,
  padding = 0,
): Bounds | null {
  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (rgba[(y * width + x) * 4 + 3] >= threshold) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  if (right < 0) return null;
  const x = Math.max(0, left - padding);
  const y = Math.max(0, top - padding);
  return {
    x,
    y,
    width: Math.min(width, right + 1 + padding) - x,
    height: Math.min(height, bottom + 1 + padding) - y,
  };
}

/** A size scaled down, never up, so its longer side is at most `maxSide`. */
export function fitWithin(width: number, height: number, maxSide: number): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** The size of the upright box that holds a `width` by `height` picture turned by `degrees`. */
export function rotatedSize(width: number, height: number, degrees: number): { width: number; height: number } {
  const radians = (degrees * Math.PI) / 180;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  return {
    width: Math.ceil(width * cos + height * sin - 1e-9),
    height: Math.ceil(width * sin + height * cos - 1e-9),
  };
}
