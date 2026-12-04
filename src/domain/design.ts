import type { DesignView, Extra, Item, ItemKind, Piece } from './types';

export const DESIGN_VIEWS: DesignView[] = ['front', 'top', 'left', 'right', 'back'];

export function viewOf(piece: Pick<Piece, 'view'>): DesignView {
  return piece.view ?? 'front';
}

export function piecesInView(pieces: Piece[], view: DesignView): Piece[] {
  return pieces.filter((piece) => viewOf(piece) === view);
}

/**
 * The design canvas has its own fixed units, so a design looks the same on any screen.
 * A piece's x and y are the position of its centre in these units.
 */
export const CANVAS = { width: 1000, height: 1250 };

/** The canvas is to scale: this many canvas units to one inch, so it is 25 in wide and 31.25 in tall. */
export const UNITS_PER_INCH = 40;
/** The spacing of the faint grid drawn on the canvas, in inches. */
export const GRID_INCHES = 5;

/**
 * How big an item with no size recorded starts out: the longer side of its picture, at scale 1.
 * A guess at a typical size, so unmeasured items still look reasonable next to measured ones.
 */
export const BASE_SIDE: Record<ItemKind, number> = { flower: 300, receptacle: 480, foam: 260 };

export function isMeasured(item: Pick<Item, 'details'>): boolean {
  return (item.details.heightIn ?? 0) > 0 || (item.details.widthIn ?? 0) > 0;
}

/**
 * The longer side of an item's picture at true size, in canvas units. `aspect` is the picture's
 * width divided by its height. The recorded height sets the scale when there is one, otherwise
 * the width; the picture keeps its own shape either way.
 */
export function naturalSide(item: Pick<Item, 'kind' | 'details'>, aspect: number): number {
  const { heightIn = 0, widthIn = 0 } = item.details;
  let side = BASE_SIDE[item.kind];
  if (heightIn > 0) {
    const height = heightIn * UNITS_PER_INCH;
    side = aspect >= 1 ? height * aspect : height;
  } else if (widthIn > 0) {
    const width = widthIn * UNITS_PER_INCH;
    side = aspect >= 1 ? width : width / aspect;
  }
  // Keep a mistyped size (0.1 in, 900 in) from making a piece impossible to see or to grab.
  return Math.min(CANVAS.height * 2, Math.max(30, side));
}

export const SCALE_MIN = 0.2;
export const SCALE_MAX = 4;

