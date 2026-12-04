import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/data/db';
import { addItem, getItem, setItemSize } from '../src/data/items';
import { BASE_SIDE, CANVAS, UNITS_PER_INCH, isMeasured, naturalSide, pictureSize, pieceSide } from '../src/domain/design';
import {
  MIN_CROP_SIDE,
  REFERENCES,
  WHOLE_PHOTO,
  clampToCrop,
  cropAround,
  cropFromCorners,
  fromCropped,
  measureBox,
  roundToTenth,
  toCropped,
  type Crop,
  type Point,
} from '../src/domain/measure';

describe('measuring from a photo', () => {
  // A 3000 x 4000 photo. A credit card (3.37 in) lies across 674 px, so 200 px is one inch.
  const photo = { imageWidth: 3000, imageHeight: 4000 };
  const card = { refA: { x: 0.1, y: 0.9 }, refB: { x: 0.1 + 674 / 3000, y: 0.9 }, referenceInches: 3.37 };

  it('sizes a box from a reference of known length', () => {
    // 800 px wide and 1800 px tall at 200 px per inch.
    const size = measureBox({ ...photo, ...card, boxA: { x: 0.3, y: 0.2 }, boxB: { x: 0.3 + 800 / 3000, y: 0.2 + 1800 / 4000 } })!;
    expect(size.widthIn).toBeCloseTo(4);
    expect(size.heightIn).toBeCloseTo(9);
  });

  it('does not care which corner or which end is dragged first', () => {
    const forward = measureBox({ ...photo, ...card, boxA: { x: 0.3, y: 0.2 }, boxB: { x: 0.6, y: 0.7 } })!;
    const backward = measureBox({ ...photo, refA: card.refB, refB: card.refA, referenceInches: 3.37, boxA: { x: 0.6, y: 0.7 }, boxB: { x: 0.3, y: 0.2 } })!;
    expect(backward.widthIn).toBeCloseTo(forward.widthIn);
    expect(backward.heightIn).toBeCloseTo(forward.heightIn);
  });

  it('works with the reference held at any angle', () => {
    // The same 674 px card, now lying diagonally: 404.4 px across and 539.2 px down.
    const tilted = { refA: { x: 0.1, y: 0.5 }, refB: { x: 0.1 + 404.4 / 3000, y: 0.5 + 539.2 / 4000 }, referenceInches: 3.37 };
    const size = measureBox({ ...photo, ...tilted, boxA: { x: 0, y: 0 }, boxB: { x: 800 / 3000, y: 1800 / 4000 } })!;
    expect(size.widthIn).toBeCloseTo(4);
    expect(size.heightIn).toBeCloseTo(9);
  });

  it('allows for the photo not being square: the same fraction is more pixels on the long side', () => {
    const size = measureBox({ ...photo, ...card, boxA: { x: 0, y: 0 }, boxB: { x: 0.5, y: 0.5 } })!;
    expect(size.widthIn).toBeCloseTo(7.5);
    expect(size.heightIn).toBeCloseTo(10);
  });

  it('gives the same answer for the same photo at a smaller resolution', () => {
    const box = { boxA: { x: 0.3, y: 0.2 }, boxB: { x: 0.6, y: 0.7 } };
    const big = measureBox({ ...photo, ...card, ...box })!;
    const small = measureBox({ imageWidth: 960, imageHeight: 1280, ...card, ...box })!;
    expect(small.widthIn).toBeCloseTo(big.widthIn);
    expect(small.heightIn).toBeCloseTo(big.heightIn);
  });

  it('has no answer without a usable reference', () => {
    const box = { boxA: { x: 0.3, y: 0.2 }, boxB: { x: 0.6, y: 0.7 } };
    expect(measureBox({ ...photo, ...box, refA: { x: 0.5, y: 0.5 }, refB: { x: 0.5, y: 0.5 }, referenceInches: 3.37 })).toBeNull();
    expect(measureBox({ ...photo, ...card, ...box, referenceInches: 0 })).toBeNull();
    expect(measureBox({ ...photo, ...card, ...box, referenceInches: NaN })).toBeNull();
    expect(measureBox({ ...photo, ...card, ...box, referenceInches: -2 })).toBeNull();
  });

  it('rounds to a tenth of an inch', () => {
    expect(roundToTenth(9.14)).toBe(9.1);
    expect(roundToTenth(9.15)).toBe(9.2);
    expect(roundToTenth(0.04)).toBe(0);
  });

  it('lists references with their real lengths', () => {
    expect(Object.fromEntries(REFERENCES.map((r) => [r.id, r.inches]))).toEqual({
      card: 3.37,
      bill: 6.14,
      'letter-short': 8.5,
      'letter-long': 11,
    });
  });
});

