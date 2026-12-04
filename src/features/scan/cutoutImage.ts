import { fitWithin, opaqueBounds, rotatedSize } from '../../domain/cutout';
import { boxPixels, type Box } from '../../domain/measure';

const MAX_SIDE = 1024;

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    // WebP keeps the see-through background at a fraction of PNG's size. A browser that cannot
    // write WebP falls back to PNG by itself.
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The cut-out could not be saved.'))),
      'image/webp',
      0.92,
    );
  });
}

/**
 * Turns a background-removed picture into the stored cut-out: rotated by `degrees`, trimmed to
 * the flower itself with no empty margin, and shrunk to a size the design canvas can move fast.
 */
export async function finishCutout(removed: Blob, degrees: number): Promise<Blob> {
  const bitmap = await createImageBitmap(removed);
  try {
    const size = rotatedSize(bitmap.width, bitmap.height, degrees);
    const turned = document.createElement('canvas');
    turned.width = size.width;
    turned.height = size.height;
    const context = turned.getContext('2d', { willReadFrequently: true })!;
    context.translate(size.width / 2, size.height / 2);
    context.rotate((degrees * Math.PI) / 180);
    context.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);

    const pixels = context.getImageData(0, 0, size.width, size.height);
    const bounds = opaqueBounds(pixels.data, size.width, size.height, 24, 2);
    if (!bounds) throw new Error('Nothing was left after removing the background.');

    const fitted = fitWithin(bounds.width, bounds.height, MAX_SIDE);
    const output = document.createElement('canvas');
    output.width = fitted.width;
    output.height = fitted.height;
    output
      .getContext('2d')!
      .drawImage(
        turned,
        bounds.x,
        bounds.y,
        bounds.width,
        bounds.height,
        0,
        0,
        fitted.width,
        fitted.height,
      );
    return await toBlob(output);
  } finally {
    bitmap.close();
  }
}

/**
 * Cuts the boxed part out of a photo, as a picture for the design canvas: just the item, so it
 * is drawn at its measured size, with the background still in. Shrunk like a cut-out.
 */
export async function cropPhoto(photo: Blob, box: Box): Promise<Blob> {
  const bitmap = await createImageBitmap(photo, { imageOrientation: 'from-image' });
  try {
    const pixels = boxPixels(box, bitmap.width, bitmap.height);
    if (!pixels) throw new Error('The box has no size.');
    const fitted = fitWithin(pixels.width, pixels.height, MAX_SIDE);
    const output = document.createElement('canvas');
    output.width = fitted.width;
    output.height = fitted.height;
    output
      .getContext('2d')!
      .drawImage(bitmap, pixels.x, pixels.y, pixels.width, pixels.height, 0, 0, fitted.width, fitted.height);
    return await toBlob(output);
  } finally {
    bitmap.close();
  }
}
