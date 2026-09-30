import { baseName, canvas, ctx2d, dims, drawTo, encodeToTarget, extFor, loadImage, mimeFor } from '../image';
import { mountPreview } from '../preview';
import { num, str, type Ctx, type Engine, type Opts, type Output } from './types';
import { tr } from '../i18n-client';

/*
 * Cuts an image into a rows x cols grid of equal tiles.
 * With `square` on (Instagram grid) the image is first centre-cropped so every tile is square.
 * Tiles are numbered left to right, top to bottom; for Instagram the posting order is reversed.
 */

function region(w: number, h: number, o: Opts) {
  const rows = Math.max(1, Math.min(20, Math.round(num(o.rows, 1))));
  const cols = Math.max(1, Math.min(20, Math.round(num(o.cols, 3))));
  if (str(o.square) !== 'true' && o.square !== true) return { x: 0, y: 0, w, h, rows, cols };
  const a = cols / rows;
  let cw = w;
  let ch = cw / a;
  if (ch > h) {
    ch = h;
    cw = ch * a;
  }
  return { x: (w - cw) / 2, y: (h - ch) / 2, w: cw, h: ch, rows, cols };
}

function drawGrid(src: HTMLCanvasElement, o: Opts) {
  const r = region(src.width, src.height, o);
  const c = drawTo(src, src.width, src.height);
  const x = ctx2d(c);
  // Dim the parts that will be cropped away.
  x.fillStyle = 'rgba(0,0,0,0.55)';
  x.fillRect(0, 0, c.width, r.y);
  x.fillRect(0, r.y + r.h, c.width, c.height - r.y - r.h);
  x.fillRect(0, r.y, r.x, r.h);
  x.fillRect(r.x + r.w, r.y, c.width - r.x - r.w, r.h);
  x.strokeStyle = '#ffffff';
  x.lineWidth = Math.max(1, c.width / 300);
  x.setLineDash([6, 4]);
  for (let i = 1; i < r.cols; i++) {
    const lx = r.x + (r.w * i) / r.cols;
    x.beginPath();
    x.moveTo(lx, r.y);
    x.lineTo(lx, r.y + r.h);
    x.stroke();
  }
  for (let j = 1; j < r.rows; j++) {
    const ly = r.y + (r.h * j) / r.rows;
    x.beginPath();
    x.moveTo(r.x, ly);
    x.lineTo(r.x + r.w, ly);
    x.stroke();
  }
  return c;
}

function redraw(ctx: Ctx) {
  const p = ctx.state.preview;
  if (!p) return;
  clearTimeout(ctx.state.timer);
  ctx.state.timer = setTimeout(() => p.show(drawGrid(p.base, ctx.opts)), 30);
}

const engine: Engine = {
  async prepare(ctx) {
    ctx.state.preview = await mountPreview(ctx.workspace, ctx.files[0]);
    redraw(ctx);
  },
  update: redraw,

  async run({ files, opts, progress }) {
    const f = files[0];
    const img = await loadImage(f);
    const { w, h } = dims(img);
    const r = region(w, h, opts);
    const type = mimeFor(str(opts.format, 'keep'), f);
    const tw = r.w / r.cols;
    const th = r.h / r.rows;
    const total = r.rows * r.cols;
    const insta = opts.square === true || str(opts.square) === 'true';
    const out: Output[] = [];
    for (let j = 0; j < r.rows; j++) {
      for (let i = 0; i < r.cols; i++) {
        const n = j * r.cols + i + 1;
        progress(n / total, tr('creatingPart', { i: n, n: total }));
        // Round edges so neighbouring tiles share boundaries exactly, with no gaps or overlaps.
        const sx = Math.round(r.x + i * tw);
        const sy = Math.round(r.y + j * th);
        const ex = Math.round(r.x + (i + 1) * tw);
        const ey = Math.round(r.y + (j + 1) * th);
        // Instagram shows posts at 1080 px wide: scale each square tile to that, up or down.
        const k = insta ? 1080 / (ex - sx) : 1;
        const c = canvas((ex - sx) * k, (ey - sy) * k);
        const x = ctx2d(c);
        if (type === 'image/jpeg') {
          x.fillStyle = '#fff';
          x.fillRect(0, 0, c.width, c.height);
        }
        x.drawImage(img, sx, sy, ex - sx, ey - sy, 0, 0, c.width, c.height);
        const res = await encodeToTarget(c, { type, quality: 0.95 });
        // Instagram shows the newest post first, so tile 1 (top left) must be posted last.
        const order = insta ? total - n + 1 : n;
        out.push({
          name: `${baseName(f.name)}-${String(order).padStart(2, '0')}.${extFor(type)}`,
          blob: res.blob,
          width: c.width,
          height: c.height,
          check: { ok: true, label: insta ? tr('postOrder', { n: order, t: total }) : tr('tileRC', { r: j + 1, c: i + 1, w: c.width, h: c.height }) },
        });
      }
    }
    return insta ? out.reverse() : out;
  },
};
export default engine;
