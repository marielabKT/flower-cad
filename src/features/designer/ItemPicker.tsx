import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Item, ItemKind } from '../../domain/types';
import { ItemPhoto } from '../../ui/ItemPhoto';
import { kindLabels } from '../../ui/labels';

/** The order an arrangement is built in: the receptacle, then foam, then flowers. */
const buildOrder: ItemKind[] = ['receptacle', 'foam', 'flower'];

export interface Pick {
  item: Item;
  count: number;
}

/**
 * Chooses items from the inventory, any number of each. Tapping an item counts one more of it,
 * and nothing is added until the Add button at the foot is pressed.
 */
export function ItemPicker(props: {
  items: Item[];
  title: string;
  hint?: string;
  onAdd: (picks: Pick[]) => void;
  onClose: () => void;
}) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);

  function change(itemId: string, by: number) {
    setCounts((current) => ({ ...current, [itemId]: Math.max(0, (current[itemId] ?? 0) + by) }));
  }

  function add() {
    props.onAdd(
      props.items
        .filter((item) => (counts[item.id] ?? 0) > 0)
        .map((item) => ({ item, count: counts[item.id] })),
    );
  }

  return (
    <div className="sheet-backdrop" onClick={props.onClose}>
      <div
        className="sheet"
        role="dialog"
        aria-label={props.title}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="page-head">
          <h2 className="sheet-title">{props.title}</h2>
          <button type="button" className="link plain" onClick={props.onClose}>
            Close
          </button>
        </div>
        {props.items.length > 0 && (
          <p className="hint">
            {props.hint ? `${props.hint} ` : ''}Tap an item once for each one you want, then press Add.
          </p>
        )}

        {props.items.length === 0 && (
          <>
            <div className="empty">Your inventory is empty.</div>
            <Link to="/inventory/new" className="button primary wide">
              Add an item
            </Link>
          </>
        )}

        {buildOrder.map((kind) => {
          const group = props.items.filter((item) => item.kind === kind);
          if (group.length === 0) return null;
          return (
            <section key={kind}>
              <h2>{kindLabels[kind].many}</h2>
              <ul className="item-list">
                {group.map((item) => {
                  const count = counts[item.id] ?? 0;
                  return (
                    <li key={item.id} className={count > 0 ? 'item-row picked' : 'item-row'}>
                      <button
                        type="button"
                        className="pick grow"
                        aria-label={`One more ${item.name}`}
                        onClick={() => change(item.id, 1)}
                      >
                        <ItemPhoto
                          imageId={item.cutoutId ?? item.photoId}
                          alt=""
                          cutout={item.cutoutId !== undefined}
                        />
                        <span className="item-name">{item.name}</span>
                      </button>
                      <div className="stepper">
                        {count > 0 && (
                          <>
                            <button
                              type="button"
                              className="button"
                              aria-label={`One fewer ${item.name}`}
                              onClick={() => change(item.id, -1)}
                            >
                              −
                            </button>
                            <output aria-label={`${item.name} chosen`}>{count}</output>
                          </>
                        )}
                        <button
                          type="button"
                          className="button"
                          aria-label={`One more ${item.name}`}
                          onClick={() => change(item.id, 1)}
                        >
                          +
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}

        {props.items.length > 0 && (
          <div className="sheet-foot">
            <button type="button" className="button primary wide" disabled={total === 0} onClick={add}>
              {total === 0 ? 'Choose items above' : `Add ${total} ${total === 1 ? 'item' : 'items'}`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
