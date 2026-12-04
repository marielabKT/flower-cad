import { itemKinds } from '../domain/items';
import type { Arrangement, Item, Purchase, StoredImage, Usage } from '../domain/types';
import { db } from './db';

/** Raised when the layout of the backup file changes, so older apps refuse newer files. */
export const BACKUP_FORMAT = 1;

export interface BackupFile {
  app: 'flower-cad';
  formatVersion: number;
  exportedAt: string;
  items: Item[];
  purchases: Purchase[];
  arrangements: Arrangement[];
  usages: Usage[];
  /** Photos as text, so everything fits in one file. */
  images: { id: string; type: string; base64: string }[];
}

export interface BackupCounts {
  items: number;
  purchases: number;
  designs: number;
  photos: number;
}

const NOT_A_BACKUP = 'This file is not a Flower CAD backup.';
const DAMAGED = 'This backup file is damaged and cannot be restored.';
const TOO_NEW =
  'This backup was made by a newer version of the app. Update the app, then restore it.';

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  // In chunks, because spreading a whole photo into one call overflows the call stack.
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function base64ToBlob(base64: string, type: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type });
}

/** Everything on this device, as one object ready to be written to a file. */
export async function createBackup(): Promise<BackupFile> {
  // Read all tables in one transaction so the copy is of a single moment.
  const [items, purchases, arrangements, usages, images] = await db.transaction(
    'r',
    db.tables,
    () =>
      Promise.all([
        db.items.toArray(),
        db.purchases.toArray(),
        db.arrangements.toArray(),
        db.usages.toArray(),
        db.images.toArray(),
      ]),
  );
  return {
    app: 'flower-cad',
    formatVersion: BACKUP_FORMAT,
    exportedAt: new Date().toISOString(),
    items,
    purchases,
    arrangements,
    usages,
    images: await Promise.all(
      images.map(async (image) => ({
        id: image.id,
        type: image.blob.type,
        base64: await blobToBase64(image.blob),
      })),
    ),
  };
}

export function backupToBlob(backup: BackupFile): Blob {
  return new Blob([JSON.stringify(backup)], { type: 'application/json' });
}

/** "flower-cad-backup-2026-12-02.json" */
export function backupFileName(exportedAt: string): string {
  return `flower-cad-backup-${exportedAt.slice(0, 10)}.json`;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string';
const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

function rows(value: unknown, isValid: (row: Record<string, unknown>) => boolean): void {
  if (!Array.isArray(value)) throw new Error(DAMAGED);
  const ids = new Set<unknown>();
  for (const row of value) {
    if (!isRecord(row) || !isText(row.id) || ids.has(row.id) || !isValid(row)) {
      throw new Error(DAMAGED);
    }
    ids.add(row.id);
  }
}

/**
 * Reads the text of a backup file and checks it before anything is restored.
 * Throws an Error whose message can be shown to the user.
 */
export function parseBackup(text: string): BackupFile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(NOT_A_BACKUP);
  }
  if (!isRecord(parsed) || parsed.app !== 'flower-cad' || !isNumber(parsed.formatVersion)) {
    throw new Error(NOT_A_BACKUP);
  }
  if (parsed.formatVersion > BACKUP_FORMAT) throw new Error(TOO_NEW);
  if (!isText(parsed.exportedAt)) throw new Error(DAMAGED);

  rows(
    parsed.items,
    (item) =>
      itemKinds.includes(item.kind as never) &&
      isText(item.name) &&
      isText(item.unit) &&
      isRecord(item.details),
  );
  rows(
    parsed.purchases,
    (p) =>
      isText(p.itemId) &&
      isText(p.date) &&
      [p.packs, p.unitsPerPack, p.pricePerPackCents, p.taxRatePercent].every(isNumber),
  );
  rows(parsed.arrangements, (a) => isText(a.name) && Array.isArray(a.pieces));
  rows(
    parsed.usages,
    (u) => isText(u.itemId) && isNumber(u.quantity) && (u.unitCostCents === null || isNumber(u.unitCostCents)),
  );
  rows(parsed.images, (image) => isText(image.type) && isText(image.base64));

  return parsed as unknown as BackupFile;
}

export function countBackup(backup: BackupFile): BackupCounts {
  return {
    items: backup.items.length,
    purchases: backup.purchases.length,
    designs: backup.arrangements.length,
    photos: backup.images.length,
  };
}

export async function countCurrent(): Promise<BackupCounts> {
  const [items, purchases, designs, photos] = await Promise.all([
    db.items.count(),
    db.purchases.count(),
    db.arrangements.count(),
    db.images.count(),
  ]);
  return { items, purchases, designs, photos };
}

/**
 * Replaces everything on this device with the backup. All or nothing: if any part fails,
 * the data that was here before is left exactly as it was.
 */
export async function restoreBackup(backup: BackupFile): Promise<void> {
  let images: StoredImage[];
  try {
    images = backup.images.map((image) => ({
      id: image.id,
      blob: base64ToBlob(image.base64, image.type),
    }));
  } catch {
    throw new Error(DAMAGED);
  }
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
    await db.items.bulkAdd(backup.items);
    await db.purchases.bulkAdd(backup.purchases);
    await db.arrangements.bulkAdd(backup.arrangements);
    await db.usages.bulkAdd(backup.usages);
    await db.images.bulkAdd(images);
  });
}
