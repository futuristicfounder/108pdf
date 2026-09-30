import { canvas, ctx2d, dims, encodeToTarget, extFor, loadImage, mimeFor, type Drawable } from '../image';
import { num, str, type Ctx, type Engine, type Opts } from './types';
import { tr } from '../i18n-client';

/*
 * Photo collage maker. Layouts:
 *  grid     near-square grid, cells cover-cropped to a common ratio
 *  feature  first photo large on the left, the rest stacked on the right
 *  row / column  photos in one line at their own ratio (justified)
 *  masonry  columns of photos at their own ratio
 */

type Cell = { x: number; y: number; w: number; h: number; i: number };

const ratioOf = (v: unknown) => {
  const [a, b] = String(v ?? '1:1').split(':').map(Number);
  return a > 0 && b > 0 ? a / b : 1;
};

function layout(sizes: { w: number; h: number }[], o: Opts): { W: number; H: number; cells: Cell[] } {
  const n = sizes.length;
  const W = Math.max(200, Math.min(8000, Math.round(num(o.width, 2000))));
  const g = num(o.gap, 12) * (W / 2000);
  const kind = str(o.layout, 'grid');
  const cells: Cell[] = [];
  if (kind === 'row') {
    // Same height, widths follow aspect.
    const sumA = sizes.reduce((a, s) => a + s.w / s.h, 0);
    const h = (W - g * (n + 1)) / sumA;
    let x = g;
    sizes.forEach((s, i) => {
      const w = h * (s.w / s.h);
      cells.push({ x, y: g, w, h, i });
      x += w + g;
    });
    return { W, H: Math.round(h + 2 * g), cells };
  }
  if (kind === 'column') {
    const w = W - 2 * g;
    let y = g;
    sizes.forEach((s, i) => {
      const h = w * (s.h / s.w);
      cells.push({ x: g, y, w, h, i });
      y += h + g;
    });
    return { W, H: Math.round(y), cells };
  }
  if (kind === 'masonry') {
    const cols = n <= 2 ? n : n <= 6 ? 2 : 3;
    const cw = (W - g * (cols + 1)) / cols;
    const hs = new Array(cols).fill(g);
    sizes.forEach((s, i) => {
      const c = hs.indexOf(Math.min(...hs));
      const h = cw * (s.h / s.w);
      cells.push({ x: g + c * (cw + g), y: hs[c], w: cw, h, i });
      hs[c] += h + g;
    });
    return { W, H: Math.round(Math.max(...hs)), cells };
  }
  const r = ratioOf(o.aspect);
  const H = Math.round(W / r);
  if (kind === 'feature' && n > 1) {
    const rest = n - 1;
    const lw = (W - 3 * g) * 0.6;
    const rw = W - 3 * g - lw;
    cells.push({ x: g, y: g, w: lw, h: H - 2 * g, i: 0 });
    const ch = (H - g * (rest + 1)) / rest;
    for (let k = 0; k < rest; k++) cells.push({ x: 2 * g + lw, y: g + k * (ch + g), w: rw, h: ch, i: k + 1 });
    return { W, H, cells };
  }
  // Grid: pick columns so cells are closest to square inside the canvas ratio.
  let cols = 1;
  let best = Infinity;
  for (let c = 1; c <= n; c++) {
    const rows = Math.ceil(n / c);
    const cellR = (W / c) / (H / rows);
    const score = Math.abs(Math.log(cellR)) + (rows * c - n) * 0.35;
    if (score < best) [best, cols] = [score, c];
  }
  const rows = Math.ceil(n / cols);
  const ch = (H - g * (rows + 1)) / rows;
  for (let rI = 0; rI < rows; rI++) {
    const inRow = Math.min(cols, n - rI * cols);
    // The last row stretches so there are no holes.
    const cw = (W - g * (inRow + 1)) / inRow;
    for (let c = 0; c < inRow; c++) cells.push({ x: g + c * (cw + g), y: g + rI * (ch + g), w: cw, h: ch, i: rI * cols + c });
  }
  return { W, H, cells };
}

function draw(imgs: Drawable[], o: Opts, scale = 1) {
  const sizes = imgs.map(dims);
  const L = layout(sizes, { ...o, width: num(o.width, 2000) * scale, gap: num(o.gap, 12) });
  const c = canvas(L.W, L.H);
  const x = ctx2d(c);
  x.fillStyle = str(o.bg, '#ffffff');
  x.fillRect(0, 0, c.width, c.height);
  const rad = num(o.radius, 0) * (L.W / 2000);
  for (const cell of L.cells) {
    const img = imgs[cell.i];
    const { w, h } = sizes[cell.i];
    const cr = cell.w / cell.h;
    let sw = w;
    let sh = w / cr;
    if (sh > h) {
      sh = h;
      sw = h * cr;
    }
    x.save();
    if (rad > 0) {
      x.beginPath();
      x.roundRect(cell.x, cell.y, cell.w, cell.h, rad);
      x.clip();
    }
    x.drawImage(img, (w - sw) / 2, (h - sh) / 2, sw, sh, cell.x, cell.y, cell.w, cell.h);
    x.restore();
  }
  return c;
}

async function preview(ctx: Ctx) {
  const imgs: Drawable[] = ctx.state.imgs;
  if (!imgs?.length) return;
  const c = draw(imgs, ctx.opts, 900 / Math.max(900, num(ctx.opts.width, 2000)));
  c.className = 'mx-auto block h-auto max-h-[60vh] max-w-full rounded-lg shadow-sm';
  ctx.workspace.replaceChildren(c);
}

const engine: Engine = {
  async prepare(ctx) {
    ctx.state.imgs = await Promise.all(ctx.files.map((f) => loadImage(f)));
    await preview(ctx);
  },
  update(ctx) {
    clearTimeout(ctx.state.t);
    ctx.state.t = setTimeout(() => preview(ctx), 40);
  },
  async run({ files, opts, state, progress }) {
    progress(0.2, tr('readingImages'));
    const imgs: Drawable[] = state.imgs ?? (await Promise.all(files.map((f) => loadImage(f))));
    const c = draw(imgs, opts);
    progress(0.7, tr('encoding'));
    const type = mimeFor(str(opts.format, 'png'));
    const res = await encodeToTarget(c, { type, quality: 0.92 });
    return [{ name: `collage-${files.length}-photos.${extFor(type)}`, blob: res.blob, width: c.width, height: c.height, check: { ok: true, label: `${c.width} x ${c.height} px` } }];
  },
};
export default engine;
