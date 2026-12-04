import { formatCents, type DesignCost } from './costing';
import { perUnitWords, unitWord } from './items';
import { madeCostCents } from './making';
import type { Item, Usage } from './types';

/** One row of a cost breakdown, already worded for display. */
export interface SummaryLine {
  name: string;
  /** "4 stems × $1.30 per stem" */
  detail: string;
  /** "$5.20", or why there is no amount. */
  amount: string;
}

export interface CostSummary {
  lines: SummaryLine[];
  totalCents: number;
  /** A caveat about the total, if it needs one. */
  note?: string;
}

type Named = Pick<Item, 'name' | 'unit'>;

/** 12, 0.5, 2.25: no trailing zeros. */
const count = (quantity: number) => String(Math.round(quantity * 100) / 100);

function detail(item: Named | undefined, quantity: number, unitCostCents: number | null): string {
  const units = item ? [count(quantity), unitWord(item.unit, quantity)].filter(Boolean).join(' ') : count(quantity);
  if (unitCostCents === null) return units;
  return `${units} × ${formatCents(unitCostCents)}${item ? ` ${perUnitWords(item.unit)}` : ''}`;
}

/** The cost breakdown of a design at current prices, as text. */
export function summarizeDesign(cost: DesignCost, items: Map<string, Named>): CostSummary {
  return {
    lines: cost.lines.map((line) => ({
      name: items.get(line.itemId)?.name ?? 'Deleted item',
      detail: detail(items.get(line.itemId), line.quantity, line.unitCostCents),
      amount: line.excluded
        ? 'Not counted'
        : line.unitCostCents === null
          ? 'No price'
          : formatCents(line.costCents),
    })),
    totalCents: cost.totalCents,
    note: cost.unpriced > 0 ? 'Items with no price are not in the total.' : undefined,
  };
}

/** The cost breakdown of a made arrangement, from its records of the day. */
export function summarizeMade(usages: Usage[], items: Map<string, Named>): CostSummary {
  return {
    lines: usages.map((usage) => ({
      name: items.get(usage.itemId)?.name ?? 'Deleted item',
      detail: detail(items.get(usage.itemId), usage.quantity, usage.unitCostCents),
      amount:
        usage.unitCostCents === null
          ? 'No price'
          : formatCents(Math.round(usage.quantity * usage.unitCostCents)),
    })),
    totalCents: madeCostCents(usages),
    note: usages.some((usage) => usage.unitCostCents === null)
      ? 'Items with no price are not in the total.'
      : undefined,
  };
}

/** A safe file name from a design's name: "Spring centerpiece!" becomes "spring-centerpiece". */
export function fileSlug(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug || 'design';
}
