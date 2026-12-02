import type { Purchase } from './types';

/** A price typed into a form ("12", "12.5", "$1,200.00") as whole cents. Undefined if it is not a price. */
export function parseMoneyToCents(text: string): number | undefined {
  const cleaned = text.trim().replace(/^\$/, '').replace(/,/g, '');
  if (!/^(\d+\.?\d{0,2}|\.\d{1,2})$/.test(cleaned)) return undefined;
  return Math.round(Number(cleaned) * 100);
}

/** A whole number of 1 or more, such as bunches or stems per bunch. */
export function parseCount(text: string): number | undefined {
  const cleaned = text.trim();
  if (!/^\d+$/.test(cleaned)) return undefined;
  const value = Number(cleaned);
  return value >= 1 ? value : undefined;
}

/** A tax rate from 0 to 100, with or without a % sign. Blank means no tax. */
export function parseTaxRate(text: string): number | undefined {
  const cleaned = text.trim().replace(/%$/, '').trim();
  if (cleaned === '') return 0;
  if (!/^(\d+\.?\d*|\.\d+)$/.test(cleaned)) return undefined;
  const value = Number(cleaned);
  return value <= 100 ? value : undefined;
}

/** Sort order for purchase history: latest date first, then latest entered first. */
export function newestFirst(
  a: Pick<Purchase, 'date' | 'createdAt'>,
  b: Pick<Purchase, 'date' | 'createdAt'>,
): number {
  return b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);
}

/** Today's date in the phone's own time zone, as YYYY-MM-DD. */
export function todayLocal(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}
