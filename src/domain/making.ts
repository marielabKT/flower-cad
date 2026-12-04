import type { DesignCost } from './costing';
import type { Usage } from './types';

/** What making a design takes from stock: one entry per item that counts toward its cost. */
export interface Taken {
  itemId: string;
  quantity: number;
  /** The cost of one unit at the moment of making, kept so later price changes do not rewrite it. */
  unitCostCents: number | null;
}

/**
 * The materials a design uses up. A reusable receptacle that is left out of the cost comes
 * back after the arrangement, so it is not taken from stock either.
 */
export function materialsTaken(cost: DesignCost): Taken[] {
  return cost.lines
    .filter((line) => !line.excluded && line.quantity > 0)
    .map(({ itemId, quantity, unitCostCents }) => ({ itemId, quantity, unitCostCents }));
}

export interface StockCheck extends Taken {
  inStock: number;
  /** Stock would go below zero. */
  short: boolean;
}

/** Compares what a design takes against what is in stock. */
export function checkStock(taken: Taken[], stockOf: (itemId: string) => number): StockCheck[] {
  return taken.map((line) => {
    const inStock = stockOf(line.itemId);
    return { ...line, inStock, short: line.quantity > inStock };
  });
}

/** What a made arrangement cost, from its frozen records. Each line is rounded as it was shown. */
export function madeCostCents(usages: Pick<Usage, 'quantity' | 'unitCostCents'>[]): number {
  return usages.reduce((sum, usage) => sum + Math.round(usage.quantity * (usage.unitCostCents ?? 0)), 0);
}
