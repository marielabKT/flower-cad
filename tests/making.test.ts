import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  copyArrangement,
  createArrangement,
  deleteArrangement,
  getArrangement,
  markMade,
  saveArrangement,
  unmarkMade,
} from '../src/data/arrangements';
import { backupToBlob, createBackup, parseBackup, restoreBackup } from '../src/data/backup';
import { db } from '../src/data/db';
import { addItem, deleteItem } from '../src/data/items';
import { addPurchase, listPurchasesForItem, listUsagesForItem } from '../src/data/purchases';
import { designCost } from '../src/domain/costing';
import { placeNew } from '../src/domain/design';
import { checkStock, madeCostCents, materialsTaken } from '../src/domain/making';
import { unitsInStock } from '../src/domain/stock';
import type { Item, Piece } from '../src/domain/types';

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
});

const stockOf = async (item: Item) =>
  unitsInStock(await listPurchasesForItem(item.id), await listUsagesForItem(item.id));

/** Vase $8.00 (reusable), foam $2.50 a block, rose $1.299 a stem (30 bought), fern never bought. */
async function seed() {
  const vase = await addItem({ kind: 'receptacle', name: 'Vase', details: {}, reusable: true });
  const brick = await addItem({ kind: 'foam', name: 'Brick', details: {}, reusable: false });
  const rose = await addItem({ kind: 'flower', name: 'Rose', details: {}, reusable: false });
  const fern = await addItem({ kind: 'flower', name: 'Fern', details: {}, reusable: false });
  await addPurchase({ itemId: vase.id, date: '2026-12-01', packs: 2, unitsPerPack: 1, pricePerPackCents: 800, taxRatePercent: 0 });
  await addPurchase({ itemId: brick.id, date: '2026-12-01', packs: 1, unitsPerPack: 4, pricePerPackCents: 1000, taxRatePercent: 0 });
  await addPurchase({ itemId: rose.id, date: '2026-12-01', packs: 3, unitsPerPack: 10, pricePerPackCents: 1200, taxRatePercent: 8.25 });

  // Vase and half a brick shown on two sides, 3 roses on the front, 2 on the top, plus extras.
  let pieces: Piece[] = [];
  let n = 0;
  const add = (item: Item, view: 'front' | 'top') => {
    pieces = placeNew(pieces, item.id, item.kind, `p${(n += 1)}`, view);
  };
  add(vase, 'front');
  add(brick, 'front');
  add(rose, 'front');
  add(rose, 'front');
  add(rose, 'front');
  add(vase, 'top');
  add(brick, 'top');
  add(rose, 'top');
  add(rose, 'top');
  pieces = pieces.map((piece) => (piece.itemId === brick.id ? { ...piece, fraction: 0.5 } : piece));
  const extras = [
    { id: 'e1', itemId: rose.id, quantity: 1 },
    { id: 'e2', itemId: fern.id, quantity: 4 },
  ];
  const design = await createArrangement();
  await saveArrangement(design.id, { name: 'Centerpiece', pieces, extras, includeReusable: false });
  return { vase, brick, rose, fern, design };
}

describe('working out what a design takes', () => {
  const items = new Map([
    ['rose', { kind: 'flower' as const, reusable: false }],
    ['vase', { kind: 'receptacle' as const, reusable: true }],
  ]);
  const costs = new Map<string, number | null>([
    ['rose', 130],
    ['vase', 800],
  ]);
  const piece = (itemId: string): Piece => ({ id: itemId + Math.random(), itemId, x: 0, y: 0, scale: 1, rotation: 0, layer: 0 });

  it('takes everything that counts toward the cost, and leaves a reusable receptacle', () => {
    const pieces = [piece('rose'), piece('rose'), piece('vase')];
    expect(materialsTaken(designCost({ pieces, includeReusable: false }, items, costs))).toEqual([
      { itemId: 'rose', quantity: 2, unitCostCents: 130 },
    ]);
    expect(materialsTaken(designCost({ pieces, includeReusable: true }, items, costs)).map((t) => t.itemId)).toEqual(['vase', 'rose']);
  });

  it('flags only the items there is not enough of', () => {
    const taken = [
      { itemId: 'rose', quantity: 5, unitCostCents: 130 },
      { itemId: 'vase', quantity: 1, unitCostCents: 800 },
      { itemId: 'fern', quantity: 2, unitCostCents: null },
    ];
    const stock: Record<string, number> = { rose: 5, vase: 3 };
    expect(checkStock(taken, (id) => stock[id] ?? 0).map((line) => [line.itemId, line.inStock, line.short])).toEqual([
      ['rose', 5, false],
      ['vase', 3, false],
      ['fern', 0, true],
    ]);
  });

  it('adds up a made arrangement the way its lines were shown', () => {
    expect(
      madeCostCents([
        { quantity: 6, unitCostCents: 129.9 }, // 779.4 -> 779
        { quantity: 0.5, unitCostCents: 250 },
        { quantity: 4, unitCostCents: null },
      ]),
    ).toBe(904);
  });
});