describe('drawing items to scale', () => {
  const vase = (details: object) => ({ kind: 'receptacle' as const, details });
  const rose = (details: object) => ({ kind: 'flower' as const, details });

  it('uses 40 canvas units per inch, so the canvas is 25 by 31.25 inches', () => {
    expect(CANVAS.width / UNITS_PER_INCH).toBe(25);
    expect(CANVAS.height / UNITS_PER_INCH).toBe(31.25);
  });

  it('draws an item with a height at that height, keeping the shape of its picture', () => {
    // A 9 in tall vase whose picture is three-quarters as wide as it is tall.
    const side = naturalSide(vase({ heightIn: 9 }), 0.75);
    expect(pictureSize(side, 0.75)).toEqual({ width: 270, height: 360 });
    // A wide, low bowl 4 in tall whose picture is twice as wide as tall.
    expect(pictureSize(naturalSide(vase({ heightIn: 4 }), 2), 2)).toEqual({ width: 320, height: 160 });
  });

  it('falls back to the width when there is no height', () => {
    expect(pictureSize(naturalSide(vase({ widthIn: 6 }), 0.5), 0.5)).toEqual({ width: 240, height: 480 });
    expect(pictureSize(naturalSide(vase({ widthIn: 6 }), 2), 2)).toEqual({ width: 240, height: 120 });
  });

  it('trusts the height when the typed width disagrees with the picture', () => {
    expect(pictureSize(naturalSide(vase({ widthIn: 20, heightIn: 9 }), 0.75), 0.75).height).toBe(360);
  });

  it('keeps different items in proportion to each other', () => {
    const tall = pictureSize(naturalSide(rose({ heightIn: 18 }), 0.3), 0.3).height;
    const short = pictureSize(naturalSide(vase({ heightIn: 9 }), 0.75), 0.75).height;
    expect(tall / short).toBe(2);
  });

  it('draws an item with no size at a typical size for its kind', () => {
    expect(naturalSide(rose({}), 0.5)).toBe(BASE_SIDE.flower);
    expect(naturalSide(vase({ notes: 'x' }), 2)).toBe(BASE_SIDE.receptacle);
    expect(isMeasured(rose({}))).toBe(false);
    expect(isMeasured(rose({ widthIn: 0 }))).toBe(false);
    expect(isMeasured(rose({ heightIn: 12 }))).toBe(true);
    expect(isMeasured(rose({ widthIn: 3 }))).toBe(true);
  });

  it('multiplies by how much the piece was resized', () => {
    expect(pieceSide(vase({ heightIn: 9 }), 1, 0.75)).toBe(360);
    expect(pieceSide(vase({ heightIn: 9 }), 0.5, 0.75)).toBe(180);
  });

  it('keeps a mistyped size from making a piece vanish or swallow the canvas', () => {
    expect(naturalSide(rose({ heightIn: 0.1 }), 1)).toBe(30);
    expect(naturalSide(rose({ heightIn: 900 }), 1)).toBe(CANVAS.height * 2);
  });
});

describe('setItemSize', () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('records the size and leaves everything else about the item alone', async () => {
    const item = await addItem({
      kind: 'foam',
      name: 'Brick',
      details: { depthIn: 3, notes: 'Soak first', widthIn: 1 },
      reusable: false,
      photo: new Blob(['p']),
    });
    await setItemSize(item.id, { widthIn: 9.1, heightIn: 4.2 });
    expect(await getItem(item.id)).toEqual({
      ...item,
      details: { depthIn: 3, notes: 'Soak first', widthIn: 9.1, heightIn: 4.2 },
    });
  });

  it('refuses a size of zero and an item that is gone', async () => {
    const item = await addItem({ kind: 'flower', name: 'Rose', details: {}, reusable: false });
    await expect(setItemSize(item.id, { widthIn: 0, heightIn: 5 })).rejects.toThrow();
    await expect(setItemSize(item.id, { widthIn: 5, heightIn: NaN })).rejects.toThrow();
    await expect(setItemSize('missing', { widthIn: 5, heightIn: 5 })).rejects.toThrow();
    expect((await getItem(item.id))?.details).toEqual({});
  });
});

