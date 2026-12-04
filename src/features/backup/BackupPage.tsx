import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ChangeEvent } from 'react';
import {
  backupFileName,
  backupToBlob,
  countBackup,
  countCurrent,
  createBackup,
  parseBackup,
  restoreBackup,
  type BackupCounts,
  type BackupFile,
} from '../../data/backup';
import { BUILD_TIME, checkForUpdate } from '../../app/update';
import { getLastBackupAt, setLastBackupAt } from '../../data/preferences';
import { formatDate } from '../../ui/labels';
import { download } from '../../ui/share';

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function describe(counts: BackupCounts): string {
  return [
    plural(counts.items, 'item', 'items'),
    plural(counts.purchases, 'purchase', 'purchases'),
    plural(counts.designs, 'design', 'designs'),
    plural(counts.photos, 'photo', 'photos'),
  ].join(', ');
}

/** An ISO time shown as a local date, like "Dec 2, 2026". */
function localDate(isoTime: string): string {
  const time = new Date(isoTime);
  if (Number.isNaN(time.getTime())) return 'an unknown date';
  const month = String(time.getMonth() + 1).padStart(2, '0');
  const day = String(time.getDate()).padStart(2, '0');
  return formatDate(`${time.getFullYear()}-${month}-${day}`);
}

/** A build time shown in the phone's own time zone, like "Dec 4, 2026, 3:12 PM". */
function releasedAt(isoTime: string): string {
  const time = new Date(isoTime);
  if (Number.isNaN(time.getTime())) return 'at an unknown time';
  return time.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
}

export function BackupPage() {
  const current = useLiveQuery(countCurrent);
  const [lastBackupAt, setLastBackup] = useState(getLastBackupAt);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState<BackupFile | null>(null);
  const [checking, setChecking] = useState(false);
  const [updateNote, setUpdateNote] = useState('');

  async function onSave() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const backup = await createBackup();
      const fileName = backupFileName(backup.exportedAt);
      download(backupToBlob(backup), fileName);
      setLastBackupAt(backup.exportedAt);
      setLastBackup(backup.exportedAt);
      setMessage(`Saved ${fileName} to your downloads.`);
    } catch {
      setError('The backup could not be made. Nothing was changed; try again.');
    }
    setBusy(false);
  }

  async function onFilePicked(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    setMessage('');
    setPending(null);
    try {
      setPending(parseBackup(await file.text()));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'That file could not be read.');
    }
  }

  async function onRestore() {
    if (!pending) return;
    setBusy(true);
    setError('');
    try {
      await restoreBackup(pending);
      setMessage(`Restored the backup from ${localDate(pending.exportedAt)}.`);
      setPending(null);
    } catch (problem) {
      setError(
        (problem instanceof Error ? problem.message : 'The backup could not be restored.') +
          ' Your current data was not changed.',
      );
    }
    setBusy(false);
  }

  const empty = current !== undefined && current.items + current.designs + current.photos === 0;

  return (
    <div className="form">
      <div>
        <h1>Backup</h1>
        <p className="muted">
          Your data lives only on this device. A backup file is your copy if the phone is lost
          or the browser's data is cleared.
        </p>
      </div>

      <dl className="stats">
        <div>
          <dt>On this device</dt>
          <dd className="small-value">{current ? describe(current) : '…'}</dd>
        </div>
        <div>
          <dt>Last backup</dt>
          <dd className="small-value">{lastBackupAt ? localDate(lastBackupAt) : 'Never'}</dd>
        </div>
      </dl>

      {message && (
        <p className="success" role="status">
          {message}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <button type="button" className="button primary" onClick={onSave} disabled={busy || empty}>
        Save a backup file
      </button>
      {empty && <p className="hint">There is nothing to back up yet.</p>}
      {!empty && (
        <p className="hint">
          Keep the file somewhere off this phone, such as Google Drive or an email to yourself.
        </p>
      )}

      <h2>Restore</h2>
      {pending && current ? (
        <div className="confirm" role="alertdialog" aria-label="Restore backup">
          <p>
            This backup from {localDate(pending.exportedAt)} has {describe(countBackup(pending))}.
          </p>
          <p>
            Restoring replaces everything on this device now ({describe(current)}). This cannot
            be undone.
          </p>
          <div className="field-row">
            <button type="button" className="button" disabled={busy} onClick={() => setPending(null)}>
              Keep current data
            </button>
            <button type="button" className="button danger" disabled={busy} onClick={onRestore}>
              Yes, replace
            </button>
          </div>
        </div>
      ) : (
        <label className={busy ? 'button disabled' : 'button'}>
          Restore from a backup file
          <input
            type="file"
            accept=".json,application/json"
            onChange={onFilePicked}
            disabled={busy}
            hidden
          />
        </label>
      )}

      <h2>App version</h2>
      <p className="muted flush-top">Released {releasedAt(BUILD_TIME)}</p>
      {updateNote && (
        <p className="success" role="status">
          {updateNote}
        </p>
      )}
      <button
        type="button"
        className="button"
        disabled={checking}
        onClick={async () => {
          setChecking(true);
          setUpdateNote('');
          const found = await checkForUpdate();
          setUpdateNote(
            found
              ? 'A newer version was found. The app will switch to it in a moment.'
              : 'This is the newest version, or there is no internet to check.',
          );
          setChecking(false);
        }}
      >
        {checking ? 'Checking…' : 'Check for a new version'}
      </button>
    </div>
  );
}
