import { Link } from 'react-router-dom';

/** Shown when a page's item or purchase has been deleted, for example from an old link. */
export function Missing({ what = 'item' }: { what?: string }) {
  return (
    <>
      <Link to="/inventory" className="link">
        ‹ Inventory
      </Link>
      <div className="empty">This {what} no longer exists.</div>
    </>
  );
}
