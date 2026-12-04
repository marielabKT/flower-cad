import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  copyArrangement,
  deleteArrangement,
  getArrangement,
  markMade,
  saveArrangement,
  saveThumbnail,
  unmarkMade,
} from '../../data/arrangements';
import { newId } from '../../data/ids';
import { listItems } from '../../data/items';
import { listPurchases, listUsages } from '../../data/purchases';
import { averageUnitCostCents, designCost } from '../../domain/costing';
import {
  CANVAS,
  DESIGN_VIEWS,
  GRID_INCHES,
  SCALE_MAX,
  SCALE_MIN,
  addExtra,
  changePiece,
  copyBase,
  duplicatePiece,
  isMeasured,
  maskHit,
  pictureSize,
  pieceSide,
  piecesInView,
  placeNew,
  pointInPiece,
  record,
  redo,
  removeExtra,
  removePiece,
  setExtraQuantity,
  shiftLayer,
  startHistory,
  undo,
  viewOf,
  type History,
} from '../../domain/design';
import { todayLocal } from '../../domain/purchases';
import { unitsInStock } from '../../domain/stock';
import { fileSlug, summarizeDesign, summarizeMade } from '../../domain/summary';
import type { Arrangement, DesignView, Extra, Item, Piece, Purchase, Usage } from '../../domain/types';
import { ConfirmDelete } from '../../ui/ConfirmDelete';
import { formatDate, viewLabels } from '../../ui/labels';
import { Missing } from '../../ui/Missing';
import { canShareFiles, download, shareFile } from '../../ui/share';
import { useLoaded } from '../../ui/useLoaded';
import { CostPanel } from './CostPanel';
import { renderExport, toPng, viewWidth } from './exportPicture';
import { ItemPicker, type Pick } from './ItemPicker';
import { MadePanel, MakePanel } from './MakePanel';
import { canvasToBlob, renderDesign } from './renderDesign';
import { useDesignImages } from './useDesignImages';

export function DesignerPage() {
  const { designId = '' } = useParams();
  const loaded = useLoaded(async () => {
    const arrangement = await getArrangement(designId);
    if (!arrangement) return null;
    const [items, purchases, usages] = await Promise.all([listItems(), listPurchases(), listUsages()]);
    // What one stem, block, or receptacle costs, averaged over that item's purchases.
    const unitCosts = new Map(
      items.map((item) => [
        item.id,
        averageUnitCostCents(purchases.filter((purchase) => purchase.itemId === item.id)),
      ]),
    );
    return { arrangement, items, unitCosts, purchases, usages };
  }, designId);
  if (loaded === undefined) return null;
  if (loaded === null) return <Missing what="design" backTo="/designs" backLabel="Designs" />;
  return <Designer key={designId} {...loaded} />;
}

/** The part of a design that undo and redo step through. */
interface Doc {
  pieces: Piece[];
  extras: Extra[];
}

type Gesture =
  | { type: 'empty' }
  | { type: 'drag'; id: string; startX: number; startY: number; pieceX: number; pieceY: number; moved: boolean }
  | { type: 'pinch'; id: string; startDistance: number; startAngle: number; scale: number; rotation: number };

/** A finger has to travel this far, in canvas units, before a touch counts as a drag and not a tap. */
/** Degrees per tap of the turn buttons: fine enough to tilt a stem, few enough taps to a quarter turn. */
const TURN_STEP = 15;
const DRAG_THRESHOLD = 10;
/** How far from a solid part of a picture a tap still counts as touching it, in canvas units. */
const TOUCH_REACH = 20;
const THUMBNAIL_WIDTH = 320;
const FOAM_PARTS = [
  { fraction: 1, label: 'Whole' },
  { fraction: 0.5, label: 'Half' },
  { fraction: 0.25, label: 'Quarter' },
];

