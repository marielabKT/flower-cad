import type { DesignView, Extra, Item, ItemKind, Piece, Purchase } from './types';

type PurchaseAmounts = Pick<
  Purchase,
  'packs' | 'unitsPerPack' | 'pricePerPackCents' | 'taxRatePercent'
>;

export function purchaseUnits(p: Pick<Purchase, 'packs' | 'unitsPerPack'>): number {
  return p.packs * p.unitsPerPack;
}

/** Total paid for a purchase including tax, in whole cents. */
export function purchaseTotalCents(p: PurchaseAmounts): number {
  return Math.round(p.packs * p.pricePerPackCents * (1 + p.taxRatePercent / 100));
}

/**
 * Average cost of one unit across all purchases of an item, tax included.
 * Kept as a fraction of a cent so totals stay exact; round only when displaying.
 * Returns null when nothing has been bought.
 */
export function averageUnitCostCents(purchases: PurchaseAmounts[]): number | null {
  let units = 0;
  let cents = 0;
  for (const p of purchases) {
    units += purchaseUnits(p);
    cents += purchaseTotalCents(p);
  }
  return units > 0 ? cents / units : null;
}

export function totalSpentCents(purchases: PurchaseAmounts[]): number {
  return purchases.reduce((sum, p) => sum + purchaseTotalCents(p), 0);
}

export interface DesignCostLine {
  itemId: string;
  /** Units counted toward the cost: what is drawn plus the extras. */
  quantity: number;
  /** Units drawn in each view. A cut foam block counts as its fraction. */
  byView: Partial<Record<DesignView, number>>;
  /** Units from the extras list. */
  extra: number;
  /** Null when the item has no purchases, so its cost is unknown. */
  unitCostCents: number | null;
  costCents: number;
  /** A reusable receptacle left out of the total. */
  excluded: boolean;
}

export interface DesignCost {
  lines: DesignCostLine[];
  totalCents: number;
  /** Lines that should count but have no price yet, so the total is too low. */
  unpriced: number;
}

const kindOrder: ItemKind[] = ['receptacle', 'foam', 'flower'];

/**
 * What a design costs in materials.
 *
 * Flowers add up across views: the ones on the top are different stems from the ones on the
 * front. A receptacle or foam block is the same object drawn again from another side, so it
 * counts once: the most shown in any single view. Extras are added on top of what is drawn.
 */
export function designCost(
  design: { pieces: Piece[]; extras?: Extra[]; includeReusable: boolean },
  items: Map<string, Pick<Item, 'kind' | 'reusable'>>,
  unitCosts: Map<string, number | null>,
): DesignCost {
  const byItem = new Map<string, { byView: Partial<Record<DesignView, number>>; extra: number }>();
  const entry = (itemId: string) => {
    let found = byItem.get(itemId);
    if (!found) {
      found = { byView: {}, extra: 0 };
      byItem.set(itemId, found);
    }
    return found;
  };
  for (const piece of design.pieces) {
    if (!items.has(piece.itemId)) continue;
    const view = piece.view ?? 'front';
    const counts = entry(piece.itemId).byView;
    counts[view] = (counts[view] ?? 0) + (piece.fraction ?? 1);
  }
  for (const extra of design.extras ?? []) {
    if (items.has(extra.itemId)) entry(extra.itemId).extra += extra.quantity;
  }

  const lines: DesignCostLine[] = [];
  let totalCents = 0;
  let unpriced = 0;
  for (const kind of kindOrder) {
    for (const [itemId, { byView, extra }] of byItem) {
      const item = items.get(itemId)!;
      if (item.kind !== kind) continue;
      const perView = Object.values(byView);
      const drawn =
        kind === 'flower' ? perView.reduce((sum, count) => sum + count, 0) : Math.max(0, ...perView);
      const quantity = drawn + extra;
      const unitCostCents = unitCosts.get(itemId) ?? null;
      const excluded = !design.includeReusable && item.reusable;
      const costCents = excluded ? 0 : Math.round(quantity * (unitCostCents ?? 0));
      if (!excluded && unitCostCents === null) unpriced += 1;
      totalCents += costCents;
      lines.push({ itemId, quantity, byView, extra, unitCostCents, costCents, excluded });
    }
  }
  return { lines, totalCents, unpriced };
}

export function formatCents(cents: number): string {
  return (Math.round(cents) / 100).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
  });
}
