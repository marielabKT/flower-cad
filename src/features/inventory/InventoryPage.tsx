import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { listItems } from '../../data/items';
import { listPurchases, listUsages } from '../../data/purchases';
import { averageUnitCostCents, formatCents } from '../../domain/costing';
import { itemKinds, itemSummary, perUnitWords, unitWord } from '../../domain/items';
import { unitsInStock } from '../../domain/stock';
import type { Item, Purchase, Usage } from '../../domain/types';
import { ItemPhoto } from '../../ui/ItemPhoto';
import { kindLabels } from '../../ui/labels';

function byItem<T extends { itemId: string }>(rows: T[]): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const group = groups.get(row.itemId);
    if (group) group.push(row);
    else groups.set(row.itemId, [row]);
  }
  return groups;
}

function costAndStock(item: Item, purchases: Purchase[], usages: Usage[]): string {
  const unitCost = averageUnitCostCents(purchases);
  if (unitCost === null) return 'No purchases yet';
  const inStock = unitsInStock(purchases, usages);
  const stock = [inStock, unitWord(item.unit, inStock), 'in stock'].filter((p) => p !== '').join(' ');
  return `${formatCents(unitCost)} ${perUnitWords(item.unit)} · ${stock}`;
}

export function InventoryPage() {
  const data = useLiveQuery(async () => {
    const [items, purchases, usages] = await Promise.all([listItems(), listPurchases(), listUsages()]);
    return { items, purchases: byItem(purchases), usages: byItem(usages) };
  });

  return (
    <>
      <div className="page-head">
        <h1>Inventory</h1>
        <Link to="/inventory/new" className="button primary">
          Add item
        </Link>
      </div>
      <p className="muted">Flowers, receptacles, and wet foam blocks.</p>

      {data?.items.length === 0 && <div className="empty">No items yet.</div>}

      {data &&
        itemKinds.map((kind) => {
          const group = data.items.filter((item) => item.kind === kind);
          if (group.length === 0) return null;
          return (
            <section key={kind}>
              <h2>{kindLabels[kind].many}</h2>
              <ul className="item-list">
                {group.map((item) => (
                  <li key={item.id}>
                    <Link to={`/inventory/${item.id}`} className="item-row">
                      <ItemPhoto
                        imageId={item.cutoutId ?? item.photoId}
                        alt=""
                        cutout={item.cutoutId !== undefined}
                      />
                      <div>
                        <div className="item-name">{item.name}</div>
                        <div className="muted small">
                          {[itemSummary(item), item.reusable ? 'Reusable' : '']
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                        <div className="muted small">
                          {costAndStock(
                            item,
                            data.purchases.get(item.id) ?? [],
                            data.usages.get(item.id) ?? [],
                          )}
                        </div>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
    </>
  );
}
