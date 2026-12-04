import { formatCents } from '../../domain/costing';
import { CANVAS } from '../../domain/design';
import type { CostSummary } from '../../domain/summary';

/** The picture is always this wide, a good size for a phone screen or a message. */
const WIDTH = 1080;
const PAD = 48;
const GAP = 24;
const INNER = WIDTH - PAD * 2;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const INK = '#1f2a24';
const MUTED = '#66736b';
const LINE = '#dedbd1';
const ACCENT = '#2f6b4f';

const LABEL_HEIGHT = 44;
const ROW_HEIGHT = 84;

/** How wide each side of the arrangement is drawn, given how many sides are shown. */
export function viewWidth(viewCount: number): number {
  return viewCount <= 1 ? INNER : (INNER - GAP) / 2;
}

/** Cuts text that is too wide and ends it with an ellipsis. */
function fit(context: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (context.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && context.measureText(`${cut}…`).width > maxWidth) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

function roundedRect(context: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  context.beginPath();
  context.roundRect(x, y, w, h, r);
}

/**
 * Draws a design as one picture to share: its name, each side that has something on it,
 * and, if given, the cost breakdown. `views` are already drawn at `viewWidth(views.length)`.
 */
export function renderExport(input: {
  title: string;
  subtitle: string;
  views: { label: string; picture: HTMLCanvasElement }[];
  summary: CostSummary | null;
}): HTMLCanvasElement {
  const { views, summary } = input;
  const cellWidth = viewWidth(views.length);
  const cellHeight = (cellWidth * CANVAS.height) / CANVAS.width;
  const columns = views.length <= 1 ? 1 : 2;
  const rows = Math.ceil(views.length / columns);
  const showLabels = views.length > 1;
  const rowHeight = cellHeight + (showLabels ? LABEL_HEIGHT : 0);

  // Work out the height first; the canvas cannot grow once drawing has started.
  const headerHeight = 64 + 44 + 24;
  const viewsHeight = rows === 0 ? 0 : rows * rowHeight + (rows - 1) * GAP + 40;
  const summaryHeight = summary
    ? 60 + summary.lines.length * ROW_HEIGHT + 96 + (summary.note ? 44 : 0)
    : 0;
  const footerHeight = 56;

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = Math.round(PAD + headerHeight + viewsHeight + summaryHeight + footerHeight + PAD / 2);
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#f6f4ee';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.textBaseline = 'alphabetic';

  let y = PAD;
  context.fillStyle = INK;
  context.font = `700 56px ${FONT}`;
  context.fillText(fit(context, input.title, INNER), PAD, y + 52);
  y += 64;
  context.fillStyle = MUTED;
  context.font = `400 30px ${FONT}`;
  context.fillText(fit(context, input.subtitle, INNER), PAD, y + 32);
  y += 44 + 24;

  views.forEach((view, index) => {
    const x = PAD + (index % columns) * (cellWidth + GAP);
    const top = y + Math.floor(index / columns) * (rowHeight + GAP);
    if (showLabels) {
      context.fillStyle = MUTED;
      context.font = `600 28px ${FONT}`;
      context.fillText(view.label, x + 4, top + 30);
    }
    const pictureTop = top + (showLabels ? LABEL_HEIGHT : 0);
    context.save();
    roundedRect(context, x, pictureTop, cellWidth, cellHeight, 20);
    context.clip();
    context.drawImage(view.picture, x, pictureTop, cellWidth, cellHeight);
    context.restore();
    roundedRect(context, x, pictureTop, cellWidth, cellHeight, 20);
    context.strokeStyle = LINE;
    context.lineWidth = 2;
    context.stroke();
  });
  y += viewsHeight;

  if (summary) {
    context.fillStyle = MUTED;
    context.font = `600 28px ${FONT}`;
    context.fillText('MATERIALS', PAD + 4, y + 30);
    y += 60;

    // One white card holding every line and the total.
    const cardHeight = summary.lines.length * ROW_HEIGHT + 96;
    roundedRect(context, PAD, y, INNER, cardHeight, 20);
    context.fillStyle = '#ffffff';
    context.fill();
    context.strokeStyle = LINE;
    context.lineWidth = 2;
    context.stroke();

    const left = PAD + 28;
    const right = WIDTH - PAD - 28;
    for (const line of summary.lines) {
      context.textAlign = 'right';
      context.fillStyle = INK;
      context.font = `600 32px ${FONT}`;
      context.fillText(line.amount, right, y + 40);
      const amountWidth = context.measureText(line.amount).width;
      context.textAlign = 'left';
      context.fillText(fit(context, line.name, right - left - amountWidth - 24), left, y + 40);
      context.fillStyle = MUTED;
      context.font = `400 26px ${FONT}`;
      context.fillText(fit(context, line.detail, right - left), left, y + 72);
      y += ROW_HEIGHT;
      context.strokeStyle = LINE;
      context.beginPath();
      context.moveTo(PAD, y);
      context.lineTo(WIDTH - PAD, y);
      context.stroke();
    }
    context.fillStyle = INK;
    context.font = `400 34px ${FONT}`;
    context.fillText('Total', left, y + 60);
    context.textAlign = 'right';
    context.fillStyle = ACCENT;
    context.font = `700 48px ${FONT}`;
    context.fillText(formatCents(summary.totalCents), right, y + 64);
    context.textAlign = 'left';
    y += 96;

    if (summary.note) {
      context.fillStyle = MUTED;
      context.font = `400 26px ${FONT}`;
      context.fillText(summary.note, PAD + 4, y + 34);
      y += 44;
    }
  }

  context.fillStyle = MUTED;
  context.font = `400 24px ${FONT}`;
  context.fillText('Flower CAD', PAD + 4, y + 40);
  return canvas;
}

export function toPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The picture could not be made.'))),
      'image/png',
    );
  });
}
