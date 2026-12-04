import { designCost, formatCents } from '../../domain/costing';
import { perUnitWords, unitWord } from '../../domain/items';
import { checkStock, madeCostCents, materialsTaken } from '../../domain/making';
import type { Extra, Item, Piece, Usage } from '../../domain/types';
import { ConfirmAction } from '../../ui/ConfirmDelete';
import { formatDate } from '../../ui/labels';

/** 12, 0.5, 2.25: no trailing zeros. */
const amount = (quantity: number) => String(Math.round(quantity * 100) / 100);
const units = (item: Item, quantity: number) =>
  [amount(quantity), unitWord(item.unit, quantity)].filter(Boolean).join(' ');

/** The "I made this" button with its check of what will leave stock. */
export function MakePanel(props: {
  pieces: Piece[];
  extras: Extra[];
  includeReusable: boolean;
  itemsById: Map<string, Item>;
  unitCosts: Map<string, number | null>;
  stockOf: (itemId: string) => number;
  onMake: () => Promise<void>;
}) {
  const { itemsById } = props;
  const cost = designCost(props, itemsById, props.unitCosts);
  const taken = checkStock(materialsTaken(cost), props.stockOf);
  const kept = cost.lines.filter((line) => line.excluded);
  const short = taken.filter((line) => line.short);

  return (
    <>
      <h2>Make it</h2>
      <p className="hint">
        When you have built this arrangement, mark it as made. Its materials are taken out of your
        stock and its cost is kept at today’s prices.
      </p>
      <ConfirmAction
        label="I made this"
        confirmLabel="Yes, I made it"
        cancelLabel="Not yet"
        disabled={taken.length === 0}
        onConfirm={props.onMake}
      >
        <p>This takes from your stock:</p>
        <ul className="plain-list">
          {taken.map((line) => {
            const item = itemsById.get(line.itemId)!;
            return (
              <li key={line.itemId} className={line.short ? 'short' : undefined}>
                <strong>{item.name}:</strong> {units(item, line.quantity)}{' '}
                <span className="muted">
                  ({line.short ? 'only ' : ''}
                  {amount(line.inStock)} in stock)
                </span>
              </li>
            );
          })}
        </ul>
        {short.length > 0 && (
          <p className="warning">
            You do not have enough of {short.length === 1 ? 'one item' : `${short.length} items`}.
            You can still mark it as made, and stock will show below zero until you record the
            missing purchase.
          </p>
        )}
        {kept.map((line) => (
          <p key={line.itemId} className="muted small">
            {itemsById.get(line.itemId)!.name} is reusable and not counted, so it stays in stock.
          </p>
        ))}
        {cost.unpriced > 0 && (
          <p className="muted small">
            Items with no purchases add nothing to the recorded cost of {formatCents(cost.totalCents)}.
          </p>
        )}
      </ConfirmAction>
      {taken.length === 0 && <p className="hint">Add something that counts toward the cost first.</p>}
    </>
  );
}

/** A made arrangement: what it used and what that cost on the day, from its frozen records. */
export function MadePanel(props: {
  madeAt: string;
  usages: Usage[];
  itemsById: Map<string, Item>;
  onUnmake: () => Promise<void>;
}) {
  const made = new Date(props.madeAt);
  const day = `${made.getFullYear()}-${String(made.getMonth() + 1).padStart(2, '0')}-${String(made.getDate()).padStart(2, '0')}`;

  return (
    <>
      <p className="success" role="status">
        Made on {formatDate(day)}. This design is locked; make a copy to change it.
      </p>
      <h2>Cost</h2>
      <div className="cost-total">
        <span>Materials, at that day’s prices</span>
        <strong>{formatCents(madeCostCents(props.usages))}</strong>
      </div>
      <ul className="item-list cost-lines">
        {props.usages.map((usage) => {
          const item = props.itemsById.get(usage.itemId);
          return (
            <li key={usage.id} className="item-row spread">
              <div>
                <div className="item-name">{item?.name ?? 'Deleted item'}</div>
                <div className="muted small">
                  {item ? units(item, usage.quantity) : amount(usage.quantity)}
                  {usage.unitCostCents !== null &&
                    ` × ${formatCents(usage.unitCostCents)}${item ? ` ${perUnitWords(item.unit)}` : ''}`}
                </div>
              </div>
              <div className="item-name">
                {usage.unitCostCents === null ? (
                  <span className="muted small">No price</span>
                ) : (
                  formatCents(Math.round(usage.quantity * usage.unitCostCents))
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="hint">These materials were taken out of your stock.</p>
      <ConfirmAction
        label="Mark as not made"
        confirmLabel="Yes, put them back"
        cancelLabel="Leave it"
        danger
        onConfirm={props.onUnmake}
      >
        <p>
          Mark this as not made? Its materials go back into stock, the recorded cost is dropped,
          and the design can be changed again.
        </p>
      </ConfirmAction>
    </>
  );
}
