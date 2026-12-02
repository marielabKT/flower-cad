import { describe, expect, it } from 'vitest';
import {
  arrangementCost,
  averageUnitCostCents,
  formatCents,
  purchaseTotalCents,
  purchaseUnits,
} from '../src/domain/costing';
import { unitsInStock } from '../src/domain/stock';
import type { Piece } from '../src/domain/types';

const roses = { packs: 3, unitsPerPack: 10, pricePerPackCents: 1200, taxRatePercent: 8.25 };

function piece(itemId: string, fraction?: number): Piece {
  return { id: crypto.randomUUID(), itemId, x: 0, y: 0, scale: 1, rotation: 0, layer: 0, fraction };
}

describe('purchases', () => {
  it('counts stems as bunches times stems per bunch', () => {
    expect(purchaseUnits(roses)).toBe(30);
  });

  it('adds tax to the total paid', () => {
    expect(purchaseTotalCents(roses)).toBe(3897);
  });

  it('charges no tax at a 0% rate', () => {
    expect(purchaseTotalCents({ ...roses, taxRatePercent: 0 })).toBe(3600);
  });
});

describe('average unit cost', () => {
  it('is total paid divided by stems bought', () => {
    expect(averageUnitCostCents([roses])).toBeCloseTo(129.9);
  });

  it('blends purchases at different prices by quantity', () => {
    const cheap = { packs: 1, unitsPerPack: 10, pricePerPackCents: 1000, taxRatePercent: 0 };
    const dear = { packs: 3, unitsPerPack: 10, pricePerPackCents: 2000, taxRatePercent: 0 };
    expect(averageUnitCostCents([cheap, dear])).toBe(175);
  });

  it('is unknown when nothing was bought', () => {
    expect(averageUnitCostCents([])).toBeNull();
  });
});

describe('arrangement cost', () => {
  const items = new Map([
    ['rose', { reusable: false }],
    ['foam', { reusable: false }],
    ['vase', { reusable: true }],
  ]);
  const unitCosts = new Map<string, number | null>([
    ['rose', 129.9],
    ['foam', 250],
    ['vase', 800],
  ]);
  const pieces = [piece('rose'), piece('rose'), piece('rose'), piece('foam', 0.5), piece('vase')];

  it('totals stems, part of a foam block, and the receptacle', () => {
    // 3 x 129.9 = 389.7 -> 390, half block = 125, vase = 800
    expect(arrangementCost(pieces, items, unitCosts, true).totalCents).toBe(1315);
  });

  it('leaves a reusable receptacle out when asked', () => {
    const cost = arrangementCost(pieces, items, unitCosts, false);
    expect(cost.totalCents).toBe(515);
    expect(cost.lines.find((l) => l.itemId === 'vase')?.excluded).toBe(true);
  });

  it('reports an item with no purchases as unknown cost', () => {
    const cost = arrangementCost([piece('tulip')], items, unitCosts, true);
    expect(cost.lines[0].unitCostCents).toBeNull();
    expect(cost.totalCents).toBe(0);
  });
});

describe('stock', () => {
  it('is units bought minus units used', () => {
    expect(unitsInStock([roses], [{ quantity: 12 }, { quantity: 0.5 }])).toBe(17.5);
  });
});

describe('formatCents', () => {
  it('shows dollars and cents', () => {
    expect(formatCents(3897)).toBe('$38.97');
  });
});
