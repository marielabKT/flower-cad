import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/data/db';
import { addItem } from '../src/data/items';
import { addPurchase, listPurchasesForItem } from '../src/data/purchases';
import { averageUnitCostCents, totalSpentCents } from '../src/domain/costing';
import {
  newestFirst,
  parseCount,
  parseMoneyToCents,
  parseTaxRate,
  todayLocal,
} from '../src/domain/purchases';
import { unitsInStock } from '../src/domain/stock';

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
});

const bunches = { packs: 3, unitsPerPack: 10, pricePerPackCents: 1200, taxRatePercent: 8.25 };

describe('addPurchase', () => {
  it('saves a purchase and the item stats follow from it', async () => {
    const rose = await addItem({ kind: 'flower', name: 'Rose', details: {}, reusable: false });
    await addPurchase({ itemId: rose.id, date: '2026-12-01', supplier: ' Market ', ...bunches });

    const purchases = await listPurchasesForItem(rose.id);
    expect(purchases).toHaveLength(1);
    expect(purchases[0].supplier).toBe('Market');
    expect(totalSpentCents(purchases)).toBe(3897);
    expect(averageUnitCostCents(purchases)).toBeCloseTo(129.9);
    expect(unitsInStock(purchases, [])).toBe(30);
  });

  it('keeps every purchase and lists the newest first', async () => {
    const rose = await addItem({ kind: 'flower', name: 'Rose', details: {}, reusable: false });
    await addPurchase({ itemId: rose.id, date: '2026-11-01', ...bunches });
    await addPurchase({ itemId: rose.id, date: '2026-12-01', ...bunches, pricePerPackCents: 1500 });
    await addPurchase({ itemId: rose.id, date: '2026-10-01', ...bunches });

    const dates = (await listPurchasesForItem(rose.id)).map((p) => p.date);
    expect(dates).toEqual(['2026-12-01', '2026-11-01', '2026-10-01']);
  });

  it('only lists the purchases of the item asked for', async () => {
    const rose = await addItem({ kind: 'flower', name: 'Rose', details: {}, reusable: false });
    const vase = await addItem({ kind: 'receptacle', name: 'Vase', details: {}, reusable: true });
    await addPurchase({ itemId: rose.id, date: '2026-12-01', ...bunches });
    expect(await listPurchasesForItem(vase.id)).toEqual([]);
  });

  it('refuses a purchase for an item that does not exist', async () => {
    await expect(addPurchase({ itemId: 'missing', date: '2026-12-01', ...bunches })).rejects.toThrow();
    expect(await db.purchases.count()).toBe(0);
  });

  it('refuses zero bunches and negative prices', async () => {
    const rose = await addItem({ kind: 'flower', name: 'Rose', details: {}, reusable: false });
    const base = { itemId: rose.id, date: '2026-12-01', ...bunches };
    await expect(addPurchase({ ...base, packs: 0 })).rejects.toThrow();
    await expect(addPurchase({ ...base, pricePerPackCents: -1 })).rejects.toThrow();
    await expect(addPurchase({ ...base, taxRatePercent: NaN })).rejects.toThrow();
    expect(await db.purchases.count()).toBe(0);
  });
});

describe('form parsing', () => {
  it('reads prices in dollars as cents', () => {
    expect(parseMoneyToCents('12')).toBe(1200);
    expect(parseMoneyToCents('12.5')).toBe(1250);
    expect(parseMoneyToCents(' $1,200.99 ')).toBe(120099);
    expect(parseMoneyToCents('.5')).toBe(50);
    expect(parseMoneyToCents('0')).toBe(0);
    expect(parseMoneyToCents('19.99')).toBe(1999);
  });

  it('rejects things that are not prices', () => {
    for (const bad of ['', '.', 'abc', '-5', '1.234', '1.2.3']) {
      expect(parseMoneyToCents(bad)).toBeUndefined();
    }
  });

  it('reads whole counts of 1 or more', () => {
    expect(parseCount(' 10 ')).toBe(10);
    for (const bad of ['', '0', '-1', '2.5', 'ten']) expect(parseCount(bad)).toBeUndefined();
  });

  it('reads tax rates, treating blank as no tax', () => {
    expect(parseTaxRate('8.25')).toBe(8.25);
    expect(parseTaxRate('8.25%')).toBe(8.25);
    expect(parseTaxRate('')).toBe(0);
    for (const bad of ['-1', '101', 'x']) expect(parseTaxRate(bad)).toBeUndefined();
  });

  it('orders same-day purchases by when they were entered', () => {
    const early = { date: '2026-12-01', createdAt: '2026-12-01T09:00:00.000Z' };
    const late = { date: '2026-12-01', createdAt: '2026-12-01T15:00:00.000Z' };
    expect([early, late].sort(newestFirst)).toEqual([late, early]);
  });

  it('formats today in local time', () => {
    expect(todayLocal(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });
});
