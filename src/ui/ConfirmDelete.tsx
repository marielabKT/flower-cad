import { useState, type ReactNode } from 'react';

/**
 * A button that asks before acting. Nothing happens until the confirming button is pressed.
 * `danger` styles it for something that cannot be undone.
 */
export function ConfirmAction(props: {
  label: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  disabled?: boolean;
  onConfirm: () => Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!asking) {
    return (
      <button
        type="button"
        className={props.danger ? 'button danger-outline' : 'button primary'}
        disabled={props.disabled}
        onClick={() => setAsking(true)}
      >
        {props.label}
      </button>
    );
  }

  async function confirm() {
    setBusy(true);
    try {
      await props.onConfirm();
      // The screen may stay open after a confirmed action; close the question either way.
      setAsking(false);
      setError('');
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'That did not work. Try again.');
    }
    setBusy(false);
  }

  return (
    <div className={props.danger ? 'confirm' : 'confirm calm'} role="alertdialog" aria-label={props.label}>
      {props.children}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="field-row">
        <button type="button" className="button" disabled={busy} onClick={() => setAsking(false)}>
          {props.cancelLabel}
        </button>
        <button
          type="button"
          className={props.danger ? 'button danger' : 'button primary'}
          disabled={busy}
          onClick={confirm}
        >
          {props.confirmLabel}
        </button>
      </div>
    </div>
  );
}

/** A delete button that asks first. Nothing is deleted until "Yes, delete" is pressed. */
export function ConfirmDelete(props: {
  label: string;
  warning: string;
  onConfirm: () => Promise<void>;
}) {
  return (
    <ConfirmAction
      label={props.label}
      confirmLabel="Yes, delete"
      cancelLabel="Keep it"
      danger
      onConfirm={props.onConfirm}
    >
      <p>{props.warning}</p>
    </ConfirmAction>
  );
}
