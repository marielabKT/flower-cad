import Dexie, { type EntityTable } from 'dexie';
import type { Arrangement, Item, Purchase, StoredImage, Usage } from '../domain/types';

/**
 * The on-phone database. Only indexed fields are listed in stores().
 * To change the shape later, add a new this.version(n) block; never edit an old one,
 * or existing data on the phone will not upgrade.
 */
export class FlowerCadDb extends Dexie {
  items!: EntityTable<Item, 'id'>;
  purchases!: EntityTable<Purchase, 'id'>;
  arrangements!: EntityTable<Arrangement, 'id'>;
  usages!: EntityTable<Usage, 'id'>;
  images!: EntityTable<StoredImage, 'id'>;

  constructor() {
    super('flower-cad');
    this.version(1).stores({
      items: 'id, kind, name',
      purchases: 'id, itemId, date',
      arrangements: 'id, updatedAt',
      usages: 'id, arrangementId, itemId',
      images: 'id',
    });
  }
}

export const db = new FlowerCadDb();
