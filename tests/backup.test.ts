import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  BACKUP_FORMAT,
  backupFileName,
  backupToBlob,
  countBackup,
  countCurrent,
  createBackup,
  parseBackup,
  restoreBackup,
} from '../src/data/backup';
import { db } from '../src/data/db';
import { addItem, getImage, listItems } from '../src/data/items';
import { addPurchase, listPurchasesForItem } from '../src/data/purchases';

async function wipe() {
  await Promise.all(db.tables.map((table) => table.clear()));
}
beforeEach(wipe);

// Bytes that are not valid text, like a real photo, including every byte value.
const photoBytes = Uint8Array.from({ length: 70_000 }, (_, i) => (i * 31 + 7) % 256);
const bunches = { packs: 3, unitsPerPack: 10, pricePerPackCents: 1200, taxRatePercent: 8.25 };

async function seed() {
  const rose = await addItem({
    kind: 'flower',
    name: 'Pink rose',
    details: { color: 'Pink', notes: 'Opens fast' },
    reusable: false,
    photo: new Blob([photoBytes], { type: 'image/jpeg' }),
  });
  const vase = await addItem({ kind: 'receptacle', name: 'Vase', details: { widthIn: 4 }, reusable: true });
  await addPurchase({ itemId: rose.id, date: '2026-12-01', supplier: 'Market', ...bunches });
  await addPurchase({ itemId: vase.id, date: '2026-11-01', ...bunches, unitsPerPack: 1 });
  await db.arrangements.add({
    id: 'a1',
    name: 'Centerpiece',
    pieces: [{ id: 'p1', itemId: rose.id, x: 1, y: 2, scale: 1, rotation: 0, layer: 0 }],
    includeReusable: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  });
  await db.usages.add({ id: 'u1', arrangementId: 'a1', itemId: rose.id, quantity: 3, unitCostCents: 129.9, date: '2026-12-01' });
  return { rose, vase };
}

/** What the file on disk would contain. */
const fileText = async () => backupToBlob(await createBackup()).text();

describe('backup and restore', () => {
  it('brings everything back after the device is wiped, photos included', async () => {
    const { rose, vase } = await seed();
    const before = {
      items: await listItems(),
      rosePurchases: await listPurchasesForItem(rose.id),
      vasePurchases: await listPurchasesForItem(vase.id),
      arrangements: await db.arrangements.toArray(),
      usages: await db.usages.toArray(),
    };
    const text = await fileText();

    await wipe();
    expect(await countCurrent()).toEqual({ items: 0, purchases: 0, designs: 0, photos: 0 });
    await restoreBackup(parseBackup(text));

    expect(await listItems()).toEqual(before.items);
    expect(await listPurchasesForItem(rose.id)).toEqual(before.rosePurchases);
    expect(await listPurchasesForItem(vase.id)).toEqual(before.vasePurchases);
    expect(await db.arrangements.toArray()).toEqual(before.arrangements);
    expect(await db.usages.toArray()).toEqual(before.usages);

    const photo = await getImage(rose.photoId!);
    expect(photo?.type).toBe('image/jpeg');
    expect(new Uint8Array(await photo!.arrayBuffer())).toEqual(photoBytes);
  });

  it('replaces what is on the device instead of mixing the two', async () => {
    await seed();
    const text = await fileText();
    await wipe();
    const stray = await addItem({ kind: 'foam', name: 'Added after the backup', details: {}, reusable: false });
    await addPurchase({ itemId: stray.id, date: '2026-12-02', ...bunches });

    await restoreBackup(parseBackup(text));

    expect((await listItems()).map((item) => item.name)).toEqual(['Pink rose', 'Vase']);
    expect(await countCurrent()).toEqual({ items: 2, purchases: 2, designs: 1, photos: 1 });
  });

  it('counts what a backup holds', async () => {
    await seed();
    expect(countBackup(await createBackup())).toEqual({ items: 2, purchases: 2, designs: 1, photos: 1 });
  });

  it('names the file by its date', () => {
    expect(backupFileName('2026-12-02T15:04:05.000Z')).toBe('flower-cad-backup-2026-12-02.json');
  });
});

describe('bad backup files', () => {
  it('refuses files that are not a backup', () => {
    for (const text of ['', 'hello', '[]', '{}', '{"app":"other","formatVersion":1}', 'null']) {
      expect(() => parseBackup(text)).toThrow('not a Flower CAD backup');
    }
  });

  it('refuses a backup from a newer version of the app', async () => {
    const backup = { ...(await createBackup()), formatVersion: BACKUP_FORMAT + 1 };
    expect(() => parseBackup(JSON.stringify(backup))).toThrow('newer version');
  });

  it('refuses a damaged backup', async () => {
    await seed();
    const good = await createBackup();
    const damaged = [
      { ...good, items: undefined },
      { ...good, purchases: 'none' },
      { ...good, items: [{ ...good.items[0], kind: 'tree' }] },
      { ...good, items: [good.items[0], good.items[0]] },
      { ...good, purchases: [{ ...good.purchases[0], packs: 'three' }] },
      { ...good, purchases: [{ ...good.purchases[0], id: undefined }] },
      { ...good, images: [{ id: 'x', type: 'image/jpeg' }] },
      { ...good, exportedAt: undefined },
    ];
    for (const backup of damaged) {
      expect(() => parseBackup(JSON.stringify(backup))).toThrow('damaged');
    }
  });

  it('leaves the device untouched when a restore fails part-way', async () => {
    await seed();
    const good = parseBackup(await fileText());
    await wipe();
    const kept = await addItem({ kind: 'foam', name: 'Still here', details: {}, reusable: false });

    // Photo text that cannot be decoded.
    const badPhoto = { ...good, images: [{ id: 'x', type: 'image/jpeg', base64: '!!! not base64 !!!' }] };
    await expect(restoreBackup(badPhoto)).rejects.toThrow('damaged');

    // Records that clash inside the database, which fails after the wipe has begun.
    const clash = { ...good, purchases: [good.purchases[0], good.purchases[0]] };
    await expect(restoreBackup(clash)).rejects.toThrow();

    expect((await listItems()).map((item) => item.id)).toEqual([kept.id]);
    expect(await countCurrent()).toEqual({ items: 1, purchases: 0, designs: 0, photos: 0 });
  });
});
