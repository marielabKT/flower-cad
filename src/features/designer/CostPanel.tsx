import { designCost, formatCents, type DesignCostLine } from '../../domain/costing';
import { DESIGN_VIEWS } from '../../domain/design';
import { perUnitWords, unitWord } from '../../domain/items';
import type { Extra, Item, Piece } from '../../domain/types';
import { viewLabels } from '../../ui/labels';

/** 12, 0.5, 2.25: no trailing zeros. */
const amount = (quantity: number) => String(Math.round(quantity * 100) / 100);

/** Where a line's count comes from: "Front 6, Top 4 + 2 extra", or how a base item was counted. */
function breakdown(line: DesignCostLine, item: Item): string {
  const views = DESIGN_VIEWS.filter((view) => (line.byView[view] ?? 0) > 0);
  const parts: string[] = [];
  if (item.kind === 'flower') {
    if (views.length > 1 || (views.length === 1 && views[0] !== 'front') || line.extra > 0) {
      parts.push(views.map((view) => `${viewLabels[view]} ${amount(line.byView[view]!)}`).join(', '));
    }
  } else if (views.length > 1) {
    parts.push(`Shown in ${views.length} views, counted once`);
  }
  if (line.extra > 0) parts.push(`${amount(line.extra)} extra`);
  return parts.filter(Boolean).join(' + ');
}

export function CostPanel(props: {
  pieces: Piece[];
  extras: Extra[];
  includeReusable: boolean;
  itemsById: Map<string, Item>;
  unitCosts: Map<string, number | null>;
  onIncludeReusable: (include: boolean) => void;
  onAddExtra: () => void;
  onExtraQuantity: (id: string, quantity: number) => void;
  onRemoveExtra: (id: string) => void;
}) {
  const { itemsById } = props;
  const cost = designCost(props, itemsById, props.unitCosts);
  const hasReusable = cost.lines.some((line) => itemsById.get(line.itemId)?.reusable);

  return (
    <>
      <h2>Cost</h2>
      <div className="cost-total" aria-live="polite">
        <span>Materials</span>
        <strong>{formatCents(cost.totalCents)}</strong>
      </div>
      {cost.unpriced > 0 && (
        <p className="warning" role="status">
          {cost.unpriced === 1 ? '1 item has' : `${cost.unpriced} items have`} no purchases yet, so
          the total is missing {cost.unpriced === 1 ? 'its' : 'their'} cost. Record a purchase in
          Inventory to price {cost.unpriced === 1 ? 'it' : 'them'}.
        </p>
      )}

      {cost.lines.length > 0 && (
        <ul className="item-list cost-lines">
          {cost.lines.map((line) => {
            const item = itemsById.get(line.itemId)!;
            const detail = breakdown(line, item);
            return (
              <li key={line.itemId} className="item-row spread">
                <div>
                  <div className="item-name">{item.name}</div>
                  <div className="muted small">
                    {amount(line.quantity)} {unitWord(item.unit, line.quantity)}
                    {line.unitCostCents !== null &&
                      ` × ${formatCents(line.unitCostCents)} ${perUnitWords(item.unit)}`}
                  </div>
                  {detail && <div className="muted small">{detail}</div>}
                </div>
                <div className="item-name">
                  {line.excluded ? (
                    <span className="muted small">Reusable, not counted</span>
                  ) : line.unitCostCents === null ? (
                    <span className="muted small">No price yet</span>
                  ) : (
                    formatCents(line.costCents)
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {hasReusable && (
        <label className="check">
          <input
            type="checkbox"
            checked={props.includeReusable}
            onChange={(event) => props.onIncludeReusable(event.target.checked)}
          />
          <span>Count reusable receptacles in the cost</span>
        </label>
      )}
      {cost.lines.length > 0 && (
        <p className="hint">
          Flowers add up across views. A receptacle or foam block shown in several views is counted
          once.
        </p>
      )}

      <h2>Extras</h2>
      <p className="hint">Material you use but do not draw, such as greenery, filler, or hidden stems.</p>
      {props.extras.length > 0 && (
        <ul className="item-list">
          {props.extras.map((extra) => {
            const item = itemsById.get(extra.itemId);
            if (!item) return null;
            return (
              <li key={extra.id} className="item-row">
                <div className="grow item-name">{item.name}</div>
                <div className="stepper">
                  <button
                    type="button"
                    className="button"
                    aria-label={`One fewer ${item.name}`}
                    disabled={extra.quantity <= 1}
                    onClick={() => props.onExtraQuantity(extra.id, extra.quantity - 1)}
                  >
                    −
                  </button>
                  <output aria-label={`${item.name} quantity`}>{extra.quantity}</output>
                  <button
                    type="button"
                    className="button"
                    aria-label={`One more ${item.name}`}
                    onClick={() => props.onExtraQuantity(extra.id, extra.quantity + 1)}
                  >
                    +
                  </button>
                  <button
                    type="button"
                    className="button danger-outline"
                    aria-label={`Remove ${item.name} from extras`}
                    onClick={() => props.onRemoveExtra(extra.id)}
                  >
                    ✕
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <button type="button" className="button" onClick={props.onAddExtra}>
        Add extra
      </button>
    </>
  );
}
