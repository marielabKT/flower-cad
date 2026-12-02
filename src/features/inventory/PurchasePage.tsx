import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { getItem, listItems } from '../../data/items';
import { getLastTaxRate } from '../../data/preferences';
import {
  addPurchase,
  deletePurchase,
  listPurchasesForItem,
  updatePurchase,
} from '../../data/purchases';
import { formatCents, purchaseTotalCents, purchaseUnits } from '../../domain/costing';
import { perUnitWords, unitWord } from '../../domain/items';
import { parseCount, parseMoneyToCents, parseTaxRate, todayLocal } from '../../domain/purchases';
import type { Item, Purchase } from '../../domain/types';
import { ConfirmDelete } from '../../ui/ConfirmDelete';
import { Missing } from '../../ui/Missing';
import { useLoaded } from '../../ui/useLoaded';
import { FALLBACK_UNITS_PER_PACK, formatDate, packLabels } from '../../ui/labels';

/** Records a new purchase, or corrects an existing one when the address names a purchase. */
export function PurchasePage() {
  const { itemId = '', purchaseId } = useParams();
  const data = useLoaded(async () => {
    const item = await getItem(itemId);
    if (!item) return 'no-item';
    const purchases = await listPurchasesForItem(itemId);
    if (!purchaseId) return { item, last: purchases[0] };
    const existing = purchases.find((p) => p.id === purchaseId);
    return existing ? { item, existing, items: await listItems() } : 'no-purchase';
  }, `${itemId}/${purchaseId ?? 'new'}`);

  if (data === undefined) return null;
  if (data === 'no-item') return <Missing />;
  if (data === 'no-purchase') return <Missing what="purchase" />;
  return <PurchaseForm key={`${itemId}/${purchaseId ?? 'new'}`} {...data} />;
}

