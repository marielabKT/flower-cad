import { useRef, useState, type PointerEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { getImage, getItem, saveCutout, setItemSize } from '../../data/items';
import { parseSize } from '../../domain/items';
import { REFERENCES, boxFromCorners, measureBox, roundToTenth, type Point } from '../../domain/measure';
import { useBlobUrl } from '../../ui/ItemPhoto';
import { Missing } from '../../ui/Missing';
import { useLoaded } from '../../ui/useLoaded';
import { cropPhoto } from './cutoutImage';

type HandleName = 'refA' | 'refB' | 'boxA' | 'boxB';

const handleLabels: Record<HandleName, string> = {
  refA: 'One end of the reference',
  refB: 'Other end of the reference',
  boxA: 'Top left corner of the item',
  boxB: 'Bottom right corner of the item',
};

const percent = (fraction: number) => `${fraction * 100}%`;

export function MeasurePage() {
  const { itemId = '' } = useParams();
  const data = useLoaded(async () => {
    const item = await getItem(itemId);
    if (!item) return null;
    return { item, photo: item.photoId ? await getImage(item.photoId) : undefined };
  }, itemId);
  const navigate = useNavigate();
  const photoUrl = useBlobUrl(data?.photo);

  const [points, setPoints] = useState<Record<HandleName, Point>>({
    refA: { x: 0.12, y: 0.9 },
    refB: { x: 0.45, y: 0.9 },
    boxA: { x: 0.25, y: 0.12 },
    boxB: { x: 0.75, y: 0.75 },
  });
  const [referenceId, setReferenceId] = useState<string>(REFERENCES[0].id);
  const [customLength, setCustomLength] = useState('');
  const [photoSize, setPhotoSize] = useState<{ width: number; height: number } | null>(null);
  /** Whether to crop the photo to the green box and keep that as the item's picture. */
  const [cropToItem, setCropToItem] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const frameRef = useRef<HTMLDivElement>(null);
  const dragging = useRef<HandleName | null>(null);

  if (data === undefined) return null;
  if (data === null) return <Missing />;
  const { item, photo } = data;
  const itemPath = `/inventory/${item.id}`;
  const hasCutout = item.cutoutId !== undefined;
  // An item with no cut-out yet gets the crop by default; one with a cut-out keeps it unless asked.
  const cropping = cropToItem ?? !hasCutout;

  const referenceInches =
    referenceId === 'custom'
      ? parseSize(customLength)
      : REFERENCES.find((reference) => reference.id === referenceId)?.inches;
  const measured =
    photoSize && referenceInches
      ? measureBox({
          ...points,
          imageWidth: photoSize.width,
          imageHeight: photoSize.height,
          referenceInches,
        })
      : null;
  const size = measured && {
    widthIn: roundToTenth(measured.widthIn),
    heightIn: roundToTenth(measured.heightIn),
  };
  const usable = size !== null && size.widthIn > 0 && size.heightIn > 0;

  function moveTo(name: HandleName, event: PointerEvent) {
    const box = frameRef.current!.getBoundingClientRect();
    const clamp = (value: number) => Math.min(1, Math.max(0, value));
    setPoints((current) => ({
      ...current,
      [name]: {
        x: clamp((event.clientX - box.left) / box.width),
        y: clamp((event.clientY - box.top) / box.height),
      },
    }));
  }

  /** Arrow keys nudge a handle, for fine adjustment and for keyboard use. */
  function nudge(name: HandleName, dx: number, dy: number) {
    const clamp = (value: number) => Math.min(1, Math.max(0, value));
    setPoints((current) => ({
      ...current,
      [name]: { x: clamp(current[name].x + dx), y: clamp(current[name].y + dy) },
    }));
  }

  async function save() {
    if (!size || !usable || !photo) return;
    setSaving(true);
    setError('');
    try {
      // The picture is cut first, so a failure leaves the item as it was.
      const picture = cropping ? await cropPhoto(photo, boxFromCorners(points.boxA, points.boxB)) : null;
      await setItemSize(item.id, size);
      if (picture) await saveCutout(item.id, picture);
      navigate(itemPath);
    } catch {
      setError('The size could not be saved. Try again.');
      setSaving(false);
    }
  }

  const left = Math.min(points.boxA.x, points.boxB.x);
  const top = Math.min(points.boxA.y, points.boxB.y);

  return (
    <div className="form">
      <div className="page-head">
        <h1>Measure</h1>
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

      {photo && (
        <>
          <p className="hint">
            The photo needs something of known size beside the item, at the same distance from the
            camera, taken straight on.
          </p>

          <label className="field">
            <span>What is the reference?</span>
            <select value={referenceId} onChange={(event) => setReferenceId(event.target.value)}>
              {REFERENCES.map((reference) => (
                <option key={reference.id} value={reference.id}>
                  {reference.label} ({reference.inches} in)
                </option>
              ))}
              <option value="custom">Something else</option>
            </select>
          </label>
          {referenceId === 'custom' && (
            <label className="field">
              <span>Its length (in)</span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={customLength}
                onChange={(event) => setCustomLength(event.target.value)}
              />
            </label>
          )}

          <ol className="steps">
            <li>
              Drag the two <strong className="reference-word">orange</strong> dots to the ends of
              the reference.
            </li>
            <li>
              Drag the two <strong className="item-word">green</strong> dots to opposite corners of
              the item.
            </li>
          </ol>

          <div className="measure-frame" ref={frameRef}>
            <img
              src={photoUrl}
              alt="Item photo"
              draggable={false}
              onLoad={(event) =>
                setPhotoSize({
                  width: event.currentTarget.naturalWidth,
                  height: event.currentTarget.naturalHeight,
                })
              }
            />
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <rect
                className="item-box"
                x={left * 100}
                y={top * 100}
                width={Math.abs(points.boxB.x - points.boxA.x) * 100}
                height={Math.abs(points.boxB.y - points.boxA.y) * 100}
              />
              <line
                className="reference-line"
                x1={points.refA.x * 100}
                y1={points.refA.y * 100}
                x2={points.refB.x * 100}
                y2={points.refB.y * 100}
              />
            </svg>
            {(Object.keys(points) as HandleName[]).map((name) => (
              <button
                key={name}
                type="button"
                data-handle={name}
                aria-label={handleLabels[name]}
                className={name.startsWith('ref') ? 'handle reference' : 'handle item'}
                style={{ left: percent(points[name].x), top: percent(points[name].y) }}
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  dragging.current = name;
                }}
                onPointerMove={(event) => {
                  if (dragging.current === name) moveTo(name, event);
                }}
                onPointerUp={() => {
                  dragging.current = null;
                }}
                onPointerCancel={() => {
                  dragging.current = null;
                }}
                onKeyDown={(event) => {
                  const step = event.shiftKey ? 0.02 : 0.004;
                  const moves: Record<string, [number, number]> = {
                    ArrowLeft: [-step, 0],
                    ArrowRight: [step, 0],
                    ArrowUp: [0, -step],
                    ArrowDown: [0, step],
                  };
                  const move = moves[event.key];
                  if (move) {
                    event.preventDefault();
                    nudge(name, move[0], move[1]);
                  }
                }}
              />
            ))}
          </div>

          <dl className="stats" aria-live="polite">
            <div>
              <dt>Width</dt>
              <dd>{usable ? `${size.widthIn} in` : '—'}</dd>
            </div>
            <div>
              <dt>Height</dt>
              <dd>{usable ? `${size.heightIn} in` : '—'}</dd>
            </div>
          </dl>
          {referenceId === 'custom' && !referenceInches && (
            <p className="hint">Enter the length of your reference to see the size.</p>
          )}

          <label className="check">
            <input
              type="checkbox"
              checked={cropping}
              onChange={(event) => setCropToItem(event.target.checked)}
            />
            <span>Crop the photo to the green box and use that as the item’s picture in designs</span>
          </label>
          <p className="hint">
            {hasCutout
              ? 'This item already has a cut-out. Ticking this replaces it with the cropped photo.'
              : 'The cropped picture is just the item, so designs draw it at this size. The original photo is kept. A cut-out made later replaces it.'}
          </p>

          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button type="button" className="button primary" disabled={!usable || saving} onClick={save}>
            {saving ? 'Saving…' : cropping ? 'Save size and picture' : 'Save this size'}
          </button>
          <p className="hint">
            Expect it to be right to within about a tenth of the size. For an exact size, type it in
            from a tape measure on the item’s Edit screen.
          </p>
        </>
      )}
    </div>
  );
}
