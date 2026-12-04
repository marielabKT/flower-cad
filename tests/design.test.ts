import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  copyArrangement,
  createArrangement,
  deleteArrangement,
  getArrangement,
  listArrangements,
  saveArrangement,
  saveThumbnail,
} from '../src/data/arrangements';
import { db } from '../src/data/db';
import { addItem, deleteItem } from '../src/data/items';
import {
  CANVAS,
  SCALE_MAX,
  SCALE_MIN,
  addExtra,
  changePiece,
  copyBase,
  duplicatePiece,
  piecesInView,
  removeExtra,
  setExtraQuantity,
  viewOf,
  maskHit,
  normalizeRotation,
  pictureSize,
  placeNew,
  pointInPiece,
  record,
  redo,
  removePiece,
  shiftLayer,
  startHistory,
  undo,
} from '../src/domain/design';
import type { Piece } from '../src/domain/types';

const ids = (pieces: Piece[]) => pieces.map((piece) => piece.id);
const layers = (pieces: Piece[]) => pieces.map((piece) => piece.layer);

function three(): Piece[] {
  let pieces = placeNew([], 'vase', 'receptacle', 'a');
  pieces = placeNew(pieces, 'brick', 'foam', 'b');
  return placeNew(pieces, 'rose', 'flower', 'c');
}

describe('placing pieces', () => {
  it('puts each new piece in front, on the canvas, at full size', () => {
    const pieces = three();
    expect(ids(pieces)).toEqual(['a', 'b', 'c']);
    expect(layers(pieces)).toEqual([0, 1, 2]);
    for (const piece of pieces) {
      expect(piece).toMatchObject({ scale: 1, rotation: 0 });
      expect(piece.x).toBeGreaterThan(0);
      expect(piece.x).toBeLessThan(CANVAS.width);
      expect(piece.y).toBeGreaterThan(0);
      expect(piece.y).toBeLessThan(CANVAS.height);
    }
  });

  it('starts the receptacle low and flowers above it', () => {
    const [vase, , rose] = three();
    expect(vase.y).toBeGreaterThan(rose.y);
  });

  it('does not stack flowers added in a row exactly on top of each other', () => {
    let pieces = placeNew([], 'rose', 'flower', 'a');
    pieces = placeNew(pieces, 'rose', 'flower', 'b');
    expect([pieces[0].x, pieces[0].y]).not.toEqual([pieces[1].x, pieces[1].y]);
  });

  it('does not change the list it was given', () => {
    const before = three();
    const copy = structuredClone(before);
    placeNew(before, 'rose', 'flower', 'd');
    changePiece(before, 'a', { x: 1 });
    removePiece(before, 'a');
    shiftLayer(before, 'a', 1);
    duplicatePiece(before, 'a', 'z');
    expect(before).toEqual(copy);
  });
});

describe('changing a piece', () => {
  it('moves, resizes, and turns only the named piece', () => {
    const pieces = changePiece(three(), 'b', { x: 100, y: 200, scale: 1.5, rotation: 30 });
    expect(pieces[1]).toMatchObject({ x: 100, y: 200, scale: 1.5, rotation: 30 });
    expect(pieces[0]).toEqual(three()[0]);
  });

  it('keeps the piece on the canvas', () => {
    const [piece] = changePiece(three(), 'a', { x: -50, y: 99999 });
    expect(piece).toMatchObject({ x: 0, y: CANVAS.height });
  });

  it('keeps the size within limits', () => {
    expect(changePiece(three(), 'a', { scale: 0.01 })[0].scale).toBe(SCALE_MIN);
    expect(changePiece(three(), 'a', { scale: 50 })[0].scale).toBe(SCALE_MAX);
  });

  it('wraps the angle into -180 to 180', () => {
    expect(normalizeRotation(190)).toBe(-170);
    expect(normalizeRotation(-190)).toBe(170);
    expect(normalizeRotation(540)).toBe(180);
    expect(normalizeRotation(360)).toBe(0);
    expect(changePiece(three(), 'a', { rotation: 725 })[0].rotation).toBe(5);
  });
});

