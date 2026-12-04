import { averageUnitCostCents, designCost } from '../domain/costing';
import { materialsTaken } from '../domain/making';
import { todayLocal } from '../domain/purchases';
import type { Arrangement, Extra, Piece, Usage } from '../domain/types';
import { db } from './db';
import { newId } from './ids';

export async function createArrangement(): Promise<Arrangement> {
  const now = new Date().toISOString();
  const arrangement: Arrangement = {
    id: newId(),
    name: `Design ${(await db.arrangements.count()) + 1}`,
    pieces: [],
    includeReusable: false,
    createdAt: now,
    updatedAt: now,
  };
  await db.arrangements.add(arrangement);
  return arrangement;
}

export function getArrangement(id: string): Promise<Arrangement | undefined> {
  return db.arrangements.get(id);
}

/** Every design, most recently changed first. */
export function listArrangements(): Promise<Arrangement[]> {
  return db.arrangements.orderBy('updatedAt').reverse().toArray();
}

/** Saves a design's contents. Refused if the design has been deleted meanwhile. */
export async function saveArrangement(
  id: string,
  changes: { name: string; pieces: Piece[]; extras?: Extra[]; includeReusable?: boolean },
): Promise<void> {
  await db.transaction('rw', db.arrangements, async () => {
    const arrangement = await db.arrangements.get(id);
    if (!arrangement) throw new Error('That design no longer exists.');
    await db.arrangements.put({
      ...arrangement,
      name: changes.name.trim() || 'Untitled design',
      pieces: changes.pieces,
      extras: changes.extras ?? arrangement.extras ?? [],
      includeReusable: changes.includeReusable ?? arrangement.includeReusable,
      updatedAt: new Date().toISOString(),
    });
  });
}

/** Stores the small picture shown in the designs list, replacing the earlier one. */
export async function saveThumbnail(id: string, thumbnail: Blob): Promise<void> {
  await db.transaction('rw', db.arrangements, db.images, async () => {
    const arrangement = await db.arrangements.get(id);
    if (!arrangement) return;
    const thumbnailId = newId();
    await db.images.add({ id: thumbnailId, blob: thumbnail });
    if (arrangement.thumbnailId) await db.images.delete(arrangement.thumbnailId);
    // Leave updatedAt alone: redrawing the picture is not a change to the design.
    await db.arrangements.put({ ...arrangement, thumbnailId });
  });
}

/** Makes an independent copy of a design, as a design not yet made. */
export async function copyArrangement(id: string): Promise<Arrangement> {
  return db.transaction('rw', db.arrangements, db.images, async () => {
    const original = await db.arrangements.get(id);
    if (!original) throw new Error('That design no longer exists.');
    const now = new Date().toISOString();
    const copy: Arrangement = {
      ...original,
      id: newId(),
      name: `${original.name} copy`,
      pieces: original.pieces.map((piece) => ({ ...piece, id: newId() })),
      createdAt: now,
      updatedAt: now,
    };
    delete copy.madeAt;
    delete copy.thumbnailId;
    const thumbnail = original.thumbnailId ? await db.images.get(original.thumbnailId) : undefined;
    if (thumbnail) {
      copy.thumbnailId = newId();
      await db.images.add({ id: copy.thumbnailId, blob: thumbnail.blob });
    }
    await db.arrangements.add(copy);
    return copy;
  });
}

/**
 * Records that an arrangement was actually made: its materials leave stock, and what each
 * cost at this moment is kept, so later price changes do not rewrite what it cost.
 * Works from the saved design, so save any pending change first.
 */
export async function markMade(id: string): Promise<{ arrangement: Arrangement; usages: Usage[] }> {
  return db.transaction('rw', [db.arrangements, db.usages, db.items, db.purchases], async () => {
    const arrangement = await db.arrangements.get(id);
    if (!arrangement) throw new Error('That design no longer exists.');
    if (arrangement.madeAt) throw new Error('This design is already marked as made.');

    const [items, purchases] = await Promise.all([db.items.toArray(), db.purchases.toArray()]);
    const unitCosts = new Map(
      items.map((item) => [
        item.id,
        averageUnitCostCents(purchases.filter((purchase) => purchase.itemId === item.id)),
      ]),
    );
    const cost = designCost(arrangement, new Map(items.map((item) => [item.id, item])), unitCosts);
    const date = todayLocal();
    const usages: Usage[] = materialsTaken(cost).map((taken) => ({
      ...taken,
      id: newId(),
      arrangementId: id,
      date,
    }));
    if (usages.length === 0) throw new Error('There is nothing in this design to take from stock.');

    await db.usages.bulkAdd(usages);
    const made = { ...arrangement, madeAt: new Date().toISOString() };
    await db.arrangements.put(made);
    return { arrangement: made, usages };
  });
}

/** Undoes markMade: the materials go back into stock and the design can be changed again. */
export async function unmarkMade(id: string): Promise<void> {
  await db.transaction('rw', db.arrangements, db.usages, async () => {
    await db.usages.where('arrangementId').equals(id).delete();
    const arrangement = await db.arrangements.get(id);
    if (!arrangement) return;
    const next = { ...arrangement };
    delete next.madeAt;
    await db.arrangements.put(next);
  });
}

/**
 * Deletes a design. If it was made, the record of the materials it used is kept: they really
 * were used, so they stay out of stock.
 */
export async function deleteArrangement(id: string): Promise<void> {
  await db.transaction('rw', db.arrangements, db.images, async () => {
    const arrangement = await db.arrangements.get(id);
    if (!arrangement) return;
    if (arrangement.thumbnailId) await db.images.delete(arrangement.thumbnailId);
    await db.arrangements.delete(id);
  });
}
