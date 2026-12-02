import { useState } from 'react';

/** A delete button that asks first. Nothing is deleted until "Yes, delete" is pressed. */
export function ConfirmDelete(props: {
  label: string;
  warning: string;
  onConfirm: () => Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!asking) {
    return (
      <button type="button" className="button danger-outline" onClick={() => setAsking(true)}>
        {props.label}
      </button>
    );
  }

  async function confirm() {
    setBusy(true);
    try {
      await props.onConfirm();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'It could not be deleted. Try again.');
      setBusy(false);
    }
  }

  return (
    <div className="confirm" role="alertdialog" aria-label={props.label}>
      <p>{props.warning}</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="field-row">
        <button type="button" className="button" disabled={busy} onClick={() => setAsking(false)}>
          Keep it
        </button>
        <button type="button" className="button danger" disabled={busy} onClick={confirm}>
          Yes, delete
        </button>
      </div>
    </div>
  );
}