function PurchaseForm({
  item: openedItem,
  existing,
  last,
  items = [],
}: {
  /** The item whose page this form was opened from. */
  item: Item;
  /** The purchase being corrected. */
  existing?: Purchase;
  /** Every item, so a purchase recorded on the wrong one can be moved. */
  items?: Item[];
  /** This item's most recent purchase; a new one usually repeats its bunch size and supplier. */
  last?: Purchase;
}) {
  const navigate = useNavigate();
  const [itemId, setItemId] = useState(openedItem.id);
  const item = items.find((candidate) => candidate.id === itemId) ?? openedItem;
  const labels = packLabels[item.kind];
  // A receptacle is bought singly, unless this purchase already has a pack size to keep.
  const unitsPerPackLabel =
    labels.unitsPerPack ??
    (existing && existing.unitsPerPack !== 1 ? FALLBACK_UNITS_PER_PACK : undefined);
  const itemPath = `/inventory/${openedItem.id}`;
  const start = existing ?? last;

  const [packs, setPacks] = useState(existing ? String(existing.packs) : '1');
  const [unitsPerPack, setUnitsPerPack] = useState(
    start ? String(start.unitsPerPack) : item.kind === 'foam' ? '1' : '',
  );
  const [price, setPrice] = useState(
    existing ? (existing.pricePerPackCents / 100).toFixed(2) : '',
  );
  const [taxRate, setTaxRate] = useState(
    existing ? String(existing.taxRatePercent) : getLastTaxRate,
  );
  const [date, setDate] = useState(existing?.date ?? todayLocal());
  const [supplier, setSupplier] = useState(start?.supplier ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const parsed = {
    packs: parseCount(packs),
    unitsPerPack: unitsPerPackLabel ? parseCount(unitsPerPack) : 1,
    pricePerPackCents: parseMoneyToCents(price),
    taxRatePercent: parseTaxRate(taxRate),
  };
  const amounts =
    parsed.packs !== undefined &&
    parsed.unitsPerPack !== undefined &&
    parsed.pricePerPackCents !== undefined &&
    parsed.taxRatePercent !== undefined
      ? {
          packs: parsed.packs,
          unitsPerPack: parsed.unitsPerPack,
          pricePerPackCents: parsed.pricePerPackCents,
          taxRatePercent: parsed.taxRatePercent,
        }
      : null;

  function firstProblem(): string {
    if (parsed.packs === undefined) return `${labels.packs} must be a whole number, 1 or more.`;
    if (parsed.unitsPerPack === undefined)
      return `${unitsPerPackLabel} must be a whole number, 1 or more.`;
    if (parsed.pricePerPackCents === undefined)
      return `Enter the ${labels.price.toLowerCase()} in dollars, like 12.00.`;
    if (parsed.taxRatePercent === undefined) return 'Tax rate must be between 0 and 100.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'Pick the date you bought it.';
    return '';
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const problem = firstProblem();
    if (problem || !amounts) {
      setError(problem);
      return;
    }
    setSaving(true);
    try {
      if (existing) {
        await updatePurchase(existing.id, { itemId: item.id, date, supplier, ...amounts });
      } else {
        await addPurchase({ itemId: item.id, date, supplier, ...amounts });
      }
      // A moved purchase lands on the page of the item it now belongs to.
      navigate(`/inventory/${item.id}`);
    } catch {
      setError('The purchase could not be saved. Your details are still here; try again.');
      setSaving(false);
    }
  }

  const units = amounts ? purchaseUnits(amounts) : 0;
  const total = amounts ? purchaseTotalCents(amounts) : 0;

  return (
    <form className="form" onSubmit={onSubmit} noValidate>
      <div className="page-head">
        <h1>{existing ? 'Edit purchase' : 'Record purchase'}</h1>
        <Link to={itemPath} className="link">
          Cancel
        </Link>
      </div>
      {existing && items.length > 1 ? (
        <label className="field">
          <span>Item</span>
          <select value={itemId} onChange={(e) => setItemId(e.target.value)}>
            {items.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {candidate.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="muted flush">{item.name}</p>
      )}
      {item.id !== openedItem.id && (
        <p className="hint">Saving moves this purchase from {openedItem.name} to {item.name}.</p>
      )}

      <div className="field-row">
        <label className="field">
          <span>{labels.packs}</span>
          <input
            inputMode="numeric"
            value={packs}
            onChange={(e) => setPacks(e.target.value)}
            autoComplete="off"
          />
        </label>
        {unitsPerPackLabel && (
          <label className="field">
            <span>{unitsPerPackLabel}</span>
            <input
              inputMode="numeric"
              value={unitsPerPack}
              onChange={(e) => setUnitsPerPack(e.target.value)}
              autoComplete="off"
            />
          </label>
        )}
      </div>
      {item.kind === 'foam' && (
        <p className="hint">Buying single blocks? Leave blocks per case at 1.</p>
      )}

      <div className="field-row">
        <label className="field">
          <span>{labels.price} ($)</span>
          <input
            inputMode="decimal"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="0.00"
            autoComplete="off"
          />
        </label>
        <label className="field">
          <span>Tax rate (%)</span>
          <input
            inputMode="decimal"
            value={taxRate}
            onChange={(e) => setTaxRate(e.target.value)}
            placeholder="0"
            autoComplete="off"
          />
        </label>
      </div>

      <div className="field-row">
        <label className="field">
          <span>Date bought</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="field">
          <span>Supplier</span>
          <input value={supplier} onChange={(e) => setSupplier(e.target.value)} />
        </label>
      </div>

      <dl className="stats" aria-live="polite">
        <div>
          <dt>Total paid</dt>
          <dd>{amounts ? formatCents(total) : '—'}</dd>
        </div>
        {unitsPerPackLabel && (
          <div>
            <dt>You get</dt>
            <dd>{amounts ? `${units} ${unitWord(item.unit, units)}` : '—'}</dd>
          </div>
        )}
        <div>
          <dt>Cost {perUnitWords(item.unit)}</dt>
          <dd>{amounts ? formatCents(total / units) : '—'}</dd>
        </div>
      </dl>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <button type="submit" className="button primary" disabled={saving}>
        {saving ? 'Saving…' : existing ? 'Save changes' : 'Save purchase'}
      </button>

      {existing && (
        <ConfirmDelete
          label="Delete purchase"
          warning={`Delete the purchase from ${formatDate(existing.date)}? The item's cost and stock are worked out again without it. This cannot be undone.`}
          onConfirm={async () => {
            await deletePurchase(existing.id);
            navigate(itemPath, { replace: true });
          }}
        />
      )}
    </form>
  );
}