describe('marking a design as made', () => {
  it('takes the materials out of stock and records the cost of the day', async () => {
    const { vase, brick, rose, fern, design } = await seed();
    const { arrangement, usages } = await markMade(design.id);

    expect(arrangement.madeAt).toBeDefined();
    expect((await getArrangement(design.id))?.madeAt).toBe(arrangement.madeAt);
    const byItem = new Map(usages.map((usage) => [usage.itemId, usage]));
    // 3 on the front + 2 on the top + 1 extra.
    expect(byItem.get(rose.id)).toMatchObject({ quantity: 6, arrangementId: design.id });
    expect(byItem.get(rose.id)!.unitCostCents).toBeCloseTo(129.9);
    // Half a block drawn on two sides is still half a block.
    expect(byItem.get(brick.id)).toMatchObject({ quantity: 0.5, unitCostCents: 250 });
    expect(byItem.get(fern.id)).toMatchObject({ quantity: 4, unitCostCents: null });
    // The reusable vase is not counted, so it is not used up.
    expect(byItem.has(vase.id)).toBe(false);

    expect(await stockOf(rose)).toBe(24);
    expect(await stockOf(brick)).toBe(3.5);
    expect(await stockOf(vase)).toBe(2);
    expect(await stockOf(fern)).toBe(-4);
    expect(madeCostCents(usages)).toBe(779 + 125);
  });

  it('uses up a reusable receptacle when it is counted in the cost', async () => {
    const { vase, design } = await seed();
    await saveArrangement(design.id, { name: 'Centerpiece', pieces: (await getArrangement(design.id))!.pieces, includeReusable: true });
    const { usages } = await markMade(design.id);
    expect(usages.find((usage) => usage.itemId === vase.id)).toMatchObject({ quantity: 1, unitCostCents: 800 });
    expect(await stockOf(vase)).toBe(1);
  });

  it('keeps the recorded cost when prices change later', async () => {
    const { rose, design } = await seed();
    const { usages } = await markMade(design.id);
    await addPurchase({ itemId: rose.id, date: '2026-12-05', packs: 1, unitsPerPack: 10, pricePerPackCents: 9000, taxRatePercent: 0 });
    const kept = await db.usages.where('arrangementId').equals(design.id).toArray();
    expect(madeCostCents(kept)).toBe(madeCostCents(usages));
  });

  it('cannot be done twice, so stock is never taken twice', async () => {
    const { rose, design } = await seed();
    await markMade(design.id);
    await expect(markMade(design.id)).rejects.toThrow('already');
    expect(await stockOf(rose)).toBe(24);
    expect(await db.usages.count()).toBe(3);
  });

  it('refuses a design with nothing to take, and a design that is gone', async () => {
    const empty = await createArrangement();
    await expect(markMade(empty.id)).rejects.toThrow('nothing');
    expect((await getArrangement(empty.id))?.madeAt).toBeUndefined();
    await expect(markMade('missing')).rejects.toThrow();
    expect(await db.usages.count()).toBe(0);
  });
});

describe('after a design is made', () => {
  it('"not made" puts the materials back and unlocks it', async () => {
    const { rose, brick, fern, design } = await seed();
    await markMade(design.id);
    await unmarkMade(design.id);

    expect(await stockOf(rose)).toBe(30);
    expect(await stockOf(brick)).toBe(4);
    expect(await stockOf(fern)).toBe(0);
    const saved = await getArrangement(design.id);
    expect(saved?.madeAt).toBeUndefined();
    expect(saved?.pieces).toHaveLength(9);
    expect(await db.usages.count()).toBe(0);
    // And it can be made again.
    await markMade(design.id);
    expect(await stockOf(rose)).toBe(24);
  });

  it('only puts back the materials of that one design', async () => {
    const { rose, design } = await seed();
    const second = await copyArrangement(design.id);
    await markMade(design.id);
    await markMade(second.id);
    expect(await stockOf(rose)).toBe(18);
    await unmarkMade(second.id);
    expect(await stockOf(rose)).toBe(24);
    expect((await getArrangement(design.id))?.madeAt).toBeDefined();
  });

  it('a copy of a made design is a fresh design that has taken nothing', async () => {
    const { rose, design } = await seed();
    await markMade(design.id);
    const copy = await copyArrangement(design.id);
    expect(copy.madeAt).toBeUndefined();
    expect(await db.usages.where('arrangementId').equals(copy.id).count()).toBe(0);
    expect(await stockOf(rose)).toBe(24);
  });

  it('deleting it leaves the materials used, because they really were', async () => {
    const { rose, design } = await seed();
    await markMade(design.id);
    await deleteArrangement(design.id);
    expect(await getArrangement(design.id)).toBeUndefined();
    expect(await stockOf(rose)).toBe(24);
  });

  it('keeps the record when an item is deleted from inventory', async () => {
    const { fern, design } = await seed();
    await markMade(design.id);
    await deleteItem(fern.id);
    const kept = await db.usages.where('arrangementId').equals(design.id).toArray();
    expect(kept).toHaveLength(3);
    expect(madeCostCents(kept)).toBe(904);
  });

  it('survives a backup and restore, including an unknown cost', async () => {
    const { rose, design } = await seed();
    await markMade(design.id);
    const before = await db.usages.toArray();
    const text = await backupToBlob(await createBackup()).text();
    await Promise.all(db.tables.map((table) => table.clear()));

    await restoreBackup(parseBackup(text));

    expect(await db.usages.toArray()).toEqual(before);
    expect(before.some((usage) => usage.unitCostCents === null)).toBe(true);
    expect((await getArrangement(design.id))?.madeAt).toBeDefined();
    expect(await stockOf(rose)).toBe(24);
  });
});
