import type { Item, ItemKind, Unit } from './types';

export const itemKinds: ItemKind[] = ['flower', 'receptacle', 'foam'];

export function unitForKind(kind: ItemKind): Unit {
  if (kind === 'flower') return 'stem';
  if (kind === 'foam') return 'block';
  return 'each';
}

/** "stem" / "stems", "block" / "blocks". A receptacle has no unit word of its own. */
export function unitWord(unit: Unit, count: number): string {
  if (unit === 'each') return '';
  return count === 1 ? unit : `${unit}s`;
}

/** The words after a unit price: "$1.30 per stem", "$8.00 each". */
export function perUnitWords(unit: Unit): string {
  return unit === 'each' ? 'each' : `per ${unit}`;
}

/** A size typed into a form. Blank, zero, negative, or not a number all mean "not given". */
export function parseSize(text: string): number | undefined {
  const value = Number(text.trim());
  return text.trim() !== '' && Number.isFinite(value) && value > 0 ? value : undefined;
}

/** Short description under an item's name: its colour, or its size like 4 × 9 × 3 in. */
export function itemSummary(item: Pick<Item, 'details'>): string {
  const { color, widthIn, heightIn, depthIn } = item.details;
  const sizes = [widthIn, heightIn, depthIn].filter((s) => s !== undefined);
  const parts = [];
  if (color) parts.push(color);
  if (sizes.length > 0) parts.push(`${sizes.join(' × ')} in`);
  return parts.join(' · ');
}
