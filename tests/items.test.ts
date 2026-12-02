import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/data/db';
import { addItem, getImage, listItems } from '../src/data/items';
import { itemSummary, parseSize, unitForKind } from '../src/domain/items';

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
});

describe('addItem', () => {
  it('saves a flower counted in stems', async () => {
    await addItem({ kind: 'flower', name: '  Pink rose ', details: { color: 'Pink' }, reusable: false });
    const [saved] = await listItems();
    expect(saved).toMatchObject({ kind: 'flower', name: 'Pink rose', unit: 'stem', reusable: false });
    expect(saved.photoId).toBeUndefined();
  });

  it('stores the photo and links it to the item', async () => {
    const photo = new Blob(['fake jpeg bytes'], { type: 'image/jpeg' });
    const item = await addItem({ kind: 'receptacle', name: 'Vase', details: {}, reusable: true, photo });
    expect(item.photoId).toBeDefined();
    expect(await getImage(item.photoId!)).toBeDefined();
    expect(await db.images.count()).toBe(1);
  });

  it('only lets a receptacle be reusable', async () => {
    const foam = await addItem({ kind: 'foam', name: 'Brick', details: {}, reusable: true });
    expect(foam.reusable).toBe(false);
  });

  it('refuses a blank name and saves nothing', async () => {
    await expect(addItem({ kind: 'flower', name: '   ', details: {}, reusable: false })).rejects.toThrow();
    expect(await db.items.count()).toBe(0);
  });

  it('lists items by name', async () => {
    await addItem({ kind: 'flower', name: 'Tulip', details: {}, reusable: false });
    await addItem({ kind: 'flower', name: 'Aster', details: {}, reusable: false });
    expect((await listItems()).map((i) => i.name)).toEqual(['Aster', 'Tulip']);
  });
});

describe('item helpers', () => {
  it('picks the unit from the kind', () => {
    expect([unitForKind('flower'), unitForKind('foam'), unitForKind('receptacle')]).toEqual([
      'stem',
      'block',
      'each',
    ]);
  });

  it('treats blank, zero, and negative sizes as not given', () => {
    expect([parseSize(''), parseSize(' '), parseSize('0'), parseSize('-2'), parseSize('abc')]).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    expect(parseSize(' 4.5 ')).toBe(4.5);
  });

  it('summarises colour and size', () => {
    expect(itemSummary({ details: { color: 'Pink' } })).toBe('Pink');
    expect(itemSummary({ details: { widthIn: 4, heightIn: 9, depthIn: 3 } })).toBe('4 × 9 × 3 in');
    expect(itemSummary({ details: {} })).toBe('');
  });
});
