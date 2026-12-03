import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { getImage, getItem, removeCutout, saveCutout } from '../../data/items';
import { ConfirmDelete } from '../../ui/ConfirmDelete';
import { useBlobUrl } from '../../ui/ItemPhoto';
import { Missing } from '../../ui/Missing';
import { useLoaded } from '../../ui/useLoaded';
import { finishCutout } from './cutoutImage';
import { removeBackground, type RemovalProgress } from './removeBackground';

type Step =
  | { name: 'start' }
  | { name: 'working'; progress: RemovalProgress }
  | { name: 'adjust'; removed: Blob; preview: Blob };

export function CutoutPage() {
  const { itemId = '' } = useParams();
  const data = useLoaded(async () => {
    const item = await getItem(itemId);
    if (!item) return null;
    return {
      item,
      photo: item.photoId ? await getImage(item.photoId) : undefined,
      cutout: item.cutoutId ? await getImage(item.cutoutId) : undefined,
    };
  }, itemId);
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>({ name: 'start' });
  const [quarterTurns, setQuarterTurns] = useState(0);
  const [tilt, setTilt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const photoUrl = useBlobUrl(data?.photo);
  const savedCutoutUrl = useBlobUrl(data?.cutout);
  const previewUrl = useBlobUrl(step.name === 'adjust' ? step.preview : undefined);

  if (data === undefined) return null;
  if (data === null) return <Missing />;
  const { item, photo, cutout } = data;
  const itemPath = `/inventory/${item.id}`;
  const degrees = quarterTurns * 90 + tilt;

  async function start() {
    if (!photo) return;
    setError('');
    setQuarterTurns(0);
    setTilt(0);
    setStep({ name: 'working', progress: { stage: 'work' } });
    try {
      const removed = await removeBackground(photo, (progress) =>
        setStep((current) => (current.name === 'working' ? { name: 'working', progress } : current)),
      );
      setStep({ name: 'adjust', removed, preview: await finishCutout(removed, 0) });
    } catch (problem) {
      setStep({ name: 'start' });
      setError(
        problem instanceof Error && problem.message.startsWith('Nothing was left')
          ? 'Nothing was left after removing the background. Try a photo with the item against a plain wall or table.'
          : 'The background could not be removed. The first time needs internet to download the cut-out tool; check your connection and try again.',
      );
    }
  }

  async function save() {
    if (step.name !== 'adjust') return;
    setSaving(true);
    setError('');
    try {
      const finished = degrees === 0 ? step.preview : await finishCutout(step.removed, degrees);
      await saveCutout(item.id, finished);
      navigate(itemPath);
    } catch {
      setError('The cut-out could not be saved. Try again.');
      setSaving(false);
    }
  }

  return (
    <div className="form">
      <div className="page-head">
        <h1>Cut-out</h1>
        <Link to={itemPath} className="link">
          Cancel
        </Link>
      </div>
      <p className="muted flush">{item.name}</p>

      {!photo && (
        <>
          <div className="empty">This item has no photo yet.</div>
          <Link to={`${itemPath}/edit`} className="button primary">
            Add a photo
          </Link>
        </>
      )}

      {photo && step.name === 'start' && (
        <>
          <div className={cutout ? 'cutout-stage checker' : 'cutout-stage'}>
            <img src={savedCutoutUrl ?? photoUrl} alt={cutout ? 'Current cut-out' : 'Item photo'} />
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button type="button" className="button primary" onClick={start}>
            {cutout ? 'Make a new cut-out' : 'Remove background'}
          </button>
          <p className="hint">
            Works on this phone; your photo is not uploaded. The first time downloads the cut-out
            tool (about 80 MB), so use Wi-Fi. Photos against a plain background work best.
          </p>
          {cutout && (
            <ConfirmDelete
              label="Delete cut-out"
              warning="Delete this cut-out? The original photo is kept. This cannot be undone."
              onConfirm={async () => {
                await removeCutout(item.id);
                navigate(itemPath, { replace: true });
              }}
            />
          )}
        </>
      )}

      {photo && step.name === 'working' && (
        <>
          <div className="cutout-stage dimmed">
            <img src={photoUrl} alt="Item photo" />
          </div>
          <div role="status" aria-live="polite">
            <p className="center">
              {step.progress.stage === 'download'
                ? `Downloading the cut-out tool (first time only)… ${step.progress.percent ?? 0}%`
                : 'Removing the background… this can take up to a minute.'}
            </p>
            <div className="bar wide-bar" aria-hidden="true">
              <div
                className={step.progress.stage === 'work' ? 'busy' : undefined}
                style={{
                  width: step.progress.stage === 'download' ? `${step.progress.percent ?? 0}%` : '100%',
                }}
              />
            </div>
          </div>
        </>
      )}

      {photo && step.name === 'adjust' && (
        <>
          <div className="cutout-stage checker">
            <img
              src={previewUrl}
              alt="Cut-out preview"
              style={{ transform: `rotate(${degrees}deg)` }}
            />
          </div>

          <label className="field">
            <span>Straighten: {tilt > 0 ? `+${tilt}` : tilt}°</span>
            <input
              type="range"
              min="-45"
              max="45"
              step="1"
              value={tilt}
              onChange={(e) => setTilt(Number(e.target.value))}
            />
          </label>
          <div className="field-row">
            <button type="button" className="button" onClick={() => setQuarterTurns((q) => (q + 3) % 4)}>
              ⟲ Turn left
            </button>
            <button type="button" className="button" onClick={() => setQuarterTurns((q) => (q + 1) % 4)}>
              Turn right ⟳
            </button>
          </div>

          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button type="button" className="button primary" onClick={save} disabled={saving}>
            {saving ? 'Saving…' : 'Save cut-out'}
          </button>
          <button type="button" className="button" onClick={() => setStep({ name: 'start' })} disabled={saving}>
            Start over
          </button>
        </>
      )}
    </div>
  );
}
