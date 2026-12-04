import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { createArrangement, deleteArrangement, listArrangements } from '../../data/arrangements';
import type { Arrangement } from '../../domain/types';
import { ItemPhoto } from '../../ui/ItemPhoto';
import { formatDate } from '../../ui/labels';

/** The local date of an ISO time, as "Dec 3, 2026". */
function localDay(isoTime: string): string {
  const time = new Date(isoTime);
  const month = String(time.getMonth() + 1).padStart(2, '0');
  const day = String(time.getDate()).padStart(2, '0');
  return formatDate(`${time.getFullYear()}-${month}-${day}`);
}

function deleteWarning(design: Arrangement): string {
  return (
    `Delete ${design.name.trim() || 'this design'}? ` +
    (design.madeAt
      ? 'The materials it used stay taken out of stock, because they were really used. To put them back, open it and mark it as not made first.'
      : 'Your inventory is not affected.') +
    ' This cannot be undone.'
  );
}

export function DesignsPage() {
  const navigate = useNavigate();
  const designs = useLiveQuery(listArrangements);
  const [error, setError] = useState('');
  /** Removing mode: rows show a delete button instead of opening the design. */
  const [removing, setRemoving] = useState(false);
  /** The design whose delete question is open, if any. */
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function startNew() {
    try {
      const design = await createArrangement();
      navigate(`/designs/${design.id}`);
    } catch {
      setError('A new design could not be started. Try again.');
    }
  }

  async function remove(design: Arrangement) {
    setBusy(true);
    setError('');
    try {
      await deleteArrangement(design.id);
      setConfirming(null);
    } catch {
      setError('The design could not be deleted. Try again.');
    }
    setBusy(false);
  }

  function stopRemoving() {
    setRemoving(false);
    setConfirming(null);
  }

  return (
    <>
      <div className="page-head">
        <h1>Designs</h1>
        {removing ? (
          <button type="button" className="button" onClick={stopRemoving}>
            Done
          </button>
        ) : (
          <button type="button" className="button primary" onClick={startNew}>
            New design
          </button>
        )}
      </div>
      <p className="muted">
        {removing ? 'Tap Delete next to a design to remove it.' : 'Arrangements you have designed.'}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {designs?.length === 0 && <div className="empty">No designs yet.</div>}
      {designs && designs.length > 0 && (
        <ul className="item-list spaced">
          {designs.map((design) => {
            const summary = (
              <>
                <ItemPhoto imageId={design.thumbnailId} alt="" cutout />
                <div className="grow">
                  <div className="item-name">{design.name}</div>
                  <div className="muted small">
                    {design.pieces.length} {design.pieces.length === 1 ? 'piece' : 'pieces'} ·{' '}
                    {design.madeAt ? `Made ${localDay(design.madeAt)}` : localDay(design.updatedAt)}
                  </div>
                </div>
              </>
            );
            if (!removing) {
              return (
                <li key={design.id}>
                  <Link to={`/designs/${design.id}`} className="item-row">
                    {summary}
                  </Link>
                </li>
              );
            }
            const asking = confirming === design.id;
            return (
              <li key={design.id}>
                <div className="item-row">
                  {summary}
                  {!asking && (
                    <button
                      type="button"
                      className="button danger-outline compact"
                      aria-label={`Delete ${design.name}`}
                      onClick={() => setConfirming(design.id)}
                    >
                      Delete
                    </button>
                  )}
                </div>
                {asking && (
                  <div className="confirm inset" role="alertdialog" aria-label={`Delete ${design.name}`}>
                    <p>{deleteWarning(design)}</p>
                    <div className="field-row">
                      <button type="button" className="button" disabled={busy} onClick={() => setConfirming(null)}>
                        Keep it
                      </button>
                      <button type="button" className="button danger" disabled={busy} onClick={() => remove(design)}>
                        Yes, delete
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {designs && designs.length > 0 && !removing && (
        <button type="button" className="button danger-outline spaced-top" onClick={() => setRemoving(true)}>
          Remove designs
        </button>
      )}
    </>
  );
}
