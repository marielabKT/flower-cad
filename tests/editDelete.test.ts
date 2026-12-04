import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/data/db';
import { addItem, countDesignsUsing, deleteItem, getItem, updateItem } from '../src/data/items';
import {
  addPurchase,
  deletePurchase,
  listPurchasesForItem,
  updatePurchase,
} from '../src/data/purchases';
import { averageUnitCostCents } from '../src/domain/costing';

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
});

const photo = (text: string) => new Blob([text], { type: 'image/jpeg' });
const bunches = { packs: 3, unitsPerPack: 10, pricePerPackCents: 1200, taxRatePercent: 8.25 };

describe('updateItem', () => {
  it('changes the details and keeps the photo when no new one is given', async () => {
    const item = await addItem({
      kind: 'flower',
      name: 'Rose',
      details: { color: 'Pink' },
      reusable: false,
      photo: photo('one'),
    });
    await updateItem(item.id, { kind: 'flower', name: ' Garden rose ', details: { color: 'Blush' }, reusable: false });

    const saved = await getItem(item.id);
    expect(saved).toMatchObject({ name: 'Garden rose', details: { color: 'Blush' }, kind: 'flower' });
    expect(saved?.photoId).toBe(item.photoId);
    expect(saved?.createdAt).toBe(item.createdAt);
    expect(await db.images.count()).toBe(1);
  });

  it('replaces the photo and removes the old one and its cut-out', async () => {
    const item = await addItem({ kind: 'flower', name: 'Rose', details: {}, reusable: false, photo: photo('one') });
    await db.images.add({ id: 'cutout', blob: photo('cut') });
    await db.items.update(item.id, { cutoutId: 'cutout' });

    await updateItem(item.id, { kind: 'flower', name: 'Rose', details: {}, reusable: false, photo: photo('two') });

    const saved = await getItem(item.id);
    expect(saved?.photoId).not.toBe(item.photoId);
    expect(saved?.cutoutId).toBeUndefined();
    expect((await db.images.toArray()).map((image) => image.id)).toEqual([saved?.photoId]);
  });

  it('leaves purchases alone', async () => {
    const item = await addItem({ kind: 'flower', name: 'Rose', details: {}, reusable: false });
    await addPurchase({ itemId: item.id, date: '2026-12-01', ...bunches });
    await updateItem(item.id, { kind: 'flower', name: 'Renamed', details: {}, reusable: false });
    expect(await listPurchasesForItem(item.id)).toHaveLength(1);
  });

  it('changes the kind, recounts in the new unit, and keeps the purchases', async () => {
    const item = await addItem({ kind: 'flower', name: 'Brick', details: { color: 'Green' }, reusable: false });
    await addPurchase({ itemId: item.id, date: '2026-12-01', ...bunches });

    await updateItem(item.id, { kind: 'foam', name: 'Brick', details: { widthIn: 4 }, reusable: true });
    expect(await getItem(item.id)).toMatchObject({ kind: 'foam', unit: 'block', reusable: false });
    expect(await listPurchasesForItem(item.id)).toHaveLength(1);

    await updateItem(item.id, { kind: 'receptacle', name: 'Brick', details: {}, reusable: true });
    expect(await getItem(item.id)).toMatchObject({ kind: 'receptacle', unit: 'each', reusable: true });
  });

  it('refuses a blank name and an item that is gone', async () => {
    const item = await addItem({ kind: 'flower', name: 'Rose', details: {}, reusable: false });
    await expect(updateItem(item.id, { kind: 'flower', name: ' ', details: {}, reusable: false })).rejects.toThrow();
    await expect(updateItem('missing', { kind: 'flower', name: 'X', details: {}, reusable: false })).rejects.toThrow();
    expect((await getItem(item.id))?.name).toBe('Rose');
  });
});

