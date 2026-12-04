import type { DesignView, ItemKind, Purchase } from '../domain/types';

export const viewLabels: Record<DesignView, string> = {
  front: 'Front',
  top: 'Top',
  left: 'Left',
  right: 'Right',
  back: 'Back',
};

export const kindLabels: Record<ItemKind, { one: string; many: string }> = {
  flower: { one: 'Flower', many: 'Flowers' },
  receptacle: { one: 'Receptacle', many: 'Receptacles' },
  foam: { one: 'Wet foam', many: 'Wet foam' },
};

/** How each kind is bought. A receptacle is bought singly, so it has no "per pack" count. */
export const packLabels: Record<
  ItemKind,
  { packs: string; unitsPerPack?: string; price: string; pack: [string, string]; unit: [string, string] }
> = {
  flower: {
    packs: 'Bunches',
    unitsPerPack: 'Stems per bunch',
    price: 'Price per bunch',
    pack: ['bunch', 'bunches'],
    unit: ['stem', 'stems'],
  },
  foam: {
    packs: 'Cases',
    unitsPerPack: 'Blocks per case',
    price: 'Price per case',
    pack: ['case', 'cases'],
    unit: ['block', 'blocks'],
  },
  receptacle: {
    packs: 'Quantity',
    price: 'Price each',
    pack: ['', ''],
    unit: ['', ''],
  },
};

/** The pack-size field's label. A receptacle only shows it for a purchase that came in packs. */
export const FALLBACK_UNITS_PER_PACK = 'Items per pack';

/** One history line: "3 bunches × 10 stems", "1 case × 36 blocks", "2 bought". */
export function describePurchase(kind: ItemKind, p: Pick<Purchase, 'packs' | 'unitsPerPack'>): string {
  const labels = packLabels[kind];
  if (!labels.unitsPerPack) {
    // A purchase moved here from a flower or foam item still has its pack size.
    return p.unitsPerPack === 1 ? `${p.packs} bought` : `${p.packs} × ${p.unitsPerPack} bought`;
  }
  const pack = labels.pack[p.packs === 1 ? 0 : 1];
  const unit = labels.unit[p.unitsPerPack === 1 ? 0 : 1];
  return `${p.packs} ${pack} × ${p.unitsPerPack} ${unit}`;
}

/** "2026-12-02" shown as "Dec 2, 2026", without shifting the day across time zones. */
export function formatDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/** "2026-12" shown as "December 2026". */
export function formatMonth(isoMonth: string): string {
  const [year, month] = isoMonth.split('-').map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}