describe('stacking, duplicating, removing', () => {
  it('moves a piece one step forward or back', () => {
    expect(ids(shiftLayer(three(), 'a', 1))).toEqual(['b', 'a', 'c']);
    expect(ids(shiftLayer(three(), 'c', -1))).toEqual(['a', 'c', 'b']);
    expect(layers(shiftLayer(three(), 'a', 1))).toEqual([0, 1, 2]);
  });

  it('does nothing at either end of the stack', () => {
    const pieces = three();
    expect(shiftLayer(pieces, 'c', 1)).toBe(pieces);
    expect(shiftLayer(pieces, 'a', -1)).toBe(pieces);
    expect(shiftLayer(pieces, 'missing', 1)).toBe(pieces);
  });

  it('duplicates in front, offset, with the same size and angle', () => {
    const start = changePiece(three(), 'a', { scale: 2, rotation: 45 });
    const pieces = duplicatePiece(start, 'a', 'z');
    expect(ids(pieces)).toEqual(['a', 'b', 'c', 'z']);
    expect(pieces[3]).toMatchObject({ itemId: 'vase', scale: 2, rotation: 45, layer: 3 });
    expect(pieces[3].x).not.toBe(pieces[0].x);
  });

  it('removes a piece and closes the gap in the stack', () => {
    const pieces = removePiece(three(), 'b');
    expect(ids(pieces)).toEqual(['a', 'c']);
    expect(layers(pieces)).toEqual([0, 1]);
  });
});

describe('undo and redo', () => {
  it('steps back and forward through changes', () => {
    let history = startHistory('one');
    history = record(history, 'two');
    history = record(history, 'three');
    history = undo(history);
    expect(history.present).toBe('two');
    history = undo(history);
    expect(history.present).toBe('one');
    expect(undo(history)).toBe(history);
    history = redo(redo(history));
    expect(history.present).toBe('three');
    expect(redo(history)).toBe(history);
  });

  it('forgets what was undone once a new change is made', () => {
    let history = record(record(startHistory('one'), 'two'), 'three');
    history = record(undo(history), 'other');
    expect(history.present).toBe('other');
    expect(history.future).toEqual([]);
    expect(undo(history).present).toBe('two');
  });

  it('does not add a step when nothing changed', () => {
    const history = startHistory('one');
    expect(record(history, 'one')).toBe(history);
  });

  it('keeps a limited number of steps', () => {
    let history = startHistory(0);
    for (let i = 1; i <= 250; i += 1) history = record(history, i);
    expect(history.past.length).toBe(100);
    expect(history.present).toBe(250);
  });
});

