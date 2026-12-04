import { describe, expect, it } from 'vitest';
import { designCost } from '../src/domain/costing';
import { fileSlug, summarizeDesign, summarizeMade } from '../src/domain/summary';
import type { Item, Piece, Usage } from '../src/domain/types';

const item = (id: string, kind: Item['kind'], unit: Item['unit'], name: string, reusable = false): [string, Item] => [
  id,
  { id, kind, unit, name, reusable, details: {}, createdAt: '' },
];
const items = new Map([
  item('vase', 'receptacle', 'each', 'Glass vase', true),
  item('brick', 'foam', 'block', 'Brick'),
  item('rose', 'flower', 'stem', 'Pink rose'),
  item('fern', 'flower', 'stem', 'Fern'),
]);
const costs = new Map<string, number | null>([
  ['vase', 800],
  ['brick', 250],
  ['rose', 129.9],
  ['fern', null],
]);
const piece = (itemId: string, fraction?: number): Piece => ({
  id: itemId + Math.random(),
  itemId,
  x: 0,
  y: 0,
  scale: 1,
  rotation: 0,
  layer: 0,
  fraction,
});

describe('summarizeDesign', () => {
  const pieces = [piece('vase'), piece('brick', 0.5), piece('rose'), piece('rose'), piece('rose'), piece('rose')];
  const extras = [{ id: 'e', itemId: 'fern', quantity: 1 }];

  it('words each line with quantity, unit cost, and amount', () => {
    const summary = summarizeDesign(designCost({ pieces, extras, includeReusable: true }, items, costs), items);
    expect(summary.lines).toEqual([
      { name: 'Glass vase', detail: '1 × $8.00 each', amount: '$8.00' },
      { name: 'Brick', detail: '0.5 blocks × $2.50 per block', amount: '$1.25' },
      { name: 'Pink rose', detail: '4 stems × $1.30 per stem', amount: '$5.20' },
      { name: 'Fern', detail: '1 stem', amount: 'No price' },
    ]);
    expect(summary.totalCents).toBe(800 + 125 + 520);
    expect(summary.note).toBe('Items with no price are not in the total.');
  });

  it('marks an uncounted reusable receptacle and needs no note when everything is priced', () => {
    const summary = summarizeDesign(designCost({ pieces, includeReusable: false }, items, costs), items);
    expect(summary.lines[0]).toEqual({ name: 'Glass vase', detail: '1 × $8.00 each', amount: 'Not counted' });
    expect(summary.totalCents).toBe(125 + 520);
    expect(summary.note).toBeUndefined();
  });

  it('is empty for an empty design', () => {
    expect(summarizeDesign(designCost({ pieces: [], includeReusable: false }, items, costs), items)).toEqual({
      lines: [],
      totalCents: 0,
      note: undefined,
    });
  });
});

describe('summarizeMade', () => {
  const usage = (itemId: string, quantity: number, unitCostCents: number | null): Usage => ({
    id: itemId,
    arrangementId: 'a',
    itemId,
    quantity,
    unitCostCents,
    date: '2026-12-03',
  });

  it('uses the recorded quantities and prices, not current ones', () => {
    const summary = summarizeMade([usage('rose', 6, 100), usage('brick', 0.25, 400), usage('fern', 2, null)], items);
    expect(summary.lines).toEqual([
      { name: 'Pink rose', detail: '6 stems × $1.00 per stem', amount: '$6.00' },
      { name: 'Brick', detail: '0.25 blocks × $4.00 per block', amount: '$1.00' },
      { name: 'Fern', detail: '2 stems', amount: 'No price' },
    ]);
    expect(summary.totalCents).toBe(700);
    expect(summary.note).toBeDefined();
  });

  it('still lists an item that has since been deleted', () => {
    const summary = summarizeMade([usage('gone', 3, 150)], items);
    expect(summary.lines).toEqual([{ name: 'Deleted item', detail: '3 × $1.50', amount: '$4.50' }]);
    expect(summary.note).toBeUndefined();
  });
});

describe('fileSlug', () => {
  it('makes a safe file name', () => {
    expect(fileSlug('Spring centerpiece!')).toBe('spring-centerpiece');
    expect(fileSlug("  Mom's 60th / table #2  ")).toBe('mom-s-60th-table-2');
    expect(fileSlug('../../etc')).toBe('etc');
  });

  it('falls back when nothing usable is left, and stays short', () => {
    expect(fileSlug('')).toBe('design');
    expect(fileSlug('🌸🌸')).toBe('design');
    expect(fileSlug('a'.repeat(200)).length).toBe(60);
  });
});
