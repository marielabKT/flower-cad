import { purchaseTotalCents } from './costing';
import { itemKinds } from './items';
import { todayLocal } from './purchases';
import type { ItemKind, Purchase } from './types';

export interface SpendingSummary {
  /** Everything paid, tax included. */
  totalCents: number;
  /** The part of the total that was tax. */
  taxCents: number;
  thisMonthCents: number;
  thisYearCents: number;
  byKind: Record<ItemKind, number>;
  /** One entry per month that has purchases, newest first. `month` is "2026-12". */
  byMonth: { month: string; cents: number }[];
}

/**
 * Adds up what was paid across all purchases. `kindOfItem` says what kind each item is;
 * a purchase whose item is unknown still counts toward the totals, just not toward a kind.
 */
export function summarizeSpending(
  purchases: Purchase[],
  kindOfItem: Map<string, ItemKind>,
  today = todayLocal(),
): SpendingSummary {
  const byKind = Object.fromEntries(itemKinds.map((kind) => [kind, 0])) as Record<ItemKind, number>;
  const months = new Map<string, number>();
  let totalCents = 0;
  let taxCents = 0;

  for (const purchase of purchases) {
    const paid = purchaseTotalCents(purchase);
    totalCents += paid;
    taxCents += paid - Math.round(purchase.packs * purchase.pricePerPackCents);
    const kind = kindOfItem.get(purchase.itemId);
    if (kind) byKind[kind] += paid;
    const month = purchase.date.slice(0, 7);
    months.set(month, (months.get(month) ?? 0) + paid);
  }

  const byMonth = [...months]
    .map(([month, cents]) => ({ month, cents }))
    .sort((a, b) => b.month.localeCompare(a.month));
  const thisYear = today.slice(0, 4);

  return {
    totalCents,
    taxCents,
    thisMonthCents: months.get(today.slice(0, 7)) ?? 0,
    thisYearCents: byMonth
      .filter((entry) => entry.month.startsWith(thisYear))
      .reduce((sum, entry) => sum + entry.cents, 0),
    byKind,
    byMonth,
  };
}
