import { describe, expect, it } from 'vitest';
import {
  averageUnitCostCents,
  designCost,
  formatCents,
  purchaseTotalCents,
  purchaseUnits,
} from '../src/domain/costing';
import { unitsInStock } from '../src/domain/stock';
import type { DesignView, Extra, ItemKind, Piece } from '../src/domain/types';

const roses = { packs: 3, unitsPerPack: 10, pricePerPackCents: 1200, taxRatePercent: 8.25 };

function piece(itemId: string, fraction?: number, view: DesignView = 'front'): Piece {
  return { id: crypto.randomUUID(), itemId, view, x: 0, y: 0, scale: 1, rotation: 0, layer: 0, fraction };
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

describe('design cost', () => {
  const items = new Map<string, { kind: ItemKind; reusable: boolean }>([
    ['rose', { kind: 'flower', reusable: false }],
    ['fern', { kind: 'flower', reusable: false }],
    ['foam', { kind: 'foam', reusable: false }],
    ['vase', { kind: 'receptacle', reusable: true }],
    ['pot', { kind: 'receptacle', reusable: false }],
  ]);
  const unitCosts = new Map<string, number | null>([
    ['rose', 129.9],
    ['fern', null],
    ['foam', 250],
    ['vase', 800],
    ['pot', 300],
  ]);
  const cost = (pieces: Piece[], extras: Extra[] = [], includeReusable = true) =>
    designCost({ pieces, extras, includeReusable }, items, unitCosts);
  const line = (result: ReturnType<typeof cost>, itemId: string) =>
    result.lines.find((candidate) => candidate.itemId === itemId)!;

  it('totals stems, part of a foam block, and the receptacle', () => {
    // 3 x 129.9 = 389.7 -> 390, half block = 125, vase = 800
    const result = cost([piece('rose'), piece('rose'), piece('rose'), piece('foam', 0.5), piece('vase')]);
    expect(result.totalCents).toBe(1315);
    expect(result.unpriced).toBe(0);
  });

  it('leaves a reusable receptacle out when asked, but still lists it', () => {
    const pieces = [piece('rose'), piece('rose'), piece('rose'), piece('foam', 0.5), piece('vase')];
    const result = cost(pieces, [], false);
    expect(result.totalCents).toBe(515);
    expect(line(result, 'vase')).toMatchObject({ excluded: true, costCents: 0, quantity: 1 });
    // A receptacle that is not reusable always counts.
    expect(cost([piece('pot')], [], false).totalCents).toBe(300);
  });

  it('adds flowers up across views', () => {
    const result = cost([
      piece('rose', undefined, 'front'),
      piece('rose', undefined, 'front'),
      piece('rose', undefined, 'top'),
      piece('rose', undefined, 'left'),
      piece('rose', undefined, 'back'),
    ]);
    expect(line(result, 'rose')).toMatchObject({ quantity: 5, byView: { front: 2, top: 1, left: 1, back: 1 } });
    expect(result.totalCents).toBe(650); // 5 x 129.9 = 649.5
  });

  it('counts a receptacle or foam block drawn in several views once', () => {
    const result = cost([
      piece('vase', undefined, 'front'),
      piece('vase', undefined, 'top'),
      piece('vase', undefined, 'left'),
      piece('foam', undefined, 'front'),
      piece('foam', undefined, 'top'),
    ]);
    expect(line(result, 'vase').quantity).toBe(1);
    expect(line(result, 'foam').quantity).toBe(1);
    expect(result.totalCents).toBe(1050);
  });

  it('uses the most shown in any one view for the base', () => {
    // Two blocks side by side seen from the front, one visible from the side.
    const result = cost([
      piece('foam', undefined, 'front'),
      piece('foam', undefined, 'front'),
      piece('foam', undefined, 'left'),
    ]);
    expect(line(result, 'foam').quantity).toBe(2);
    // Half blocks: 0.5 + 0.5 on the front against one whole on the top is still one block.
    const halves = cost([piece('foam', 0.5, 'front'), piece('foam', 0.5, 'front'), piece('foam', 1, 'top')]);
    expect(line(halves, 'foam').quantity).toBe(1);
  });

  it('treats a piece saved before views existed as being on the front', () => {
    const old = piece('rose');
    delete old.view;
    expect(line(cost([old, piece('rose', undefined, 'top')]), 'rose').byView).toEqual({ front: 1, top: 1 });
  });

  it('adds extras on top of what is drawn', () => {
    const result = cost(
      [piece('rose'), piece('vase')],
      [
        { id: 'e1', itemId: 'rose', quantity: 4 },
        { id: 'e2', itemId: 'foam', quantity: 1 },
      ],
    );
    expect(line(result, 'rose')).toMatchObject({ quantity: 5, extra: 4 });
    expect(line(result, 'foam')).toMatchObject({ quantity: 1, extra: 1, byView: {} });
    expect(result.totalCents).toBe(650 + 250 + 800);
  });

  it('flags items with no purchases instead of pricing them at zero silently', () => {
    const result = cost([piece('fern'), piece('rose')], [{ id: 'e1', itemId: 'fern', quantity: 2 }]);
    expect(line(result, 'fern')).toMatchObject({ unitCostCents: null, costCents: 0, quantity: 3 });
    expect(result.unpriced).toBe(1);
    expect(result.totalCents).toBe(130);
  });

  it('does not flag an unpriced item that is excluded anyway', () => {
    const noPrice = new Map(unitCosts).set('vase', null);
    const result = designCost({ pieces: [piece('vase')], extras: [], includeReusable: false }, items, noPrice);
    expect(result.unpriced).toBe(0);
  });

  it('lists the receptacle first, then foam, then flowers', () => {
    const result = cost([piece('rose'), piece('foam'), piece('vase')]);
    expect(result.lines.map((candidate) => candidate.itemId)).toEqual(['vase', 'foam', 'rose']);
  });

  it('ignores pieces and extras of items that no longer exist', () => {
    const result = cost([piece('gone'), piece('rose')], [{ id: 'e1', itemId: 'gone', quantity: 9 }]);
    expect(result.lines.map((candidate) => candidate.itemId)).toEqual(['rose']);
  });

  it('is zero for an empty design', () => {
    expect(cost([])).toEqual({ lines: [], totalCents: 0, unpriced: 0 });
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
