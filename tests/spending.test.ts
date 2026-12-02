import { describe, expect, it } from 'vitest';
import { summarizeSpending } from '../src/domain/spending';
import type { ItemKind, Purchase } from '../src/domain/types';

let nextId = 0;
function purchase(itemId: string, date: string, pricePerPackCents: number, taxRatePercent = 0, packs = 1): Purchase {
  nextId += 1;
  return {
    id: `p${nextId}`,
    itemId,
    date,
    packs,
    unitsPerPack: 10,
    pricePerPackCents,
    taxRatePercent,
    createdAt: `${date}T00:00:00.000Z`,
  };
}

const kinds = new Map<string, ItemKind>([
  ['rose', 'flower'],
  ['tulip', 'flower'],
  ['vase', 'receptacle'],
  ['brick', 'foam'],
]);

describe('summarizeSpending', () => {
  it('is all zero with no purchases', () => {
    const summary = summarizeSpending([], kinds, '2026-12-02');
    expect(summary).toMatchObject({ totalCents: 0, taxCents: 0, thisMonthCents: 0, thisYearCents: 0, byMonth: [] });
    expect(summary.byKind).toEqual({ flower: 0, receptacle: 0, foam: 0 });
  });

  it('totals everything paid and separates out the tax', () => {
    // 3 x $12.00 + 8.25% = $38.97, of which $2.97 is tax; plus $20.00 with no tax.
    const summary = summarizeSpending(
      [purchase('rose', '2026-12-01', 1200, 8.25, 3), purchase('vase', '2026-12-01', 2000)],
      kinds,
      '2026-12-02',
    );
    expect(summary.totalCents).toBe(5897);
    expect(summary.taxCents).toBe(297);
  });

  it('splits by type, adding items of the same type together', () => {
    const summary = summarizeSpending(
      [
        purchase('rose', '2026-12-01', 1000),
        purchase('tulip', '2026-12-01', 500),
        purchase('vase', '2026-12-01', 2000),
        purchase('brick', '2026-12-01', 300),
      ],
      kinds,
      '2026-12-02',
    );
    expect(summary.byKind).toEqual({ flower: 1500, receptacle: 2000, foam: 300 });
  });

  it('groups by month, newest first, and picks out this month and this year', () => {
    const summary = summarizeSpending(
      [
        purchase('rose', '2026-10-15', 1000),
        purchase('rose', '2026-12-01', 400),
        purchase('rose', '2025-12-20', 9000),
        purchase('rose', '2026-12-31', 600),
        purchase('rose', '2026-10-01', 500),
      ],
      kinds,
      '2026-12-02',
    );
    expect(summary.byMonth).toEqual([
      { month: '2026-12', cents: 1000 },
      { month: '2026-10', cents: 1500 },
      { month: '2025-12', cents: 9000 },
    ]);
    expect(summary.thisMonthCents).toBe(1000);
    expect(summary.thisYearCents).toBe(2500);
    expect(summary.totalCents).toBe(11500);
  });

  it('shows zero for this month when nothing was bought in it', () => {
    const summary = summarizeSpending([purchase('rose', '2026-11-30', 1000)], kinds, '2026-12-02');
    expect(summary.thisMonthCents).toBe(0);
    expect(summary.thisYearCents).toBe(1000);
  });

  it('still counts a purchase whose item is unknown toward the totals', () => {
    const summary = summarizeSpending([purchase('gone', '2026-12-01', 700)], kinds, '2026-12-02');
    expect(summary.totalCents).toBe(700);
    expect(summary.byKind).toEqual({ flower: 0, receptacle: 0, foam: 0 });
  });
});
