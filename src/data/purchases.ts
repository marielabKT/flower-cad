import { newestFirst } from '../domain/purchases';
import type { Purchase, Usage } from '../domain/types';
import { db } from './db';
import { newId } from './ids';
import { setLastTaxRate } from './preferences';

export type NewPurchase = Omit<Purchase, 'id' | 'createdAt'>;

function checkAmounts(input: Omit<NewPurchase, 'itemId'>): void {
  const amounts = [input.packs, input.unitsPerPack, input.pricePerPackCents, input.taxRatePercent];
  if (!amounts.every(Number.isFinite) || input.packs <= 0 || input.unitsPerPack <= 0) {
    throw new Error('A purchase needs a quantity and a price.');
  }
  if (input.pricePerPackCents < 0 || input.taxRatePercent < 0) {
    throw new Error('Price and tax cannot be negative.');
  }
}

export async function addPurchase(input: NewPurchase): Promise<Purchase> {
  checkAmounts(input);

  const purchase: Purchase = {
    ...input,
    supplier: input.supplier?.trim() || undefined,
    id: newId(),
    createdAt: new Date().toISOString(),
  };
  await db.transaction('rw', db.items, db.purchases, async () => {
    if (!(await db.items.get(input.itemId))) throw new Error('That item no longer exists.');
    await db.purchases.add(purchase);
  });
  setLastTaxRate(purchase.taxRatePercent);
  return purchase;
}

/**
 * Corrects a purchase. Naming a different item moves it there. It keeps its place among
 * same-day purchases.
 */
export async function updatePurchase(id: string, changes: NewPurchase): Promise<void> {
  checkAmounts(changes);
  await db.transaction('rw', db.items, db.purchases, async () => {
    const purchase = await db.purchases.get(id);
    if (!purchase) throw new Error('That purchase no longer exists.');
    if (!(await db.items.get(changes.itemId))) throw new Error('That item no longer exists.');
    await db.purchases.put({
      ...purchase,
      ...changes,
      supplier: changes.supplier?.trim() || undefined,
    });
  });
  setLastTaxRate(changes.taxRatePercent);
}

export async function deletePurchase(id: string): Promise<void> {
  await db.purchases.delete(id);
}

/** An item's purchases, newest first. */
export async function listPurchasesForItem(itemId: string): Promise<Purchase[]> {
  const purchases = await db.purchases.where('itemId').equals(itemId).toArray();
  return purchases.sort(newestFirst);
}

export function listPurchases(): Promise<Purchase[]> {
  return db.purchases.toArray();
}

export function listUsagesForItem(itemId: string): Promise<Usage[]> {
  return db.usages.where('itemId').equals(itemId).toArray();
}

export function listUsages(): Promise<Usage[]> {
  return db.usages.toArray();
}
