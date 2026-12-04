import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { getItem, setItemSize } from '../../data/items';
import { roundToTenth } from '../../domain/measure';
import { distanceInches, type Vec3 } from '../../domain/space';
import { Missing } from '../../ui/Missing';
import { useLoaded } from '../../ui/useLoaded';
import { isArSupported, startArRuler, type ArFrame } from './arRuler';

const place = (element: HTMLElement | SVGElement | null, at: { x: number; y: number } | null) => {
  if (!element) return;
  element.style.display = at ? '' : 'none';
  if (at) {
    element.style.left = `${at.x * 100}%`;
    element.style.top = `${at.y * 100}%`;
  }
};

export function ArMeasurePage() {
  const { itemId = '' } = useParams();
  const data = useLoaded(async () => {
    const item = await getItem(itemId);
    return item ? { item, supported: await isArSupported() } : null;
  }, itemId);
  const navigate = useNavigate();

  const [active, setActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  // What has been measured so far, in inches.
  const [widthIn, setWidthIn] = useState<number | null>(null);
  const [heightIn, setHeightIn] = useState<number | null>(null);
  // The two marked ends of the current measurement.
  const [marks, setMarks] = useState<Vec3[]>([]);
  const [surface, setSurface] = useState(false);

  const overlayRef = useRef<HTMLDivElement>(null);
  const dotA = useRef<HTMLDivElement>(null);
  const dotB = useRef<HTMLDivElement>(null);
  const lineRef = useRef<SVGLineElement>(null);
  const readingRef = useRef<HTMLOutputElement>(null);
  const marksRef = useRef<Vec3[]>([]);
  const hitRef = useRef<Vec3 | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const surfaceRef = useRef(false);

  // Leaving the screen stops the camera.
  useEffect(() => () => stopRef.current?.(), []);

  function setMarked(next: Vec3[]) {
    marksRef.current = next;
    setMarks(next);
    if (next.length === 0) {
      // Clear the old measurement at once, without waiting for the next camera frame.
      place(dotA.current, null);
      place(dotB.current, null);
      if (lineRef.current) lineRef.current.style.display = 'none';
      if (readingRef.current) readingRef.current.textContent = '';
    }
  }

  /**
   * Runs many times a second while the camera is on. It moves the dots, line, and reading
   * directly instead of through React state, which would redraw the whole screen each time.
   */
  function onFrame(frame: ArFrame) {
    hitRef.current = frame.hit;
    if ((frame.hit !== null) !== surfaceRef.current) {
      surfaceRef.current = frame.hit !== null;
      setSurface(surfaceRef.current);
    }
    const [a, b] = marksRef.current;
    const end = b ?? (a ? frame.hit : null);
    const screenA = a ? frame.toScreen(a) : null;
    const screenEnd = end ? frame.toScreen(end) : null;
    place(dotA.current, screenA);
    place(dotB.current, b ? screenEnd : null);
    const line = lineRef.current;
    if (line) {
      const draw = screenA && screenEnd;
      line.style.display = draw ? '' : 'none';
      if (draw) {
        line.setAttribute('x1', String(screenA.x * 100));
        line.setAttribute('y1', String(screenA.y * 100));
        line.setAttribute('x2', String(screenEnd.x * 100));
        line.setAttribute('y2', String(screenEnd.y * 100));
      }
    }
    if (readingRef.current) {
      readingRef.current.textContent = a && end ? `${roundToTenth(distanceInches(a, end))} in` : '';
    }
  }

  async function start() {
    setError('');
    setStarting(true);
    setMarked([]);
    try {
      stopRef.current = await startArRuler(overlayRef.current!, onFrame, () => {
        stopRef.current = null;
        setActive(false);
        setSurface(false);
        surfaceRef.current = false;
      });
      setActive(true);
    } catch {
      setError(
        'The camera could not be started for measuring. Allow camera access if Chrome asks, and install “Google Play Services for AR” if it offers to. If it still fails, use Measure from photo.',
      );
    }
    setStarting(false);
  }

  function mark() {
    const hit = hitRef.current;
    if (!hit || marksRef.current.length >= 2) return;
    setMarked([...marksRef.current, hit]);
  }

  const measured = marks.length === 2 ? roundToTenth(distanceInches(marks[0], marks[1])) : null;

  function use(which: 'width' | 'height') {
    if (measured === null || measured <= 0) return;
    (which === 'width' ? setWidthIn : setHeightIn)(measured);
    setMarked([]);
  }

  if (data === undefined) return null;
  if (data === null) return <Missing />;
  const { item, supported } = data;
  const itemPath = `/inventory/${item.id}`;

  async function save() {
    setSaving(true);
    setError('');
    try {
      await setItemSize(item.id, {
        ...(widthIn !== null ? { widthIn } : {}),
        ...(heightIn !== null ? { heightIn } : {}),
      });
      navigate(itemPath);
    } catch {
      setError('The size could not be saved. Try again.');
      setSaving(false);
    }
  }

  const sizes = (
    <dl className="stats">
      <div>
        <dt>Width</dt>
        <dd>{widthIn === null ? '—' : `${widthIn} in`}</dd>
      </div>
      <div>
        <dt>Height</dt>
        <dd>{heightIn === null ? '—' : `${heightIn} in`}</dd>
      </div>
    </dl>
  );

  return (
    <div className="form">
      <div className="page-head">
        <h1>Measure with camera</h1>
        <Link to={itemPath} className="link">
          Cancel
        </Link>
      </div>
      <p className="muted flush">{item.name}</p>

      {!supported ? (
        <>
          <div className="empty">
            This phone or browser cannot measure with the camera. It needs Chrome on an Android
            phone that supports Google’s AR.
          </div>
          {item.photoId && (
            <Link to={`${itemPath}/measure`} className="button primary">
              Measure from photo instead
            </Link>
          )}
        </>
      ) : (
        <>
          <ol className="steps">
            <li>Put the item on a table or floor that has some pattern or texture. Plain, shiny, or glass surfaces do not work well.</li>
            <li>Tap Start, then move the phone slowly side to side until the circle turns green.</li>
            <li>Aim the circle at one edge of the item and tap Mark. Aim at the opposite edge and tap Mark again.</li>
            <li>Tap Width or Height to keep the reading. To measure height, lay the item down so both ends rest on the surface.</li>
          </ol>
          {sizes}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button type="button" className="button primary" onClick={start} disabled={starting || active}>
            {starting ? 'Starting…' : widthIn !== null || heightIn !== null ? 'Measure again' : 'Start'}
          </button>
          <button
            type="button"
            className="button"
            disabled={saving || (widthIn === null && heightIn === null)}
            onClick={save}
          >
            {saving ? 'Saving…' : 'Save this size'}
          </button>
          <p className="hint">
            Expect it to be right to within about half an inch. For an exact size, type it in from
            a tape measure on the item’s Edit screen.
          </p>
        </>
      )}

      {/* Shown over the camera picture while measuring. The browser makes it fill the screen. */}
      <div className={active ? 'ar-overlay active' : 'ar-overlay'} ref={overlayRef}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <line ref={lineRef} className="ar-line" style={{ display: 'none' }} />
        </svg>
        <div ref={dotA} className="ar-dot" style={{ display: 'none' }} />
        <div ref={dotB} className="ar-dot" style={{ display: 'none' }} />
        <div className={surface ? 'ar-aim found' : 'ar-aim'} aria-hidden="true" />

        <div className="ar-top">
          <p role="status">
            {!surface
              ? 'Move the phone slowly side to side until the circle turns green.'
              : marks.length === 0
                ? 'Aim at one edge of the item and tap Mark.'
                : marks.length === 1
                  ? 'Aim at the opposite edge and tap Mark.'
                  : 'Keep this reading as the width or the height.'}
          </p>
          <button type="button" className="button" onClick={() => stopRef.current?.()}>
            Done
          </button>
        </div>

        <div className="ar-bottom">
          <output ref={readingRef} className="ar-reading" aria-live="polite" />
          <p className="ar-kept">
            Width {widthIn === null ? '—' : `${widthIn} in`} · Height {heightIn === null ? '—' : `${heightIn} in`}
          </p>
          {marks.length < 2 ? (
            <button type="button" className="button primary" onClick={mark} disabled={!surface}>
              Mark
            </button>
          ) : (
            <div className="field-row">
              <button type="button" className="button primary grow" onClick={() => use('width')}>
                Width
              </button>
              <button type="button" className="button primary grow" onClick={() => use('height')}>
                Height
              </button>
              <button type="button" className="button grow" onClick={() => setMarked([])}>
                Again
              </button>
            </div>
          )}
          {marks.length === 1 && (
            <button type="button" className="button" onClick={() => setMarked([])}>
              Start over
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
