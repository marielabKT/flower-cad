import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { listItems } from '../../data/items';
import { listPurchases } from '../../data/purchases';
import { formatCents, purchaseTotalCents } from '../../domain/costing';
import { itemKinds } from '../../domain/items';
import { newestFirst } from '../../domain/purchases';
import { summarizeSpending } from '../../domain/spending';
import { describePurchase, formatDate, formatMonth, kindLabels } from '../../ui/labels';

const RECENT_COUNT = 10;

export function SpendingPage() {
  const data = useLiveQuery(async () => {
    const [items, purchases] = await Promise.all([listItems(), listPurchases()]);
    return { items: new Map(items.map((item) => [item.id, item])), purchases };
  });
  if (!data) return null;

  const { items, purchases } = data;
  const summary = summarizeSpending(
    purchases,
    new Map([...items].map(([id, item]) => [id, item.kind])),
  );
  const largestMonth = Math.max(1, ...summary.byMonth.map((entry) => entry.cents));
  const recent = [...purchases].sort(newestFirst).slice(0, RECENT_COUNT);

  return (
    <>
      <h1>Spending</h1>
      <p className="muted">What you have paid for materials, tax included.</p>

      {purchases.length === 0 ? (
        <div className="empty">No purchases yet.</div>
      ) : (
        <>
          <dl className="stats">
            <div>
              <dt>This month</dt>
              <dd>{formatCents(summary.thisMonthCents)}</dd>
            </div>
            <div>
              <dt>This year</dt>
              <dd>{formatCents(summary.thisYearCents)}</dd>
            </div>
            <div>
              <dt>All time</dt>
              <dd>{formatCents(summary.totalCents)}</dd>
            </div>
          </dl>
          <p className="muted small">
            {formatCents(summary.taxCents)} of the all-time total was tax.
          </p>

          <h2>By type</h2>
          <ul className="item-list">
            {itemKinds.map((kind) => (
              <li key={kind} className="item-row spread">
                <div>{kindLabels[kind].many}</div>
                <div className="item-name">{formatCents(summary.byKind[kind])}</div>
              </li>
            ))}
          </ul>

          <h2>By month</h2>
          <ul className="item-list">
            {summary.byMonth.map((entry) => (
              <li key={entry.month} className="month-row">
                <div className="item-row spread">
                  <div>{formatMonth(entry.month)}</div>
                  <div className="item-name">{formatCents(entry.cents)}</div>
                </div>
                <div className="bar" aria-hidden="true">
                  <div style={{ width: `${(entry.cents / largestMonth) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>

          <h2>Recent purchases</h2>
          <ul className="item-list">
            {recent.map((purchase) => {
              const item = items.get(purchase.itemId);
              if (!item) return null;
              return (
                <li key={purchase.id}>
                  <Link
                    to={`/inventory/${item.id}/purchase/${purchase.id}`}
                    className="item-row spread"
                  >
                    <div>
                      <div className="item-name">{item.name}</div>
                      <div className="muted small">
                        {formatDate(purchase.date)} · {describePurchase(item.kind, purchase)}
                      </div>
                    </div>
                    <div className="item-name">{formatCents(purchaseTotalCents(purchase))}</div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}
