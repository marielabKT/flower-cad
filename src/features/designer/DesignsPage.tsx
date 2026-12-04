import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { createArrangement, listArrangements } from '../../data/arrangements';
import { ItemPhoto } from '../../ui/ItemPhoto';
import { formatDate } from '../../ui/labels';

/** The local date of an ISO time, as "Dec 3, 2026". */
function localDay(isoTime: string): string {
  const time = new Date(isoTime);
  const month = String(time.getMonth() + 1).padStart(2, '0');
  const day = String(time.getDate()).padStart(2, '0');
  return formatDate(`${time.getFullYear()}-${month}-${day}`);
}

export function DesignsPage() {
  const navigate = useNavigate();
  const designs = useLiveQuery(listArrangements);
  const [error, setError] = useState('');

  async function startNew() {
    try {
      const design = await createArrangement();
      navigate(`/designs/${design.id}`);
    } catch {
      setError('A new design could not be started. Try again.');
    }
  }

  return (
    <>
      <div className="page-head">
        <h1>Designs</h1>
        <button type="button" className="button primary" onClick={startNew}>
          New design
        </button>
      </div>
      <p className="muted">Arrangements you have designed.</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {designs?.length === 0 && <div className="empty">No designs yet.</div>}
      {designs && designs.length > 0 && (
        <ul className="item-list spaced">
          {designs.map((design) => (
            <li key={design.id}>
              <Link to={`/designs/${design.id}`} className="item-row">
                <ItemPhoto imageId={design.thumbnailId} alt="" cutout />
                <div>
                  <div className="item-name">{design.name}</div>
                  <div className="muted small">
                    {design.pieces.length} {design.pieces.length === 1 ? 'piece' : 'pieces'} ·{' '}
                    {design.madeAt ? `Made ${localDay(design.madeAt)}` : localDay(design.updatedAt)}
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
