import { purchaseUnits } from './costing';
import type { Purchase, Usage } from './types';

/** Units left: everything bought minus everything used. Never stored, always calculated. */
export function unitsInStock(
  purchases: Pick<Purchase, 'packs' | 'unitsPerPack'>[],
  usages: Pick<Usage, 'quantity'>[],
): number {
  const bought = purchases.reduce((sum, p) => sum + purchaseUnits(p), 0);
  const used = usages.reduce((sum, u) => sum + u.quantity, 0);
  return bought - used;
}
