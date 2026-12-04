import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useParams } from 'react-router-dom';
import { getItem } from '../../data/items';
import { listPurchasesForItem, listUsagesForItem } from '../../data/purchases';
import {
  averageUnitCostCents,
  formatCents,
  purchaseTotalCents,
  totalSpentCents,
} from '../../domain/costing';
import { itemSummary, perUnitWords, unitWord } from '../../domain/items';
import { unitsInStock } from '../../domain/stock';
import { ItemPhoto } from '../../ui/ItemPhoto';
import { Missing } from '../../ui/Missing';
import { describePurchase, formatDate, packLabels } from '../../ui/labels';

export function ItemPage() {
  const { itemId = '' } = useParams();
  const data = useLiveQuery(async () => {
    const item = await getItem(itemId);
    if (!item) return null;
    const [purchases, usages] = await Promise.all([
      listPurchasesForItem(itemId),
      listUsagesForItem(itemId),
    ]);
    return { item, purchases, usages };
  }, [itemId]);

  if (data === undefined) return null;
  if (data === null) return <Missing />;

  const { item, purchases, usages } = data;
  const unitCost = averageUnitCostCents(purchases);
  const inStock = unitsInStock(purchases, usages);
  const summary = [itemSummary(item), item.reusable ? 'Reusable' : ''].filter(Boolean).join(' · ');

  return (
    <>
      <div className="page-head">
        <Link to="/inventory" className="link">
          ‹ Inventory
        </Link>
        <Link to={`/inventory/${item.id}/edit`} className="link">
          Edit
        </Link>
      </div>
      <h1>{item.name}</h1>
      {summary && <p className="muted">{summary}</p>}
      <ItemPhoto
        imageId={item.cutoutId ?? item.photoId}
        alt={item.name}
        large
        cutout={item.cutoutId !== undefined}
      />
      {item.photoId && (
        <Link to={`/inventory/${item.id}/cutout`} className="button wide">
          {item.cutoutId ? 'Change cut-out' : 'Make cut-out'}
        </Link>
      )}
      {item.photoId && (
        <Link to={`/inventory/${item.id}/measure`} className="button wide">
          Measure from photo
        </Link>
      )}
      <Link to={`/inventory/${item.id}/ar`} className="button wide">
        Measure with camera
      </Link>
      {item.details.notes && <p>{item.details.notes}</p>}

      <dl className="stats">
        <div>
          <dt>Cost {perUnitWords(item.unit)}</dt>
          <dd>{unitCost === null ? '—' : formatCents(unitCost)}</dd>
        </div>
        <div>
          <dt>In stock</dt>
          <dd>
            {inStock} {unitWord(item.unit, inStock)}
          </dd>
        </div>
        <div>
          <dt>Total spent</dt>
          <dd>{formatCents(totalSpentCents(purchases))}</dd>
        </div>
      </dl>

      <Link to={`/inventory/${item.id}/purchase`} className="button primary wide">
        Record purchase
      </Link>

      <h2>Purchase history</h2>
      {purchases.length > 0 && <p className="hint">Tap a purchase to correct or delete it.</p>}
      {purchases.length === 0 ? (
        <div className="empty">No purchases yet.</div>
      ) : (
        <ul className="item-list">
          {purchases.map((p) => (
            <li key={p.id}>
              <Link
                to={`/inventory/${item.id}/purchase/${p.id}`}
                className="item-row spread"
                aria-label={`Edit purchase from ${formatDate(p.date)}`}
              >
              <div>
                <div className="item-name">{formatDate(p.date)}</div>
                <div className="muted small">
                  {describePurchase(item.kind, p)} · {formatCents(p.pricePerPackCents)}{' '}
                  {packLabels[item.kind].unitsPerPack
                    ? `per ${packLabels[item.kind].pack[0]}`
                    : p.unitsPerPack === 1
                      ? 'each'
                      : 'per pack'}
                </div>
                <div className="muted small">
                  {[`${p.taxRatePercent}% tax`, p.supplier].filter(Boolean).join(' · ')}
                </div>
              </div>
              <div className="item-name">{formatCents(purchaseTotalCents(p))}</div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