describe('stored designs', () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });
  const blob = (text: string) => new Blob([text], { type: 'image/webp' });

  it('creates numbered, empty designs', async () => {
    const first = await createArrangement();
    const second = await createArrangement();
    expect(first).toMatchObject({ name: 'Design 1', pieces: [] });
    expect(second.name).toBe('Design 2');
    expect(first.madeAt).toBeUndefined();
  });

  it('saves the name and pieces and reopens them', async () => {
    const design = await createArrangement();
    await saveArrangement(design.id, { name: '  Centerpiece ', pieces: three() });
    const saved = await getArrangement(design.id);
    expect(saved?.name).toBe('Centerpiece');
    expect(saved?.pieces).toEqual(three());
    expect(saved!.updatedAt >= design.updatedAt).toBe(true);
    expect(saved?.createdAt).toBe(design.createdAt);
  });

  it('gives a blank name a placeholder and refuses a deleted design', async () => {
    const design = await createArrangement();
    await saveArrangement(design.id, { name: '  ', pieces: [] });
    expect((await getArrangement(design.id))?.name).toBe('Untitled design');
    await deleteArrangement(design.id);
    await expect(saveArrangement(design.id, { name: 'X', pieces: [] })).rejects.toThrow();
    expect(await db.arrangements.count()).toBe(0);
  });

  it('lists the most recently changed design first', async () => {
    const a = await createArrangement();
    const b = await createArrangement();
    await db.arrangements.update(a.id, { updatedAt: '2026-01-01T00:00:00.000Z' });
    await db.arrangements.update(b.id, { updatedAt: '2026-02-01T00:00:00.000Z' });
    expect((await listArrangements()).map((d) => d.id)).toEqual([b.id, a.id]);
    await db.arrangements.update(a.id, { updatedAt: '2026-03-01T00:00:00.000Z' });
    expect((await listArrangements()).map((d) => d.id)).toEqual([a.id, b.id]);
  });

  it('replaces the list picture without piling up or touching the changed date', async () => {
    const design = await createArrangement();
    await saveThumbnail(design.id, blob('one'));
    await saveThumbnail(design.id, blob('two'));
    const saved = await getArrangement(design.id);
    expect(await db.images.count()).toBe(1);
    expect(await (await db.images.get(saved!.thumbnailId!))!.blob.text()).toBe('two');
    expect(saved?.updatedAt).toBe(design.updatedAt);
    await saveThumbnail('missing', blob('x'));
    expect(await db.images.count()).toBe(1);
  });

  it('copies a design into an independent one', async () => {
    const design = await createArrangement();
    await saveArrangement(design.id, { name: 'Centerpiece', pieces: three() });
    await saveThumbnail(design.id, blob('thumb'));
    await db.arrangements.update(design.id, { madeAt: '2026-12-01T00:00:00.000Z' });

    const copy = await copyArrangement(design.id);
    const original = await getArrangement(design.id);

    expect(copy.name).toBe('Centerpiece copy');
    expect(copy.id).not.toBe(design.id);
    expect(copy.madeAt).toBeUndefined();
    expect(copy.pieces.map(({ id: _id, ...rest }) => rest)).toEqual(three().map(({ id: _id, ...rest }) => rest));
    expect(ids(copy.pieces).some((id) => ids(three()).includes(id))).toBe(false);
    expect(copy.thumbnailId).toBeDefined();
    expect(copy.thumbnailId).not.toBe(original?.thumbnailId);
    expect(await db.images.count()).toBe(2);

    await saveArrangement(copy.id, { name: 'Changed', pieces: [] });
    await deleteArrangement(copy.id);
    expect((await getArrangement(design.id))?.pieces).toHaveLength(3);
    expect(await db.images.count()).toBe(1);
  });

  it('deletes a design with its picture and leaves inventory alone', async () => {
    const rose = await addItem({ kind: 'flower', name: 'Rose', details: {}, reusable: false, photo: blob('photo') });
    const design = await createArrangement();
    await saveArrangement(design.id, { name: 'D', pieces: placeNew([], rose.id, 'flower', 'p1') });
    await saveThumbnail(design.id, blob('thumb'));

    await deleteArrangement(design.id);

    expect(await db.arrangements.count()).toBe(0);
    expect(await db.items.count()).toBe(1);
    expect((await db.images.toArray()).map((image) => image.id)).toEqual([rose.photoId]);
  });

  it('drops an item from saved designs when the item is deleted', async () => {
    const rose = await addItem({ kind: 'flower', name: 'Rose', details: {}, reusable: false });
    const vase = await addItem({ kind: 'receptacle', name: 'Vase', details: {}, reusable: true });
    const design = await createArrangement();
    let pieces = placeNew([], vase.id, 'receptacle', 'p1');
    pieces = placeNew(pieces, rose.id, 'flower', 'p2');
    await saveArrangement(design.id, { name: 'D', pieces });

    await deleteItem(rose.id);

    expect(ids((await getArrangement(design.id))!.pieces)).toEqual(['p1']);
  });
});

