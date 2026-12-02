import type { Item, Piece, Purchase } from './types';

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

/** How many units of each item a set of pieces uses. A cut foam block counts as its fraction. */
export function quantitiesByItem(pieces: Piece[]): Map<string, number> {
  const quantities = new Map<string, number>();
  for (const piece of pieces) {
    quantities.set(piece.itemId, (quantities.get(piece.itemId) ?? 0) + (piece.fraction ?? 1));
  }
  return quantities;
}

export interface CostLine {
  itemId: string;
  quantity: number;
  /** Null when the item has no purchases, so its cost is unknown. */
  unitCostCents: number | null;
  costCents: number;
  /** A reusable receptacle left out of the total. */
  excluded: boolean;
}

export interface ArrangementCost {
  lines: CostLine[];
  totalCents: number;
}

export function arrangementCost(
  pieces: Piece[],
  items: Map<string, Pick<Item, 'reusable'>>,
  unitCosts: Map<string, number | null>,
  includeReusable: boolean,
): ArrangementCost {
  const lines: CostLine[] = [];
  let totalCents = 0;
  for (const [itemId, quantity] of quantitiesByItem(pieces)) {
    const unitCostCents = unitCosts.get(itemId) ?? null;
    const excluded = !includeReusable && (items.get(itemId)?.reusable ?? false);
    const costCents = excluded ? 0 : Math.round(quantity * (unitCostCents ?? 0));
    totalCents += costCents;
    lines.push({ itemId, quantity, unitCostCents, costCents, excluded });
  }
  return { lines, totalCents };
}

export function formatCents(cents: number): string {
  return (Math.round(cents) / 100).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
  });
}
