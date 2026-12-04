import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { getImage, getItem, setItemSize } from '../../data/items';
import { parseSize } from '../../domain/items';
import {
  REFERENCES,
  WHOLE_PHOTO,
  clampToCrop,
  cropAround,
  cropFromCorners,
  fromCropped,
  measureBox,
  roundToTenth,
  toCropped,
  type Crop,
  type Point,
} from '../../domain/measure';
import { useBlobUrl } from '../../ui/ItemPhoto';
import { Missing } from '../../ui/Missing';
import { useLoaded } from '../../ui/useLoaded';

type HandleName = 'refA' | 'refB' | 'boxA' | 'boxB';
type CropHandleName = 'cropA' | 'cropB';

const handleLabels: Record<HandleName | CropHandleName, string> = {
  refA: 'One end of the reference',
  refB: 'Other end of the reference',
  boxA: 'Top left corner of the item',
  boxB: 'Bottom right corner of the item',
  cropA: 'One corner of the part to show',
  cropB: 'Opposite corner of the part to show',
};

const percent = (fraction: number) => `${fraction * 100}%`;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const isWhole = (crop: Crop) => crop.width === 1 && crop.height === 1;

export function MeasurePage() {
  const { itemId = '' } = useParams();
  const data = useLoaded(async () => {
    const item = await getItem(itemId);
    if (!item) return null;
    return { item, photo: item.photoId ? await getImage(item.photoId) : undefined };
  }, itemId);
  const navigate = useNavigate();
  const photoUrl = useBlobUrl(data?.photo);

  /** Handle spots are always fractions of the whole photo, however much of it is shown. */
  const [points, setPoints] = useState<Record<HandleName, Point>>({
    refA: { x: 0.12, y: 0.9 },
    refB: { x: 0.45, y: 0.9 },
    boxA: { x: 0.25, y: 0.12 },
    boxB: { x: 0.75, y: 0.75 },
  });
  /** The part of the photo being shown. It only changes the view, never the measurement. */
  const [crop, setCrop] = useState<Crop>(WHOLE_PHOTO);
  /** While choosing a crop: the two corners being dragged over the whole photo. */
  const [cropCorners, setCropCorners] = useState<Record<CropHandleName, Point> | null>(null);
  const [referenceId, setReferenceId] = useState<string>(REFERENCES[0].id);
  const [customLength, setCustomLength] = useState('');
  const [photoSize, setPhotoSize] = useState<{ width: number; height: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const frameRef = useRef<HTMLDivElement>(null);
  const dragging = useRef<HandleName | CropHandleName | null>(null);

  if (data === undefined) return null;
  if (data === null) return <Missing />;
  const { item, photo } = data;
  const itemPath = `/inventory/${item.id}`;
  const choosingCrop = cropCorners !== null;
  /** The part of the photo the frame shows: all of it while a crop is being chosen. */
  const shown = choosingCrop ? WHOLE_PHOTO : crop;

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

  /** Where a pointer is over the frame, as a fraction of the whole photo. */
  function pointAt(event: PointerEvent): Point {
    const box = frameRef.current!.getBoundingClientRect();
    const inFrame = {
      x: clamp01((event.clientX - box.left) / box.width),
      y: clamp01((event.clientY - box.top) / box.height),
    };
    return fromCropped(inFrame, shown);
  }

  function moveHandle(name: HandleName, point: Point) {
    setPoints((current) => ({ ...current, [name]: clampToCrop(point, shown) }));
  }

  function moveCropHandle(name: CropHandleName, point: Point) {
    setCropCorners((current) => current && { ...current, [name]: point });
  }

  /** Arrow keys nudge a handle by a fraction of what is shown, for fine adjustment and keyboard use. */
  function nudgeKey(event: KeyboardEvent, from: Point, move: (to: Point) => void) {
    const step = event.shiftKey ? 0.02 : 0.004;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const delta = moves[event.key];
    if (!delta) return;
    event.preventDefault();
    move({ x: from.x + delta[0] * shown.width, y: from.y + delta[1] * shown.height });
  }

  /** Starts choosing a crop: around the handles the first time, or from the current crop. */
  function startCrop() {
    const start = isWhole(crop) ? cropAround(Object.values(points)) : crop;
    setCropCorners({
      cropA: { x: start.x, y: start.y },
      cropB: { x: start.x + start.width, y: start.y + start.height },
    });
  }

  function applyCrop() {
    if (!cropCorners) return;
    const next = cropFromCorners(cropCorners.cropA, cropCorners.cropB);
    setCrop(next);
    // A handle left outside the crop is pulled to its edge, so it can still be reached.
    setPoints((current) => ({
      refA: clampToCrop(current.refA, next),
      refB: clampToCrop(current.refB, next),
      boxA: clampToCrop(current.boxA, next),
      boxB: clampToCrop(current.boxB, next),
    }));
    setCropCorners(null);
  }

  async function save() {
    if (!size || !usable) return;
    setSaving(true);
    setError('');
    try {
      await setItemSize(item.id, size);
      navigate(itemPath);
    } catch {
      setError('The size could not be saved. Try again.');
      setSaving(false);
    }
  }

  /** A handle's spot within the shown part of the photo. */
  const inFrame = (point: Point) => toCropped(point, shown);
  const boxA = inFrame(points.boxA);
  const boxB = inFrame(points.boxB);
  const refA = inFrame(points.refA);
  const refB = inFrame(points.refB);
  const cropRect = cropCorners && cropFromCorners(cropCorners.cropA, cropCorners.cropB);

  /** Zoomed in, the frame takes the crop's shape and the photo is enlarged and shifted inside it. */
  const frameStyle: CSSProperties | undefined =
    photoSize && !isWhole(shown)
      ? { aspectRatio: `${shown.width * photoSize.width} / ${shown.height * photoSize.height}` }
      : undefined;
  const photoStyle: CSSProperties | undefined = isWhole(shown)
    ? undefined
    : {
        position: 'absolute',
        width: percent(1 / shown.width),
        height: percent(1 / shown.height),
        left: percent(-shown.x / shown.width),
        top: percent(-shown.y / shown.height),
      };

  /** Drag and keyboard behaviour shared by every handle. `point` is within the shown part. */
  function handleProps(name: HandleName | CropHandleName, point: Point, move: (to: Point) => void) {
    return {
      type: 'button' as const,
      'data-handle': name,
      'aria-label': handleLabels[name],
      style: { left: percent(point.x), top: percent(point.y) },
      onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        dragging.current = name;
      },
      onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
        if (dragging.current === name) move(pointAt(event));
      },
      onPointerUp: () => {
        dragging.current = null;
      },
      onPointerCancel: () => {
        dragging.current = null;
      },
      onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) =>
        nudgeKey(event, fromCropped(point, shown), move),
    };
  }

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

          {choosingCrop ? (
            <p className="hint">
              Drag the two <strong className="crop-word">blue</strong> dots to the corners of the
              part to show. Keep the item and the reference inside it.
            </p>
          ) : (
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
          )}

          <div
            className={isWhole(shown) ? 'measure-frame' : 'measure-frame cropped'}
            ref={frameRef}
            style={frameStyle}
          >
            <img
              src={photoUrl}
              alt="Item photo"
              draggable={false}
              style={photoStyle}
              onLoad={(event) =>
                setPhotoSize({
                  width: event.currentTarget.naturalWidth,
                  height: event.currentTarget.naturalHeight,
                })
              }
            />
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              {cropRect ? (
                <>
                  <path
                    className="crop-shade"
                    fillRule="evenodd"
                    d={`M0 0H100V100H0Z M${cropRect.x * 100} ${cropRect.y * 100}h${cropRect.width * 100}v${cropRect.height * 100}h${-cropRect.width * 100}Z`}
                  />
                  <rect
                    className="crop-box"
                    x={cropRect.x * 100}
                    y={cropRect.y * 100}
                    width={cropRect.width * 100}
                    height={cropRect.height * 100}
                  />
                </>
              ) : (
                <>
                  <rect
                    className="item-box"
                    x={Math.min(boxA.x, boxB.x) * 100}
                    y={Math.min(boxA.y, boxB.y) * 100}
                    width={Math.abs(boxB.x - boxA.x) * 100}
                    height={Math.abs(boxB.y - boxA.y) * 100}
                  />
                  <line
                    className="reference-line"
                    x1={refA.x * 100}
                    y1={refA.y * 100}
                    x2={refB.x * 100}
                    y2={refB.y * 100}
                  />
                </>
              )}
            </svg>
            {cropCorners
              ? (Object.keys(cropCorners) as CropHandleName[]).map((name) => (
                  <button
                    key={name}
                    className="handle crop"
                    {...handleProps(name, cropCorners[name], (to) => moveCropHandle(name, to))}
                  />
                ))
              : (Object.keys(points) as HandleName[]).map((name) => (
                  <button
                    key={name}
                    className={name.startsWith('ref') ? 'handle reference' : 'handle item'}
                    {...handleProps(name, inFrame(points[name]), (to) => moveHandle(name, to))}
                  />
                ))}
          </div>

          {choosingCrop ? (
            <div className="field-row">
              <button type="button" className="button primary grow" onClick={applyCrop}>
                Show this part
              </button>
              <button type="button" className="button grow" onClick={() => setCropCorners(null)}>
                Cancel
              </button>
            </div>
          ) : (
            <div className="field-row">
              <button type="button" className="button grow" onClick={startCrop} disabled={!photoSize}>
                {isWhole(crop) ? 'Crop to zoom in' : 'Change crop'}
              </button>
              {!isWhole(crop) && (
                <button type="button" className="button grow" onClick={() => setCrop(WHOLE_PHOTO)}>
                  Show whole photo
                </button>
              )}
            </div>
          )}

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

          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button
            type="button"
            className="button primary"
            disabled={!usable || saving || choosingCrop}
            onClick={save}
          >
            {saving ? 'Saving…' : 'Save this size'}
          </button>
          <p className="hint">
            Cropping only zooms the view so the dots are easier to place; the photo itself is not
            changed. Expect the size to be right to within about a tenth of it. For an exact size,
            type it in from a tape measure on the item’s Edit screen.
          </p>
        </>
      )}
    </div>
  );
}
