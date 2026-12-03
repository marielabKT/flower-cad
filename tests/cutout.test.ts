import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/data/db';
import { addItem, getImage, getItem, removeCutout, saveCutout, updateItem } from '../src/data/items';
import { fitWithin, opaqueBounds, rotatedSize } from '../src/domain/cutout';

/** A see-through picture with one solid rectangle, as background removal would leave it. */
function picture(width: number, height: number, solid?: { x: number; y: number; w: number; h: number; alpha?: number }) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  if (solid) {
    for (let y = solid.y; y < solid.y + solid.h; y += 1) {
      for (let x = solid.x; x < solid.x + solid.w; x += 1) {
        rgba[(y * width + x) * 4 + 3] = solid.alpha ?? 255;
      }
    }
  }
  return rgba;
}

describe('opaqueBounds', () => {
  it('finds the box around what is left', () => {
    expect(opaqueBounds(picture(20, 10, { x: 5, y: 2, w: 8, h: 3 }), 20, 10)).toEqual({ x: 5, y: 2, width: 8, height: 3 });
  });

  it('handles a single pixel and a full picture', () => {
    expect(opaqueBounds(picture(6, 6, { x: 5, y: 5, w: 1, h: 1 }), 6, 6)).toEqual({ x: 5, y: 5, width: 1, height: 1 });
    expect(opaqueBounds(picture(6, 4, { x: 0, y: 0, w: 6, h: 4 }), 6, 4)).toEqual({ x: 0, y: 0, width: 6, height: 4 });
  });

  it('returns null when everything was removed', () => {
    expect(opaqueBounds(picture(8, 8), 8, 8)).toBeNull();
  });

  it('ignores faint haze below the threshold', () => {
    const rgba = picture(20, 10, { x: 5, y: 2, w: 8, h: 3 });
    rgba[3] = 10; // a barely visible pixel in the far corner
    expect(opaqueBounds(rgba, 20, 10)).toEqual({ x: 5, y: 2, width: 8, height: 3 });
    expect(opaqueBounds(picture(8, 8, { x: 0, y: 0, w: 8, h: 8, alpha: 10 }), 8, 8)).toBeNull();
  });

  it('adds padding without going past the edges', () => {
    expect(opaqueBounds(picture(20, 10, { x: 5, y: 2, w: 8, h: 3 }), 20, 10, 24, 2)).toEqual({ x: 3, y: 0, width: 12, height: 7 });
    expect(opaqueBounds(picture(6, 4, { x: 0, y: 0, w: 6, h: 4 }), 6, 4, 24, 5)).toEqual({ x: 0, y: 0, width: 6, height: 4 });
  });
});

describe('sizes', () => {
  it('shrinks to fit but never enlarges', () => {
    expect(fitWithin(2048, 1024, 1024)).toEqual({ width: 1024, height: 512 });
    expect(fitWithin(300, 600, 1024)).toEqual({ width: 300, height: 600 });
    expect(fitWithin(5000, 1, 1024)).toEqual({ width: 1024, height: 1 });
  });

  it('sizes the box for a turned picture', () => {
    expect(rotatedSize(400, 200, 0)).toEqual({ width: 400, height: 200 });
    expect(rotatedSize(400, 200, 90)).toEqual({ width: 200, height: 400 });
    expect(rotatedSize(400, 200, 180)).toEqual({ width: 400, height: 200 });
    expect(rotatedSize(400, 200, -90)).toEqual({ width: 200, height: 400 });
    const tilted = rotatedSize(100, 100, 45);
    expect(tilted.width).toBe(142);
    expect(tilted.height).toBe(142);
  });
});

describe('stored cut-outs', () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });
  const blob = (text: string, type = 'image/webp') => new Blob([text], { type });

  it('saves a cut-out next to the photo', async () => {
    const item = await addItem({ kind: 'flower', name: 'Rose', details: {}, reusable: false, photo: blob('photo', 'image/jpeg') });
    await saveCutout(item.id, blob('cut'));

    const saved = await getItem(item.id);
    expect(saved?.photoId).toBe(item.photoId);
    expect(saved?.cutoutId).toBeDefined();
    expect(await (await getImage(saved!.cutoutId!))!.text()).toBe('cut');
    expect(await db.images.count()).toBe(2);
  });

  it('replaces an earlier cut-out instead of piling up', async () => {
    const item = await addItem({ kind: 'flower', name: 'Rose', details: {}, reusable: false, photo: blob('photo') });
    await saveCutout(item.id, blob('first'));
    await saveCutout(item.id, blob('second'));

    const saved = await getItem(item.id);
    expect(await (await getImage(saved!.cutoutId!))!.text()).toBe('second');
    expect(await db.images.count()).toBe(2);
  });

  it('removes the cut-out and keeps the photo', async () => {
    const item = await addItem({ kind: 'flower', name: 'Rose', details: {}, reusable: false, photo: blob('photo') });
    await saveCutout(item.id, blob('cut'));
    await removeCutout(item.id);

    const saved = await getItem(item.id);
    expect(saved?.cutoutId).toBeUndefined();
    expect('cutoutId' in saved!).toBe(false);
    expect((await db.images.toArray()).map((image) => image.id)).toEqual([item.photoId]);
    await removeCutout(item.id); // nothing to remove is not an error
  });

  it('drops the cut-out when the photo is retaken, since it no longer matches', async () => {
    const item = await addItem({ kind: 'flower', name: 'Rose', details: {}, reusable: false, photo: blob('photo') });
    await saveCutout(item.id, blob('cut'));
    await updateItem(item.id, { kind: 'flower', name: 'Rose', details: {}, reusable: false, photo: blob('new photo') });

    const saved = await getItem(item.id);
    expect(saved?.cutoutId).toBeUndefined();
    expect(await db.images.count()).toBe(1);
  });

  it('refuses a cut-out for an item that is gone and stores nothing', async () => {
    await expect(saveCutout('missing', blob('cut'))).rejects.toThrow();
    expect(await db.images.count()).toBe(0);
  });
});
