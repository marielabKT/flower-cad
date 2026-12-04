import { unitForKind } from '../domain/items';
import type { Arrangement, Item, ItemDetails, ItemKind } from '../domain/types';
import { db } from './db';
import { newId } from './ids';

export interface NewItem {
  kind: ItemKind;
  name: string;
  details: ItemDetails;
  reusable: boolean;
  photo?: Blob;
}

/** Saves an item and its photo together, so a failed save never leaves a photo with no item. */
export async function addItem(input: NewItem): Promise<Item> {
  const name = input.name.trim();
  if (name === '') throw new Error('An item needs a name.');

  const item: Item = {
    id: newId(),
    kind: input.kind,
    name,
    unit: unitForKind(input.kind),
    details: input.details,
    reusable: input.kind === 'receptacle' && input.reusable,
    createdAt: new Date().toISOString(),
  };

  await db.transaction('rw', db.items, db.images, async () => {
    if (input.photo) {
      item.photoId = newId();
      await db.images.add({ id: item.photoId, blob: input.photo });
    }
    await db.items.add(item);
  });
  return item;
}

/**
 * Changes an item's details, including its kind. Its purchases are kept as entered and are
 * counted in the new kind's unit. A new photo replaces the old one; leaving photo out keeps
 * the current photo.
 */
export async function updateItem(id: string, changes: NewItem): Promise<void> {
  const name = changes.name.trim();
  if (name === '') throw new Error('An item needs a name.');

  await db.transaction('rw', db.items, db.images, async () => {
    const item = await db.items.get(id);
    if (!item) throw new Error('That item no longer exists.');
    const next: Item = {
      ...item,
      kind: changes.kind,
      unit: unitForKind(changes.kind),
      name,
      details: changes.details,
      reusable: changes.kind === 'receptacle' && changes.reusable,
    };
    if (changes.photo) {
      // The cut-out was made from the old photo, so it goes too.
      const old = [item.photoId, item.cutoutId].filter((imageId) => imageId !== undefined);
      next.photoId = newId();
      delete next.cutoutId;
      await db.images.add({ id: next.photoId, blob: changes.photo });
      await db.images.bulkDelete(old);
    }
    await db.items.put(next);
  });
}

const usesItem = (id: string) => (arrangement: Arrangement) =>
  arrangement.pieces.some((piece) => piece.itemId === id) ||
  (arrangement.extras ?? []).some((extra) => extra.itemId === id);

/** How many designs use this item, drawn on a view or listed as an extra. */
export function countDesignsUsing(id: string): Promise<number> {
  return db.arrangements.filter(usesItem(id)).count();
}

/**
 * Deletes an item with its photos and purchase history, and takes it out of every design it
 * was placed in. Usage records of arrangements already made are kept, so their cost stays.
 */
export async function deleteItem(id: string): Promise<void> {
  await db.transaction('rw', [db.items, db.images, db.purchases, db.arrangements], async () => {
    const item = await db.items.get(id);
    if (!item) return;
    await db.arrangements.filter(usesItem(id)).modify((arrangement) => {
      arrangement.pieces = arrangement.pieces.filter((piece) => piece.itemId !== id);
      arrangement.extras = (arrangement.extras ?? []).filter((extra) => extra.itemId !== id);
    });
    await db.purchases.where('itemId').equals(id).delete();
    await db.images.bulkDelete([item.photoId, item.cutoutId].filter((imageId) => imageId !== undefined));
    await db.items.delete(id);
  });
}

/**
 * Records an item's measured width, height, or both, leaving its other details alone.
 * A measurement that is left out keeps whatever was recorded before.
 */
export async function setItemSize(id: string, size: { widthIn?: number; heightIn?: number }): Promise<void> {
  const given = [size.widthIn, size.heightIn].filter((value) => value !== undefined);
  if (given.length === 0 || !given.every((value) => value > 0)) {
    throw new Error('A size needs a width or a height above zero.');
  }
  await db.transaction('rw', db.items, async () => {
    const item = await db.items.get(id);
    if (!item) throw new Error('That item no longer exists.');
    await db.items.put({ ...item, details: { ...item.details, ...size } });
  });
}

/** Stores an item's cut-out (its photo with the background removed), replacing any earlier one. */
export async function saveCutout(id: string, cutout: Blob): Promise<void> {
  await db.transaction('rw', db.items, db.images, async () => {
    const item = await db.items.get(id);
    if (!item) throw new Error('That item no longer exists.');
    const cutoutId = newId();
    await db.images.add({ id: cutoutId, blob: cutout });
    if (item.cutoutId) await db.images.delete(item.cutoutId);
    await db.items.put({ ...item, cutoutId });
  });
}

/** Deletes an item's cut-out. Its original photo is kept. */
export async function removeCutout(id: string): Promise<void> {
  await db.transaction('rw', db.items, db.images, async () => {
    const item = await db.items.get(id);
    if (!item?.cutoutId) return;
    await db.images.delete(item.cutoutId);
    const next = { ...item };
    delete next.cutoutId;
    await db.items.put(next);
  });
}

export function listItems(): Promise<Item[]> {
  return db.items.orderBy('name').toArray();
}

export function getItem(id: string): Promise<Item | undefined> {
  return db.items.get(id);
}

export async function getImage(id: string): Promise<Blob | undefined> {
  return (await db.images.get(id))?.blob;
}
