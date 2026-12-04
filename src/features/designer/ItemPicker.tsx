import { Link } from 'react-router-dom';
import type { Item, ItemKind } from '../../domain/types';
import { ItemPhoto } from '../../ui/ItemPhoto';
import { kindLabels } from '../../ui/labels';

/** The order an arrangement is built in: the receptacle, then foam, then flowers. */
const buildOrder: ItemKind[] = ['receptacle', 'foam', 'flower'];

export function ItemPicker(props: {
  items: Item[];
  title: string;
  hint?: string;
  onPick: (item: Item) => void;
  onClose: () => void;
}) {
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
        {props.hint && props.items.length > 0 && <p className="hint">{props.hint}</p>}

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
                {group.map((item) => (
                  <li key={item.id}>
                    <button type="button" className="item-row pick" onClick={() => props.onPick(item)}>
                      <ItemPhoto
                        imageId={item.cutoutId ?? item.photoId}
                        alt=""
                        cutout={item.cutoutId !== undefined}
                      />
                      <span className="item-name">{item.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