describe('finding the piece under a finger', () => {
  const upright = { x: 500, y: 500, rotation: 0 };
  const size = { width: 200, height: 400 };

  it('sizes a picture inside its square, keeping its shape', () => {
    expect(pictureSize(300, 1)).toEqual({ width: 300, height: 300 });
    expect(pictureSize(300, 0.5)).toEqual({ width: 150, height: 300 });
    expect(pictureSize(300, 2)).toEqual({ width: 300, height: 150 });
  });

  it('maps a point to a spot on the picture', () => {
    expect(pointInPiece({ x: 500, y: 500 }, upright, size)).toEqual({ u: 0.5, v: 0.5 });
    expect(pointInPiece({ x: 400, y: 300 }, upright, size)).toEqual({ u: 0, v: 0 });
    expect(pointInPiece({ x: 550, y: 600 }, upright, size)).toEqual({ u: 0.75, v: 0.75 });
    expect(pointInPiece({ x: 399, y: 500 }, upright, size)).toBeNull();
    expect(pointInPiece({ x: 500, y: 701 }, upright, size)).toBeNull();
  });

  it('allows for the piece being turned', () => {
    const onSide = { x: 500, y: 500, rotation: 90 };
    // Turned a quarter, the tall picture lies flat: it reaches 200 left and right, 100 up and down.
    expect(pointInPiece({ x: 680, y: 500 }, onSide, size)).not.toBeNull();
    expect(pointInPiece({ x: 500, y: 680 }, onSide, size)).toBeNull();
    // The bottom edge of the picture now points left.
    const top = pointInPiece({ x: 310, y: 500 }, onSide, size)!;
    expect(top.v).toBeCloseTo(0.975);
    expect(top.u).toBeCloseTo(0.5);
  });

  it('tells solid parts from empty ones, with a little reach', () => {
    // 10 x 10 picture with a solid 2-pixel-wide stem down the middle.
    const alpha = new Uint8Array(100);
    for (let y = 0; y < 10; y += 1) alpha[y * 10 + 4] = alpha[y * 10 + 5] = 255;
    const mask = { width: 10, height: 10, alpha };
    expect(maskHit(mask, 0.5, 0.5, 0, 0)).toBe(true);
    expect(maskHit(mask, 0.05, 0.5, 0, 0)).toBe(false);
    expect(maskHit(mask, 0.32, 0.5, 0.1, 0.1)).toBe(true); // near the stem: counts
    expect(maskHit(mask, 0.05, 0.5, 0.1, 0.1)).toBe(false); // far from it: passes through
  });

  it('ignores faint haze', () => {
    expect(maskHit({ width: 2, height: 2, alpha: new Uint8Array([20, 20, 20, 20]) }, 0.5, 0.5, 1, 1)).toBe(false);
  });
});