describe('deleteItem', () => {
  it('removes the item, its photo, and its purchases, and nothing else', async () => {
    const rose = await addItem({ kind: 'flower', name: 'Rose', details: {}, reusable: false, photo: photo('r') });
    const vase = await addItem({ kind: 'receptacle', name: 'Vase', details: {}, reusable: true, photo: photo('v') });
    await addPurchase({ itemId: rose.id, date: '2026-12-01', ...bunches });
    await addPurchase({ itemId: vase.id, date: '2026-12-01', ...bunches, unitsPerPack: 1 });

    await deleteItem(rose.id);

    expect(await getItem(rose.id)).toBeUndefined();
    expect((await db.items.toArray()).map((i) => i.id)).toEqual([vase.id]);
    expect((await db.images.toArray()).map((i) => i.id)).toEqual([vase.photoId]);
    expect((await db.purchases.toArray()).map((p) => p.itemId)).toEqual([vase.id]);
  });

  it('takes the item out of designs that use it and leaves their other pieces', async () => {
    const rose = await addItem({ kind: 'flower', name: 'Rose', details: {}, reusable: false });
    await addPurchase({ itemId: rose.id, date: '2026-12-01', ...bunches });
    await db.arrangements.add({
      id: 'a1',
      name: 'Centerpiece',
      pieces: [{ id: 'p1', itemId: rose.id, x: 0, y: 0, scale: 1, rotation: 0, layer: 0 }],
      includeReusable: false,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });

    await db.arrangements.update('a1', {
      pieces: [
        { id: 'p1', itemId: rose.id, x: 0, y: 0, scale: 1, rotation: 0, layer: 0 },
        { id: 'p2', itemId: 'other', x: 5, y: 5, scale: 1, rotation: 0, layer: 1 },
        { id: 'p3', itemId: rose.id, x: 9, y: 9, scale: 1, rotation: 0, layer: 2 },
      ],
    });
    expect(await countDesignsUsing(rose.id)).toBe(1);

    await deleteItem(rose.id);

    expect(await getItem(rose.id)).toBeUndefined();
    expect(await db.purchases.count()).toBe(0);
    const design = await db.arrangements.get('a1');
    expect(design?.name).toBe('Centerpiece');
    expect(design?.pieces.map((piece) => piece.id)).toEqual(['p2']);
    expect(await countDesignsUsing(rose.id)).toBe(0);
  });

  it('counts a design that lists the item only as an extra', async () => {
    const fern = await addItem({ kind: 'flower', name: 'Fern', details: {}, reusable: false });
    await db.arrangements.add({
      id: 'a2',
      name: 'Bouquet',
      pieces: [],
      extras: [{ id: 'e1', itemId: fern.id, quantity: 5 }],
      includeReusable: false,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });
    expect(await countDesignsUsing(fern.id)).toBe(1);
    await deleteItem(fern.id);
    expect((await db.arrangements.get('a2'))?.extras).toEqual([]);
  });

  it('keeps the usage records of arrangements already made', async () => {
    const rose = await addItem({ kind: 'flower', name: 'Rose', details: {}, reusable: false });
    await db.usages.add({ id: 'u1', arrangementId: 'a1', itemId: rose.id, quantity: 3, unitCostCents: 130, date: '2026-12-01' });
    await deleteItem(rose.id);
    expect(await db.usages.count()).toBe(1);
  });
});

describe('purchases', () => {
  it('corrects a purchase and the cost follows', async () => {
    const rose = await addItem({ kind: 'flower', name: 'Rose', details: {}, reusable: false });
    const purchase = await addPurchase({ itemId: rose.id, date: '2026-12-01', ...bunches });

    await updatePurchase(purchase.id, {
      itemId: rose.id,
      date: '2026-11-30',
      supplier: ' Market ',
      packs: 2,
      unitsPerPack: 10,
      pricePerPackCents: 1000,
      taxRatePercent: 0,
    });

    const [saved] = await listPurchasesForItem(rose.id);
    expect(saved).toMatchObject({ id: purchase.id, itemId: rose.id, date: '2026-11-30', supplier: 'Market', packs: 2 });
    expect(saved.createdAt).toBe(purchase.createdAt);
    expect(averageUnitCostCents([saved])).toBe(100);
  });

  it('refuses a bad correction and keeps the original', async () => {
    const rose = await addItem({ kind: 'flower', name: 'Rose', details: {}, reusable: false });
    const purchase = await addPurchase({ itemId: rose.id, date: '2026-12-01', ...bunches });
    await expect(updatePurchase(purchase.id, { itemId: rose.id, date: '2026-12-01', ...bunches, packs: 0 })).rejects.toThrow();
    await expect(updatePurchase('missing', { itemId: rose.id, date: '2026-12-01', ...bunches })).rejects.toThrow();
    await expect(updatePurchase(purchase.id, { itemId: 'missing', date: '2026-12-01', ...bunches })).rejects.toThrow();
    expect((await listPurchasesForItem(rose.id))[0].itemId).toBe(rose.id);
    expect((await listPurchasesForItem(rose.id))[0].packs).toBe(3);
  });

  it('moves a purchase to another item', async () => {
    const rose = await addItem({ kind: 'flower', name: 'Rose', details: {}, reusable: false });
    const tulip = await addItem({ kind: 'flower', name: 'Tulip', details: {}, reusable: false });
    const purchase = await addPurchase({ itemId: rose.id, date: '2026-12-01', ...bunches });

    await updatePurchase(purchase.id, { itemId: tulip.id, date: '2026-12-01', ...bunches });

    expect(await listPurchasesForItem(rose.id)).toEqual([]);
    expect((await listPurchasesForItem(tulip.id)).map((p) => p.id)).toEqual([purchase.id]);
    expect(await db.purchases.count()).toBe(1);
  });

  it('deletes one purchase and leaves the others', async () => {
    const rose = await addItem({ kind: 'flower', name: 'Rose', details: {}, reusable: false });
    const first = await addPurchase({ itemId: rose.id, date: '2026-11-01', ...bunches });
    const second = await addPurchase({ itemId: rose.id, date: '2026-12-01', ...bunches });

    await deletePurchase(first.id);

    expect((await listPurchasesForItem(rose.id)).map((p) => p.id)).toEqual([second.id]);
    expect(await getItem(rose.id)).toBeDefined();
  });
});