/** The longer side of a piece's picture as drawn: its true size times how much it was resized. */
export function pieceSide(item: Pick<Item, 'kind' | 'details'>, scale: number, aspect: number): number {
  return naturalSide(item, aspect) * scale;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** An angle in degrees brought into the range -180 (exclusive) to 180 (inclusive). */
export function normalizeRotation(degrees: number): number {
  const turned = ((degrees % 360) + 360) % 360;
  return turned > 180 ? turned - 360 : turned;
}

/** The order of the list is the stacking order: later pieces are drawn in front. */
function relayer(pieces: Piece[]): Piece[] {
  return pieces.map((piece, index) => (piece.layer === index ? piece : { ...piece, layer: index }));
}

/** Adds an item to one view of the design, in front of everything, at a sensible starting spot for its kind. */
export function placeNew(
  pieces: Piece[],
  itemId: string,
  kind: ItemKind,
  id: string,
  view: DesignView = 'front',
): Piece[] {
  // Each new piece lands a little to the side of the last, so several added in a row do not hide each other.
  const nudge = (piecesInView(pieces, view).length % 6) * 35;
  const spot =
    kind === 'receptacle'
      ? { x: 500, y: 940 }
      : kind === 'foam'
        ? { x: 500, y: 860 }
        : { x: 380 + nudge, y: 400 + nudge * 0.4 };
  return relayer([...pieces, { id, itemId, view, ...spot, scale: 1, rotation: 0, layer: pieces.length }]);
}

/** Moves, resizes, or turns one piece, keeping it on the canvas and within the size limits. */
export function changePiece(
  pieces: Piece[],
  id: string,
  change: Partial<Pick<Piece, 'x' | 'y' | 'scale' | 'rotation' | 'fraction'>>,
): Piece[] {
  return pieces.map((piece) => {
    if (piece.id !== id) return piece;
    const next = { ...piece, ...change };
    next.x = clamp(next.x, 0, CANVAS.width);
    next.y = clamp(next.y, 0, CANVAS.height);
    next.scale = clamp(next.scale, SCALE_MIN, SCALE_MAX);
    next.rotation = normalizeRotation(next.rotation);
    return next;
  });
}

export function removePiece(pieces: Piece[], id: string): Piece[] {
  return relayer(pieces.filter((piece) => piece.id !== id));
}

/** Copies a piece, slightly offset and in front of everything, so the copy is easy to grab. */
export function duplicatePiece(pieces: Piece[], id: string, newId: string): Piece[] {
  const original = pieces.find((piece) => piece.id === id);
  if (!original) return pieces;
  const copy = {
    ...original,
    id: newId,
    x: clamp(original.x + 45, 0, CANVAS.width),
    y: clamp(original.y + 45, 0, CANVAS.height),
  };
  return relayer([...pieces, copy]);
}

/**
 * Moves a piece one step in front (1) or behind (-1) of its neighbour in the same view.
 * Does nothing at the end of that view's stack.
 */
export function shiftLayer(pieces: Piece[], id: string, direction: 1 | -1): Piece[] {
  const from = pieces.findIndex((piece) => piece.id === id);
  if (from < 0) return pieces;
  const view = viewOf(pieces[from]);
  let to = from + direction;
  while (to >= 0 && to < pieces.length && viewOf(pieces[to]) !== view) to += direction;
  if (to < 0 || to >= pieces.length) return pieces;
  const next = [...pieces];
  [next[from], next[to]] = [next[to], next[from]];
  return relayer(next);
}

/** Undo and redo: the states before now, the state now, and the states that were undone. */
export interface History<T> {
  past: T[];
  present: T;
  future: T[];
}

const HISTORY_LIMIT = 100;

export function startHistory<T>(present: T): History<T> {
  return { past: [], present, future: [] };
}

/** Records a change. Anything that had been undone can no longer be redone. */
export function record<T>(history: History<T>, next: T): History<T> {
  if (next === history.present) return history;
  return {
    past: [...history.past, history.present].slice(-HISTORY_LIMIT),
    present: next,
    future: [],
  };
}

export function undo<T>(history: History<T>): History<T> {
  if (history.past.length === 0) return history;
  return {
    past: history.past.slice(0, -1),
    present: history.past[history.past.length - 1],
    future: [history.present, ...history.future],
  };
}

export function redo<T>(history: History<T>): History<T> {
  if (history.future.length === 0) return history;
  return {
    past: [...history.past, history.present],
    present: history.future[0],
    future: history.future.slice(1),
  };
}

/** The size a picture is drawn at: fitted inside the piece's square, keeping its shape. `aspect` is width / height. */
export function pictureSize(side: number, aspect: number): { width: number; height: number } {
  return aspect >= 1 ? { width: side, height: side / aspect } : { width: side * aspect, height: side };
}

/**
 * Where a canvas point falls on a piece's picture, allowing for the piece being turned:
 * u across and v down, each from 0 to 1. Null when the point is outside the picture.
 */
export function pointInPiece(
  point: { x: number; y: number },
  piece: Pick<Piece, 'x' | 'y' | 'rotation'>,
  size: { width: number; height: number },
): { u: number; v: number } | null {
  const dx = point.x - piece.x;
  const dy = point.y - piece.y;
  const turn = (-piece.rotation * Math.PI) / 180;
  const u = (dx * Math.cos(turn) - dy * Math.sin(turn)) / size.width + 0.5;
  const v = (dx * Math.sin(turn) + dy * Math.cos(turn)) / size.height + 0.5;
  return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? { u, v } : null;
}

/** A small map of which parts of a picture are solid (alpha per pixel, row by row). */
export interface AlphaMask {
  width: number;
  height: number;
  alpha: ArrayLike<number>;
}

/**
 * Whether a picture is solid at, or within reach of, the point u,v. The reach makes thin stems
 * easy to grab with a fingertip while taps on clearly empty areas pass through to what is behind.
 */
export function maskHit(mask: AlphaMask, u: number, v: number, reachU: number, reachV: number): boolean {
  const left = Math.max(0, Math.floor((u - reachU) * mask.width));
  const right = Math.min(mask.width - 1, Math.floor((u + reachU) * mask.width));
  const top = Math.max(0, Math.floor((v - reachV) * mask.height));
  const bottom = Math.min(mask.height - 1, Math.floor((v + reachV) * mask.height));
  for (let y = top; y <= bottom; y += 1) {
    for (let x = left; x <= right; x += 1) {
      if (mask.alpha[y * mask.width + x] > 40) return true;
    }
  }
  return false;
}

/**
 * Copies the receptacle and foam from one view into another, so the new view starts with the
 * same base to place flowers on. They are the same objects seen from another side, and the
 * cost counts them once.
 */
export function copyBase(
  pieces: Piece[],
  from: DesignView,
  to: DesignView,
  kindOf: (itemId: string) => ItemKind | undefined,
  makeId: () => string,
): Piece[] {
  const base = piecesInView(pieces, from).filter((piece) => {
    const kind = kindOf(piece.itemId);
    return kind === 'receptacle' || kind === 'foam';
  });
  if (base.length === 0) return pieces;
  return relayer([...pieces, ...base.map((piece) => ({ ...piece, id: makeId(), view: to }))]);
}

/** Adds one of an item to the extras list, or one more if it is already there. */
export function addExtra(extras: Extra[], itemId: string, id: string): Extra[] {
  return extras.some((extra) => extra.itemId === itemId)
    ? extras.map((extra) => (extra.itemId === itemId ? { ...extra, quantity: extra.quantity + 1 } : extra))
    : [...extras, { id, itemId, quantity: 1 }];
}

/** Sets how many of an extra are used: a whole number, at least 1. */
export function setExtraQuantity(extras: Extra[], id: string, quantity: number): Extra[] {
  const whole = Math.max(1, Math.min(9999, Math.round(quantity)));
  return extras.map((extra) => (extra.id === id ? { ...extra, quantity: whole } : extra));
}

export function removeExtra(extras: Extra[], id: string): Extra[] {
  return extras.filter((extra) => extra.id !== id);
}