describe('views', () => {
  const kinds: Record<string, 'flower' | 'receptacle' | 'foam'> = { vase: 'receptacle', brick: 'foam', rose: 'flower' };
  function twoViews(): Piece[] {
    let pieces = three(); // vase a, brick b, rose c on the front
    pieces = placeNew(pieces, 'rose', 'flower', 'd', 'top');
    pieces = placeNew(pieces, 'rose', 'flower', 'e', 'front');
    return placeNew(pieces, 'rose', 'flower', 'f', 'top');
  }

  it('places a piece in the view asked for, and the front by default', () => {
    const pieces = twoViews();
    expect(ids(piecesInView(pieces, 'front'))).toEqual(['a', 'b', 'c', 'e']);
    expect(ids(piecesInView(pieces, 'top'))).toEqual(['d', 'f']);
    expect(piecesInView(pieces, 'back')).toEqual([]);
  });

  it('treats a piece with no view as being on the front', () => {
    expect(viewOf({})).toBe('front');
    expect(viewOf({ view: 'left' })).toBe('left');
  });

  it('restacks only against pieces in the same view', () => {
    const pieces = twoViews(); // order: a b c d(top) e f(top)
    const moved = shiftLayer(pieces, 'c', 1);
    expect(ids(piecesInView(moved, 'front'))).toEqual(['a', 'b', 'e', 'c']);
    expect(ids(piecesInView(moved, 'top'))).toEqual(['d', 'f']);
    // f is already in front on the top, even though it is not last overall after the move.
    expect(shiftLayer(pieces, 'f', 1)).toBe(pieces);
    expect(shiftLayer(pieces, 'd', -1)).toBe(pieces);
    expect(ids(piecesInView(shiftLayer(pieces, 'f', -1), 'top'))).toEqual(['f', 'd']);
  });

  it('duplicates into the same view', () => {
    const pieces = duplicatePiece(twoViews(), 'd', 'z');
    expect(ids(piecesInView(pieces, 'top'))).toEqual(['d', 'f', 'z']);
  });

  it('copies the receptacle and foam, not the flowers, into another view', () => {
    let next = 0;
    const pieces = copyBase(twoViews(), 'front', 'left', (itemId) => kinds[itemId], () => `n${(next += 1)}`);
    const left = piecesInView(pieces, 'left');
    expect(left.map((piece) => piece.itemId)).toEqual(['vase', 'brick']);
    expect(ids(left)).toEqual(['n1', 'n2']);
    expect(left[0]).toMatchObject({ x: 500, y: 940, view: 'left' });
    expect(ids(piecesInView(pieces, 'front'))).toEqual(['a', 'b', 'c', 'e']);
    expect(layers(pieces)).toEqual(pieces.map((_, index) => index));
  });

  it('copies nothing when the source view has no base', () => {
    const pieces = placeNew([], 'rose', 'flower', 'a');
    expect(copyBase(pieces, 'front', 'top', (itemId) => kinds[itemId], () => 'n')).toBe(pieces);
  });
});

describe('extras', () => {
  it('adds an item once and counts up when added again', () => {
    let extras = addExtra([], 'fern', 'e1');
    extras = addExtra(extras, 'rose', 'e2');
    extras = addExtra(extras, 'fern', 'e3');
    expect(extras).toEqual([
      { id: 'e1', itemId: 'fern', quantity: 2 },
      { id: 'e2', itemId: 'rose', quantity: 1 },
    ]);
  });

  it('keeps the quantity a whole number of at least one', () => {
    const extras = addExtra([], 'fern', 'e1');
    expect(setExtraQuantity(extras, 'e1', 7)[0].quantity).toBe(7);
    expect(setExtraQuantity(extras, 'e1', 0)[0].quantity).toBe(1);
    expect(setExtraQuantity(extras, 'e1', -3)[0].quantity).toBe(1);
    expect(setExtraQuantity(extras, 'e1', 2.6)[0].quantity).toBe(3);
  });

  it('removes one extra and leaves the rest', () => {
    const extras = addExtra(addExtra([], 'fern', 'e1'), 'rose', 'e2');
    expect(removeExtra(extras, 'e1')).toEqual([{ id: 'e2', itemId: 'rose', quantity: 1 }]);
  });

  it('are saved with the design, copied with it, and dropped when the item is deleted', async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
    const fern = await addItem({ kind: 'flower', name: 'Fern', details: {}, reusable: false });
    const rose = await addItem({ kind: 'flower', name: 'Rose', details: {}, reusable: false });
    const design = await createArrangement();
    const extras = [
      { id: 'e1', itemId: fern.id, quantity: 8 },
      { id: 'e2', itemId: rose.id, quantity: 2 },
    ];
    await saveArrangement(design.id, { name: 'D', pieces: [], extras, includeReusable: true });

    const saved = await getArrangement(design.id);
    expect(saved?.extras).toEqual(extras);
    expect(saved?.includeReusable).toBe(true);
    expect((await copyArrangement(design.id)).extras).toEqual(extras);

    // Saving only the name and pieces keeps the extras and the reusable setting.
    await saveArrangement(design.id, { name: 'D2', pieces: [] });
    expect((await getArrangement(design.id))?.extras).toEqual(extras);
    expect((await getArrangement(design.id))?.includeReusable).toBe(true);

    await deleteItem(fern.id);
    expect((await getArrangement(design.id))?.extras).toEqual([{ id: 'e2', itemId: rose.id, quantity: 2 }]);
  });
});
