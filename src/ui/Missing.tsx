import { Link } from 'react-router-dom';

/** Shown when a page's item, purchase, or design has been deleted, for example from an old link. */
export function Missing({
  what = 'item',
  backTo = '/inventory',
  backLabel = 'Inventory',
}: {
  what?: string;
  backTo?: string;
  backLabel?: string;
}) {
  return (
    <>
      <Link to={backTo} className="link">
        ‹ {backLabel}
      </Link>
      <div className="empty">This {what} no longer exists.</div>
    </>
  );
}
