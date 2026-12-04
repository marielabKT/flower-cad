/** A point in the room as the phone's AR system reports it, in metres. */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

const INCHES_PER_METRE = 39.3701;

/** The straight-line distance between two points in the room, in inches. */
export function distanceInches(a: Vec3, b: Vec3): number {
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) * INCHES_PER_METRE;
}

/**
 * Where a point in the room appears on the screen, as fractions of its width and height
 * (0,0 is the top left). Null when the point is behind the camera or well off screen.
 * The matrices are the camera's, as 16 numbers in column order, the way AR and 3D graphics
 * hand them over: `view` moves room coordinates into the camera's, `projection` applies its lens.
 */
export function projectToScreen(
  point: Vec3,
  view: ArrayLike<number>,
  projection: ArrayLike<number>,
): { x: number; y: number } | null {
  const transform = (m: ArrayLike<number>, v: [number, number, number, number]) =>
    [0, 1, 2, 3].map((row) => m[row] * v[0] + m[4 + row] * v[1] + m[8 + row] * v[2] + m[12 + row] * v[3]) as [
      number,
      number,
      number,
      number,
    ];
  const clip = transform(projection, transform(view, [point.x, point.y, point.z, 1]));
  if (!(clip[3] > 0)) return null;
  const x = clip[0] / clip[3];
  const y = clip[1] / clip[3];
  if (Math.abs(x) > 1.5 || Math.abs(y) > 1.5) return null;
  return { x: x * 0.5 + 0.5, y: 1 - (y * 0.5 + 0.5) };
}