function Designer({
  arrangement,
  items,
  unitCosts,
  purchases,
  usages: loadedUsages,
}: {
  arrangement: Arrangement;
  items: Item[];
  unitCosts: Map<string, number | null>;
  purchases: Purchase[];
  usages: Usage[];
}) {
  const navigate = useNavigate();
  const itemsById = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);

  // The committed design with undo/redo, plus a draft while a finger or slider is still moving.
  // Both are mirrored in refs because pointer handlers need the latest value between renders.
  const [history, setHistoryState] = useState<History<Doc>>(() =>
    startHistory({
      pieces: arrangement.pieces.filter((piece) => itemsById.has(piece.itemId)),
      extras: (arrangement.extras ?? []).filter((extra) => itemsById.has(extra.itemId)),
    }),
  );
  const historyRef = useRef(history);
  const [draft, setDraftState] = useState<Piece[] | null>(null);
  const draftRef = useRef<Piece[] | null>(null);
  const [selectedId, setSelectedState] = useState<string | null>(null);
  /** Whether the selected piece's delete question is open. */
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const selectedRef = useRef<string | null>(null);
  const [view, setViewState] = useState<DesignView>('front');
  const viewRef = useRef<DesignView>('front');

  // Once an arrangement has been made it is locked: what it used is on record.
  const [madeAt, setMadeAt] = useState(arrangement.madeAt);
  const [usages, setUsages] = useState(loadedUsages);
  const locked = madeAt !== undefined;
  const stock = useMemo(
    () =>
      new Map(
        items.map((item) => [
          item.id,
          unitsInStock(
            purchases.filter((purchase) => purchase.itemId === item.id),
            usages.filter((usage) => usage.itemId === item.id),
          ),
        ]),
      ),
    [items, purchases, usages],
  );

  const [name, setName] = useState(arrangement.name);
  const [includeReusable, setIncludeReusable] = useState(arrangement.includeReusable);
  const [picker, setPicker] = useState<'piece' | 'extra' | null>(
    arrangement.pieces.length === 0 ? 'piece' : null,
  );
  const [saveFailed, setSaveFailed] = useState(false);
  const [error, setError] = useState('');
  const [pictureCost, setPictureCost] = useState(true);
  const [pictureBusy, setPictureBusy] = useState(false);
  const [pictureMessage, setPictureMessage] = useState('');

  const stageRef = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<Gesture | null>(null);

  function setHistory(next: History<Doc>) {
    historyRef.current = next;
    setHistoryState(next);
  }
  function setDraft(next: Piece[] | null) {
    draftRef.current = next;
    setDraftState(next);
  }
  function select(id: string | null) {
    selectedRef.current = id;
    setSelectedState(id);
    setConfirmingDelete(false);
  }
  function showView(next: DesignView) {
    commitDraft();
    viewRef.current = next;
    setViewState(next);
    select(null);
  }
  /** Turns the in-progress move into one undo step. */
  function commitDraft() {
    if (draftRef.current) {
      setHistory(record(historyRef.current, { ...historyRef.current.present, pieces: draftRef.current }));
      setDraft(null);
    }
  }
  /** Applies a finished change to the pieces as one undo step. */
  function apply(change: (pieces: Piece[]) => Piece[]) {
    commitDraft();
    const doc = historyRef.current.present;
    const pieces = change(doc.pieces);
    if (pieces !== doc.pieces) setHistory(record(historyRef.current, { ...doc, pieces }));
  }
  function applyExtras(change: (extras: Extra[]) => Extra[]) {
    commitDraft();
    const doc = historyRef.current.present;
    setHistory(record(historyRef.current, { ...doc, extras: change(doc.extras) }));
  }
  /** Shows a change that is still in progress, without adding an undo step yet. */
  function preview(change: (pieces: Piece[]) => Piece[]) {
    setDraft(change(draftRef.current ?? historyRef.current.present.pieces));
  }

  const allPieces = draft ?? history.present.pieces;
  const shown = piecesInView(allPieces, view);
  const extras = history.present.extras;
  const selected = shown.find((piece) => piece.id === selectedId);
  const selectedItem = selected ? itemsById.get(selected.itemId) : undefined;
  const images = useDesignImages(
    allPieces.map((piece) => piece.itemId),
    itemsById,
  );
  const imagesRef = useRef(images);
  imagesRef.current = images;

  function sizeOf(piece: Piece, item: Item) {
    const aspect = imagesRef.current.get(item.id)?.aspect ?? 1;
    return pictureSize(pieceSide(item, piece.scale, aspect), aspect);
  }

  /**
   * The piece under a finger: the front-most one in this view that is solid there. See-through
   * parts of a picture do not count, so a flower can be picked through the empty corner of one
   * in front. If nothing solid is there, the selected piece can still be grabbed anywhere on
   * its picture.
   */
  function pieceAt(point: { x: number; y: number }): Piece | undefined {
    const pieces = piecesInView(historyRef.current.present.pieces, viewRef.current);
    for (let i = pieces.length - 1; i >= 0; i -= 1) {
      const item = itemsById.get(pieces[i].itemId);
      if (!item) continue;
      const size = sizeOf(pieces[i], item);
      const hit = pointInPiece(point, pieces[i], size);
      if (!hit) continue;
      const mask = imagesRef.current.get(item.id)?.mask;
      if (!mask || maskHit(mask, hit.u, hit.v, TOUCH_REACH / size.width, TOUCH_REACH / size.height)) {
        return pieces[i];
      }
    }
    const current = pieces.find((piece) => piece.id === selectedRef.current);
    const currentItem = current && itemsById.get(current.itemId);
    return current && currentItem && pointInPiece(point, current, sizeOf(current, currentItem))
      ? current
      : undefined;
  }

  // Save every committed change straight away; there is no Save button to forget.
  const firstSave = useRef(true);
  useEffect(() => {
    if (firstSave.current) {
      firstSave.current = false;
      return;
    }
    saveArrangement(arrangement.id, { name, includeReusable, ...history.present }).then(
      () => setSaveFailed(false),
      () => setSaveFailed(true),
    );
  }, [arrangement.id, name, includeReusable, history.present]);

  // Redraw the list picture shortly after the design settles, and when leaving the screen.
  // It shows the front, or the first view that has anything in it.
  const drawThumbnail = useRef<(() => void) | null>(null);
  useEffect(() => {
    const elements = new Map([...images].map(([itemId, image]) => [itemId, image.element]));
    const pieces = history.present.pieces;
    const pictured = DESIGN_VIEWS.find((candidate) => piecesInView(pieces, candidate).length > 0) ?? 'front';
    const draw = () => {
      drawThumbnail.current = null;
      const canvas = renderDesign(piecesInView(pieces, pictured), itemsById, elements, THUMBNAIL_WIDTH);
      void canvasToBlob(canvas).then((blob) => {
        if (blob) void saveThumbnail(arrangement.id, blob);
      });
    };
    drawThumbnail.current = draw;
    const timer = setTimeout(draw, 700);
    return () => clearTimeout(timer);
  }, [arrangement.id, history.present.pieces, images, itemsById]);
  useEffect(() => () => drawThumbnail.current?.(), []);

  function toCanvas(event: PointerEvent): { x: number; y: number } {
    const box = stageRef.current!.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) * CANVAS.width) / box.width,
      y: ((event.clientY - box.top) * CANVAS.height) / box.height,
    };
  }

  function firstTwoPointers() {
    const [a, b] = [...pointers.current.values()];
    return {
      distance: Math.hypot(b.x - a.x, b.y - a.y),
      angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
    };
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (locked) return;
    stageRef.current!.setPointerCapture(event.pointerId);
    const point = toCanvas(event);
    pointers.current.set(event.pointerId, point);

    if (pointers.current.size === 1) {
      commitDraft();
      const piece = pieceAt(point);
      if (piece) {
        select(piece.id);
        gesture.current = {
          type: 'drag',
          id: piece.id,
          startX: point.x,
          startY: point.y,
          pieceX: piece.x,
          pieceY: piece.y,
          moved: false,
        };
      } else {
        gesture.current = { type: 'empty' };
      }
    } else if (pointers.current.size === 2 && selectedRef.current) {
      // A second finger turns the gesture into a pinch on the selected piece.
      commitDraft();
      const piece = historyRef.current.present.pieces.find(
        (candidate) => candidate.id === selectedRef.current,
      );
      if (!piece) return;
      const { distance, angle } = firstTwoPointers();
      gesture.current = {
        type: 'pinch',
        id: piece.id,
        startDistance: Math.max(distance, 1),
        startAngle: angle,
        scale: piece.scale,
        rotation: piece.rotation,
      };
    }
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    const point = toCanvas(event);
    pointers.current.set(event.pointerId, point);
    const current = gesture.current;
    if (!current) return;

    if (current.type === 'drag') {
      const dx = point.x - current.startX;
      const dy = point.y - current.startY;
      if (!current.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      current.moved = true;
      setDraft(
        changePiece(historyRef.current.present.pieces, current.id, {
          x: current.pieceX + dx,
          y: current.pieceY + dy,
        }),
      );
    } else if (current.type === 'pinch' && pointers.current.size >= 2) {
      const { distance, angle } = firstTwoPointers();
      setDraft(
        changePiece(historyRef.current.present.pieces, current.id, {
          scale: (current.scale * distance) / current.startDistance,
          rotation: current.rotation + angle - current.startAngle,
        }),
      );
    }
  }

  function onPointerEnd(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(event.pointerId)) return;
    const current = gesture.current;
    if (current?.type === 'empty' && pointers.current.size === 0 && event.type === 'pointerup') {
      select(null);
    }
    // Lifting either finger ends a pinch; the finger left behind does not start dragging.
    commitDraft();
    gesture.current = null;
  }

  /** Adds everything chosen in the picker as one undo step, and selects the last piece placed. */
  function addPicks(picks: Pick[]) {
    const chosen = picks.filter((pick) => pick.count > 0);
    if (chosen.length === 0) return;
    if (picker === 'extra') {
      applyExtras((current) => {
        let extras = current;
        for (const { item, count } of chosen) {
          for (let n = 0; n < count; n += 1) extras = addExtra(extras, item.id, newId());
        }
        return extras;
      });
    } else {
      const placed: string[] = [];
      apply((current) => {
        let pieces = current;
        for (const { item, count } of chosen) {
          for (let n = 0; n < count; n += 1) {
            const id = newId();
            placed.push(id);
            pieces = placeNew(pieces, item.id, item.kind, id, viewRef.current);
          }
        }
        return pieces;
      });
      select(placed[placed.length - 1] ?? null);
    }
    setPicker(null);
  }

  /** One picture of the whole design: every side with something on it, and optionally the cost. */
  async function makePicture(): Promise<File> {
    commitDraft();
    const { pieces, extras: listed } = historyRef.current.present;
    const elements = new Map([...imagesRef.current].map(([itemId, image]) => [itemId, image.element]));
    const sides = DESIGN_VIEWS.filter((candidate) => piecesInView(pieces, candidate).length > 0);
    const made = madeAt === undefined ? undefined : new Date(madeAt);
    const canvas = renderExport({
      title: name.trim() || 'Untitled design',
      subtitle: made ? `Made ${formatDate(todayLocal(made))}` : `Design, ${formatDate(todayLocal())}`,
      views: sides.map((side) => ({
        label: viewLabels[side],
        picture: renderDesign(piecesInView(pieces, side), itemsById, elements, viewWidth(sides.length)),
      })),
      summary: !pictureCost
        ? null
        : made
          ? summarizeMade(
              usages.filter((usage) => usage.arrangementId === arrangement.id),
              itemsById,
            )
          : summarizeDesign(
              designCost({ pieces, extras: listed, includeReusable }, itemsById, unitCosts),
              itemsById,
            ),
    });
    return new File([await toPng(canvas)], `${fileSlug(name)}.png`, { type: 'image/png' });
  }

  async function exportPicture(how: 'share' | 'save') {
    setPictureBusy(true);
    setPictureMessage('');
    setError('');
    try {
      const file = await makePicture();
      const outcome = how === 'share' ? await shareFile(file, name.trim() || 'Design') : 'unsupported';
      if (outcome === 'unsupported') {
        download(file, file.name);
        setPictureMessage(`Saved ${file.name} to your downloads.`);
      }
    } catch {
      setError('The picture could not be made. Try again.');
    }
    setPictureBusy(false);
  }

  async function make() {
    commitDraft();
    // The record is made from the saved design, so store the latest change first.
    await saveArrangement(arrangement.id, { name, includeReusable, ...historyRef.current.present });
    const result = await markMade(arrangement.id);
    select(null);
    setUsages((current) => [...current, ...result.usages]);
    setMadeAt(result.arrangement.madeAt);
  }

  async function unmake() {
    await unmarkMade(arrangement.id);
    setUsages((current) => current.filter((usage) => usage.arrangementId !== arrangement.id));
    setMadeAt(undefined);
  }

  function stepHistory(step: typeof undo) {
    commitDraft();
    const before = historyRef.current.present.pieces;
    const next = step(historyRef.current);
    setHistory(next);
    // If the step changed a view that is not on screen, go to it, so the change is seen.
    const changed = DESIGN_VIEWS.filter(
      (candidate) =>
        JSON.stringify(piecesInView(before, candidate)) !==
        JSON.stringify(piecesInView(next.present.pieces, candidate)),
    );
    if (changed.length > 0 && !changed.includes(viewRef.current)) {
      viewRef.current = changed[0];
      setViewState(changed[0]);
    }
    const stillThere = next.present.pieces.find((piece) => piece.id === selectedRef.current);
    if (!stillThere || viewOf(stillThere) !== viewRef.current) select(null);
  }

  const sliderEnd = { onPointerUp: commitDraft, onKeyUp: commitDraft, onBlur: commitDraft, onTouchEnd: commitDraft };
  const stackIndex = selected ? shown.findIndex((piece) => piece.id === selected.id) : -1;
  const frontBase = piecesInView(allPieces, 'front').some((piece) => {
    const kind = itemsById.get(piece.itemId)?.kind;
    return kind === 'receptacle' || kind === 'foam';
  });

  return (
    <div className="designer">
      <div className="page-head">
        <Link to="/designs" className="link">
          ‹ Designs
        </Link>
        <input
          className="design-name"
          aria-label="Design name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoComplete="off"
        />
      </div>

      {!locked && (
        <div className="field-row">
          <button type="button" className="button primary grow" onClick={() => setPicker('piece')}>
            Add item
          </button>
          <button
            type="button"
            className="button"
            onClick={() => stepHistory(undo)}
            disabled={history.past.length === 0 && !draft}
          >
            Undo
          </button>
          <button
            type="button"
            className="button"
            onClick={() => stepHistory(redo)}
            disabled={history.future.length === 0}
          >
            Redo
          </button>
        </div>
      )}

      {saveFailed && (
        <p className="error" role="alert">
          Your last change could not be saved. Make another change to try again.
        </p>
      )}

      <div className="segmented view-tabs" role="tablist" aria-label="Side of the arrangement">
        {DESIGN_VIEWS.map((candidate) => {
          const count = piecesInView(allPieces, candidate).length;
          return (
            <button
              key={candidate}
              type="button"
              role="tab"
              aria-selected={view === candidate}
              className={view === candidate ? 'segment selected' : 'segment'}
              onClick={() => showView(candidate)}
            >
              {viewLabels[candidate]}
              {count > 0 && <span className="count">{count}</span>}
            </button>
          );
        })}
      </div>

      <div
        className={locked ? 'stage locked' : 'stage'}
        ref={stageRef}
        role="tabpanel"
        aria-label={`${viewLabels[view]} view`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        {shown.length === 0 && (
          <p className="stage-empty">
            {allPieces.length === 0
              ? 'Tap “Add item” to start your design.'
              : `Nothing on the ${viewLabels[view].toLowerCase()} yet. Add the flowers you see from this side.`}
          </p>
        )}
        {shown.map((piece) => {
          const item = itemsById.get(piece.itemId);
          if (!item) return null;
          const image = images.get(item.id);
          const size = sizeOf(piece, item);
          return (
            <div
              key={piece.id}
              data-piece-id={piece.id}
              role="button"
              tabIndex={0}
              aria-label={item.name}
              aria-pressed={piece.id === selectedId}
              className={piece.id === selectedId ? 'piece selected' : 'piece'}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') select(piece.id);
              }}
              style={{
                left: `${(piece.x / CANVAS.width) * 100}%`,
                top: `${(piece.y / CANVAS.height) * 100}%`,
                width: `${(size.width / CANVAS.width) * 100}%`,
                aspectRatio: String(size.width / size.height),
                transform: `translate(-50%, -50%) rotate(${piece.rotation}deg)`,
              }}
            >
              {image ? (
                <img src={image.url} alt="" draggable={false} />
              ) : (
                <span className="piece-label">{item.name}</span>
              )}
            </div>
          );
        })}
        {selected && selectedItem && !locked && (
          // Pinned just above the tabs, since the canvas can be taller than a phone screen and the
          // tool panel below it is out of reach. Taps on it must not reach the canvas, which would
          // take them for a tap on a piece.
          <div
            className="stage-bar"
            role="group"
            aria-label={`${selectedItem.name} quick actions`}
            onPointerDown={(event) => event.stopPropagation()}
          >
            {confirmingDelete ? (
              <div className="stage-bar-row">
                <span className="stage-bar-text">Take this {selectedItem.name} off?</span>
                <button type="button" className="button" onClick={() => setConfirmingDelete(false)}>
                  Keep it
                </button>
                <button
                  type="button"
                  className="button danger"
                  onClick={() => {
                    apply((pieces) => removePiece(pieces, selected.id));
                    select(null);
                  }}
                >
                  Yes, delete
                </button>
              </div>
            ) : (
              <>
                <div className="stage-bar-row">
                  <span className="stage-bar-text">{selectedItem.name}</span>
                  <button
                    type="button"
                    className="button"
                    onClick={() => {
                      const id = newId();
                      apply((pieces) => duplicatePiece(pieces, selected.id, id));
                      select(id);
                    }}
                  >
                    Duplicate
                  </button>
                  <button type="button" className="button danger-outline" onClick={() => setConfirmingDelete(true)}>
                    Delete
                  </button>
                </div>
                <div className="stage-bar-row">
                  <button
                    type="button"
                    className="button icon"
                    aria-label="Turn left"
                    onClick={() => apply((pieces) => changePiece(pieces, selected.id, { rotation: selected.rotation - TURN_STEP }))}
                  >
                    ⟲
                  </button>
                  <button
                    type="button"
                    className="button icon"
                    aria-label="Turn right"
                    onClick={() => apply((pieces) => changePiece(pieces, selected.id, { rotation: selected.rotation + TURN_STEP }))}
                  >
                    ⟳
                  </button>
                  <button
                    type="button"
                    className="button grow"
                    disabled={stackIndex <= 0}
                    onClick={() => apply((pieces) => shiftLayer(pieces, selected.id, -1))}
                  >
                    Send back
                  </button>
                  <button
                    type="button"
                    className="button grow"
                    disabled={stackIndex === shown.length - 1}
                    onClick={() => apply((pieces) => shiftLayer(pieces, selected.id, 1))}
                  >
                    Bring forward
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {!locked && view !== 'front' && shown.length === 0 && frontBase && (
        <button
          type="button"
          className="button"
          onClick={() =>
            apply((pieces) =>
              copyBase(pieces, 'front', viewRef.current, (itemId) => itemsById.get(itemId)?.kind, newId),
            )
          }
        >
          Copy receptacle and foam from Front
        </button>
      )}

      {selected && selectedItem ? (
        <div className="piece-tools" role="group" aria-label={`${selectedItem.name} controls`}>
          <div className="item-name">{selectedItem.name}</div>
          <div className="tool-grid">
            <button
              type="button"
              className="button"
              disabled={stackIndex <= 0}
              onClick={() => apply((pieces) => shiftLayer(pieces, selected.id, -1))}
            >
              Send back
            </button>
            <button
              type="button"
              className="button"
              disabled={stackIndex === shown.length - 1}
              onClick={() => apply((pieces) => shiftLayer(pieces, selected.id, 1))}
            >
              Bring forward
            </button>
            <button
              type="button"
              className="button"
              onClick={() => {
                const id = newId();
                apply((pieces) => duplicatePiece(pieces, selected.id, id));
                select(id);
              }}
            >
              Duplicate
            </button>
            <button
              type="button"
              className="button danger-outline"
              disabled={confirmingDelete}
              onClick={() => setConfirmingDelete(true)}
            >
              Delete
            </button>
          </div>
          {confirmingDelete && (
            <div className="confirm" role="alertdialog" aria-label={`Delete ${selectedItem.name}`}>
              <p>Take this {selectedItem.name} off the {viewLabels[view].toLowerCase()}? Undo brings it back.</p>
              <div className="field-row">
                <button type="button" className="button" onClick={() => setConfirmingDelete(false)}>
                  Keep it
                </button>
                <button
                  type="button"
                  className="button danger"
                  onClick={() => {
                    apply((pieces) => removePiece(pieces, selected.id));
                    select(null);
                  }}
                >
                  Yes, delete
                </button>
              </div>
            </div>
          )}
          <p className="hint">
            Bring forward puts this piece on top of the ones it overlaps. Send back puts it behind them.
          </p>
          <label className="field">
            <span>
              Size: {Math.round(selected.scale * 100)}%
              {isMeasured(selectedItem) && Math.round(selected.scale * 100) === 100 && ' (true size)'}
            </span>
            <input
              type="range"
              min={SCALE_MIN * 100}
              max={SCALE_MAX * 100}
              step="1"
              value={Math.round(selected.scale * 100)}
              onChange={(event) => {
                const scale = Number(event.target.value) / 100;
                preview((pieces) => changePiece(pieces, selected.id, { scale }));
              }}
              {...sliderEnd}
            />
          </label>
          {isMeasured(selectedItem) ? (
            Math.round(selected.scale * 100) !== 100 && (
              <button
                type="button"
                className="button"
                onClick={() => apply((pieces) => changePiece(pieces, selected.id, { scale: 1 }))}
              >
                Back to true size
              </button>
            )
          ) : (
            <p className="hint">
              This item has no size, so it is drawn at a typical size. Add its size in Inventory to
              draw it to scale.
            </p>
          )}
          <label className="field">
            <span>Turn: {Math.round(selected.rotation)}°</span>
            <input
              type="range"
              min="-180"
              max="180"
              step="1"
              value={Math.round(selected.rotation)}
              onChange={(event) => {
                const rotation = Number(event.target.value);
                preview((pieces) => changePiece(pieces, selected.id, { rotation }));
              }}
              {...sliderEnd}
            />
          </label>
          {selectedItem.kind === 'foam' && (
            <div className="field">
              <span id="foam-part">Block used</span>
              <div className="segmented" role="radiogroup" aria-labelledby="foam-part">
                {FOAM_PARTS.map((part) => {
                  const chosen = (selected.fraction ?? 1) === part.fraction;
                  return (
                    <button
                      key={part.fraction}
                      type="button"
                      role="radio"
                      aria-checked={chosen}
                      className={chosen ? 'segment selected' : 'segment'}
                      onClick={() =>
                        apply((pieces) => changePiece(pieces, selected.id, { fraction: part.fraction }))
                      }
                    >
                      {part.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        shown.length > 0 &&
        !locked && (
          <p className="hint">
            Tap a piece to select it and drag to move it. With a piece selected, pinch with two
            fingers to resize and turn it. Changes are saved as you go.
          </p>
        )
      )}

      <p className="hint scale-note">
        Each grid square is {GRID_INCHES} in. Items with a size are drawn to scale.
      </p>

      {madeAt !== undefined ? (
        <MadePanel
          madeAt={madeAt}
          usages={usages.filter((usage) => usage.arrangementId === arrangement.id)}
          itemsById={itemsById}
          onUnmake={unmake}
        />
      ) : (
        <>
          <CostPanel
            pieces={allPieces}
            extras={extras}
            includeReusable={includeReusable}
            itemsById={itemsById}
            unitCosts={unitCosts}
            onIncludeReusable={setIncludeReusable}
            onAddExtra={() => setPicker('extra')}
            onExtraQuantity={(id, quantity) => applyExtras((current) => setExtraQuantity(current, id, quantity))}
            onRemoveExtra={(id) => applyExtras((current) => removeExtra(current, id))}
          />
          <MakePanel
            pieces={history.present.pieces}
            extras={extras}
            includeReusable={includeReusable}
            itemsById={itemsById}
            unitCosts={unitCosts}
            stockOf={(itemId) => stock.get(itemId) ?? 0}
            onMake={make}
          />
        </>
      )}

      <h2>Picture</h2>
      <p className="hint">One picture of every side you have filled in, to keep or send.</p>
      <label className="check">
        <input
          type="checkbox"
          checked={pictureCost}
          onChange={(event) => setPictureCost(event.target.checked)}
        />
        <span>Include the cost breakdown</span>
      </label>
      <div className="field-row">
        {canShareFiles() && (
          <button
            type="button"
            className="button primary grow"
            disabled={pictureBusy || (allPieces.length === 0 && extras.length === 0)}
            onClick={() => exportPicture('share')}
          >
            Share picture
          </button>
        )}
        <button
          type="button"
          className={canShareFiles() ? 'button grow' : 'button primary grow'}
          disabled={pictureBusy || (allPieces.length === 0 && extras.length === 0)}
          onClick={() => exportPicture('save')}
        >
          Save picture
        </button>
      </div>
      {pictureMessage && (
        <p className="success" role="status">
          {pictureMessage}
        </p>
      )}

      <h2>This design</h2>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button
        type="button"
        className="button"
        onClick={async () => {
          commitDraft();
          try {
            // Make sure the latest change is stored before it is copied.
            await saveArrangement(arrangement.id, { name, includeReusable, ...historyRef.current.present });
            const copy = await copyArrangement(arrangement.id);
            navigate(`/designs/${copy.id}`);
          } catch {
            setError('The copy could not be made. Try again.');
          }
        }}
      >
        Make a copy
      </button>
      <ConfirmDelete
        label="Delete design"
        warning={
          `Delete ${name.trim() || 'this design'}? ` +
          (locked
            ? 'The materials it used stay taken out of stock, because they were really used. To put them back, mark it as not made first.'
            : 'Your inventory is not affected.') +
          ' This cannot be undone.'
        }
        onConfirm={async () => {
          // Stop the leaving-the-screen redraw from running for a design that is gone.
          drawThumbnail.current = null;
          await deleteArrangement(arrangement.id);
          navigate('/designs', { replace: true });
        }}
      />

      {picker && (
        <ItemPicker
          items={items}
          title={picker === 'extra' ? 'Add an extra' : `Add to the ${viewLabels[view].toLowerCase()}`}
          hint={
            picker === 'extra'
              ? 'For material you use but do not draw, such as greenery, filler, or stems hidden inside.'
              : allPieces.length === 0
                ? 'Start with the receptacle, then add foam and flowers.'
                : undefined
          }
          onAdd={addPicks}
          onClose={() => setPicker(null)}
        />
      )}
    </div>
  );
}
