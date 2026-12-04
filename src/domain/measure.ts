/** A spot on a photo, as a fraction of its width (x) and height (y), each from 0 to 1. */
export interface Point {
  x: number;
  y: number;
}

/** Things of a known size that are easy to put next to an item. Lengths are in inches. */
export const REFERENCES = [
  { id: 'card', label: 'Credit or debit card, long edge', inches: 3.37 },
  { id: 'bill', label: 'Dollar bill, long edge', inches: 6.14 },
  { id: 'letter-short', label: 'Letter paper, short edge', inches: 8.5 },
  { id: 'letter-long', label: 'Letter paper, long edge', inches: 11 },
] as const;

/**
 * Measures a box drawn on a photo, using a line drawn along something of known length in the
 * same photo. Both must be at the same distance from the camera for the answer to be right.
 * Returns null while the line has no length or the reference length is not a positive number.
 */
export function measureBox(input: {
  refA: Point;
  refB: Point;
  boxA: Point;
  boxB: Point;
  /** The photo's size in pixels; only its proportions matter. */
  imageWidth: number;
  imageHeight: number;
  referenceInches: number;
}): { widthIn: number; heightIn: number } | null {
  const { refA, refB, boxA, boxB, imageWidth, imageHeight, referenceInches } = input;
  const referencePixels = Math.hypot((refB.x - refA.x) * imageWidth, (refB.y - refA.y) * imageHeight);
  if (!(referenceInches > 0) || !(referencePixels >= 1)) return null;
  const pixelsPerInch = referencePixels / referenceInches;
  return {
    widthIn: (Math.abs(boxB.x - boxA.x) * imageWidth) / pixelsPerInch,
    heightIn: (Math.abs(boxB.y - boxA.y) * imageHeight) / pixelsPerInch,
  };
}

/** 9.14 becomes 9.1. A tape measure is not more exact than this, and a photo certainly is not. */
export function roundToTenth(inches: number): number {
  return Math.round(inches * 10) / 10;
}

/** A part of a photo to look at, as fractions of its width and height, each from 0 to 1. */
export interface Crop {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The whole photo. */
export const WHOLE_PHOTO: Crop = { x: 0, y: 0, width: 1, height: 1 };

/** A crop no smaller than this on either side, so it can always be seen and dragged. */
export const MIN_CROP_SIDE = 0.05;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/**
 * The crop between two dragged corners, whichever way round they are. A crop thinner than
 * `MIN_CROP_SIDE` on a side is widened to it, kept inside the photo.
 */
export function cropFromCorners(a: Point, b: Point): Crop {
  const side = (from: number, to: number) => {
    let start = clamp01(Math.min(from, to));
    let length = clamp01(Math.max(from, to)) - start;
    if (length < MIN_CROP_SIDE) {
      length = MIN_CROP_SIDE;
      start = Math.min(start, 1 - MIN_CROP_SIDE);
    }
    return { start, length };
  };
  const horizontal = side(a.x, b.x);
  const vertical = side(a.y, b.y);
  return { x: horizontal.start, y: vertical.start, width: horizontal.length, height: vertical.length };
}

/**
 * The crop that just takes in every given spot, with a margin around them, so the handles start
 * inside it. Falls back to the whole photo when there are no spots.
 */
export function cropAround(points: Point[], margin = 0.06): Crop {
  if (points.length === 0) return WHOLE_PHOTO;
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  return cropFromCorners(
    { x: Math.min(...xs) - margin, y: Math.min(...ys) - margin },
    { x: Math.max(...xs) + margin, y: Math.max(...ys) + margin },
  );
}

/** Where a spot on the whole photo falls within the crop, as fractions of the crop. */
export function toCropped(point: Point, crop: Crop): Point {
  return { x: (point.x - crop.x) / crop.width, y: (point.y - crop.y) / crop.height };
}

/** The spot on the whole photo that a fraction of the crop points at. */
export function fromCropped(point: Point, crop: Crop): Point {
  return { x: crop.x + point.x * crop.width, y: crop.y + point.y * crop.height };
}

/** The nearest spot inside the crop, so a handle never ends up where it cannot be seen. */
export function clampToCrop(point: Point, crop: Crop): Point {
  return {
    x: Math.min(crop.x + crop.width, Math.max(crop.x, point.x)),
    y: Math.min(crop.y + crop.height, Math.max(crop.y, point.y)),
  };
}