describe('cropping the photo while measuring', () => {
  it('makes a crop from two corners, whichever way round they are dragged', () => {
    const expectCrop = (crop: Crop) => {
      expect(crop.x).toBeCloseTo(0.2);
      expect(crop.y).toBeCloseTo(0.1);
      expect(crop.width).toBeCloseTo(0.5);
      expect(crop.height).toBeCloseTo(0.6);
    };
    expectCrop(cropFromCorners({ x: 0.2, y: 0.1 }, { x: 0.7, y: 0.7 }));
    expectCrop(cropFromCorners({ x: 0.7, y: 0.7 }, { x: 0.2, y: 0.1 }));
    expectCrop(cropFromCorners({ x: 0.7, y: 0.1 }, { x: 0.2, y: 0.7 }));
  });

  it('keeps a crop inside the photo and no thinner than the minimum', () => {
    expect(cropFromCorners({ x: -0.3, y: -0.3 }, { x: 1.4, y: 1.4 })).toEqual(WHOLE_PHOTO);
    const thin = cropFromCorners({ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 });
    expect(thin.width).toBe(MIN_CROP_SIDE);
    expect(thin.height).toBe(MIN_CROP_SIDE);
    const edge = cropFromCorners({ x: 1, y: 1 }, { x: 1, y: 1 });
    expect(edge.x + edge.width).toBeCloseTo(1);
    expect(edge.y + edge.height).toBeCloseTo(1);
  });

  it('starts a crop just around the handles, with a margin', () => {
    const crop = cropAround([{ x: 0.3, y: 0.2 }, { x: 0.6, y: 0.7 }, { x: 0.4, y: 0.9 }], 0.05);
    expect(crop.x).toBeCloseTo(0.25);
    expect(crop.y).toBeCloseTo(0.15);
    expect(crop.width).toBeCloseTo(0.4);
    expect(crop.height).toBeCloseTo(0.8);
    expect(cropAround([{ x: 0.02, y: 0.5 }], 0.1).x).toBe(0);
    expect(cropAround([])).toEqual(WHOLE_PHOTO);
  });

  it('maps spots between the whole photo and the crop, and back', () => {
    const crop = { x: 0.2, y: 0.1, width: 0.5, height: 0.6 };
    const expectPoint = (point: Point, x: number, y: number) => {
      expect(point.x).toBeCloseTo(x);
      expect(point.y).toBeCloseTo(y);
    };
    expectPoint(toCropped({ x: 0.45, y: 0.4 }, crop), 0.5, 0.5);
    expectPoint(fromCropped({ x: 0.5, y: 0.5 }, crop), 0.45, 0.4);
    expectPoint(toCropped({ x: 0.2, y: 0.1 }, crop), 0, 0);
    const original = { x: 0.31, y: 0.66 };
    const back = fromCropped(toCropped(original, crop), crop);
    expect(back.x).toBeCloseTo(original.x);
    expect(back.y).toBeCloseTo(original.y);
    expect(toCropped({ x: 0.5, y: 0.5 }, WHOLE_PHOTO)).toEqual({ x: 0.5, y: 0.5 });
  });

  it('pulls a handle that is outside the crop to its nearest edge', () => {
    const crop = { x: 0.2, y: 0.1, width: 0.5, height: 0.6 };
    expect(clampToCrop({ x: 0.05, y: 0.95 }, crop)).toEqual({ x: 0.2, y: 0.7 });
    expect(clampToCrop({ x: 0.3, y: 0.3 }, crop)).toEqual({ x: 0.3, y: 0.3 });
  });

  it('does not change the measurement: the crop only changes what is shown', () => {
    const photo = { imageWidth: 3000, imageHeight: 4000 };
    const points = {
      refA: { x: 0.1, y: 0.9 },
      refB: { x: 0.1 + 674 / 3000, y: 0.9 },
      boxA: { x: 0.3, y: 0.2 },
      boxB: { x: 0.3 + 800 / 3000, y: 0.2 + 1800 / 4000 },
    };
    const crop = cropAround(Object.values(points));
    // What the screen does: show each handle within the crop, then read it back when dragged.
    const shown = Object.fromEntries(
      Object.entries(points).map(([name, point]) => [name, fromCropped(toCropped(point, crop), crop)]),
    ) as typeof points;
    const size = measureBox({ ...photo, ...shown, referenceInches: 3.37 })!;
    expect(size.widthIn).toBeCloseTo(4);
    expect(size.heightIn).toBeCloseTo(9);
  });
});
