import { CANVAS, pieceSide } from '../../domain/design';
import type { Item, Piece } from '../../domain/types';

/**
 * Draws a design to a canvas `width` pixels wide, the same way the design screen shows it.
 * Used for the small pictures in the designs list.
 */
export function renderDesign(
  pieces: Piece[],
  items: Map<string, Item>,
  images: Map<string, HTMLImageElement>,
  width: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const scale = width / CANVAS.width;
  canvas.width = width;
  canvas.height = Math.round(CANVAS.height * scale);
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);

  for (const piece of pieces) {
    const item = items.get(piece.itemId);
    if (!item) continue;
    const image = images.get(item.id);
    const drawable = image && image.naturalWidth > 0 ? image : undefined;
    const aspect = drawable ? drawable.naturalWidth / drawable.naturalHeight : 1;
    const side = pieceSide(item, piece.scale, aspect) * scale;
    context.save();
    context.translate(piece.x * scale, piece.y * scale);
    context.rotate((piece.rotation * Math.PI) / 180);
    if (image && image.naturalWidth > 0) {
      // Fit the whole picture inside the piece's square, as the screen does.
      const fit = Math.min(side / image.naturalWidth, side / image.naturalHeight);
      const w = image.naturalWidth * fit;
      const h = image.naturalHeight * fit;
      context.drawImage(image, -w / 2, -h / 2, w, h);
    } else {
      context.fillStyle = '#e2efe6';
      context.fillRect(-side / 2, -side / 2, side, side);
      context.fillStyle = '#1f2a24';
      context.font = `${Math.max(10, side / 7)}px system-ui, sans-serif`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(item.name, 0, 0, side * 0.9);
    }
    context.restore();
  }
  return canvas;
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.85));
}
