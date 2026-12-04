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
