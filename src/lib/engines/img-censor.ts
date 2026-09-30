import { baseName, canvas, ctx2d, dims, drawTo, encodeToTarget, extFor, loadImage, mimeFor } from '../image';
import { blur, pixelate } from '../filters';
import { num, str, type Ctx, type Engine, type Opts } from './types';
import { tr } from '../i18n-client';

/*
 * Censor photo / blur face / pixelate face. Drag on the photo to mark areas; each area is
 * covered with a solid box, a blur or a mosaic. Areas are stored in original pixels.
 */

type Area = { x: number; y: number; w: number; h: number };

/** Applies the effect to `areas` on a copy of `src`. `k` scales pixel sizes (preview vs full). */
export function censor(src: HTMLCanvasElement, areas: Area[], o: Opts, k = 1) {
  const out = drawTo(src, src.width, src.height);
  if (!areas.length) return out;
  const x = ctx2d(out);
  const mode = str(o.mode, 'box');
  const ellipse = str(o.shape) === 'ellipse';
  const s = num(o.strength, 60) / 100;
  const side = Math.max(src.width, src.height);
  let fx: HTMLCanvasElement | null = null;
  if (mode === 'blur') fx = blur(src, Math.max(2, side * 0.05 * s));
  if (mode === 'pixelate') fx = pixelate(src, Math.max(3, side * 0.035 * s));
  for (const a0 of areas) {
    const a = { x: a0.x * k, y: a0.y * k, w: a0.w * k, h: a0.h * k };
    x.save();
    x.beginPath();
    if (ellipse) x.ellipse(a.x + a.w / 2, a.y + a.h / 2, a.w / 2, a.h / 2, 0, 0, Math.PI * 2);
    else x.rect(a.x, a.y, a.w, a.h);
    x.clip();
    if (fx) x.drawImage(fx, 0, 0);
    else {
      x.fillStyle = str(o.color, '#000000');
      x.fillRect(a.x, a.y, a.w, a.h);
    }
    x.restore();
  }
  return out;
}

function redraw(ctx: Ctx) {
  const st = ctx.state;
  if (!st.view) return;
  const c = censor(st.small, st.areas, ctx.opts, st.k);
  const v: HTMLCanvasElement = st.view;
  const x = ctx2d(v);
  x.clearRect(0, 0, v.width, v.height);
  x.drawImage(c, 0, 0);
  x.strokeStyle = '#0071e3';
  x.lineWidth = 2;
  x.setLineDash([6, 4]);
  for (const a of st.areas as Area[]) x.strokeRect(a.x * st.k, a.y * st.k, a.w * st.k, a.h * st.k);
  if (st.drag) x.strokeRect(st.drag.x, st.drag.y, st.drag.w, st.drag.h);
  st.count.textContent = tr('areasN', { n: st.areas.length });
}

const engine: Engine = {
  async prepare(ctx) {
    const img = await loadImage(ctx.files[0]);
    const { w, h } = dims(img);
    const k = Math.min(1, 900 / Math.max(w, h));
    const st = ctx.state;
    st.k = k;
    st.areas = [] as Area[];
    st.small = drawTo(img, w * k, h * k);
    const view = canvas(st.small.width, st.small.height);
    view.className = 'mx-auto block h-auto max-h-[62vh] max-w-full cursor-crosshair touch-none rounded-lg';
    st.view = view;
    const bar = document.createElement('div');
    bar.className = 'mt-3 flex flex-wrap items-center gap-2';
    bar.innerHTML = `<span data-count class="mr-auto text-[13px] text-muted"></span>
      <button type="button" data-undo class="btn btn-quiet px-3 py-1.5 text-[13px]">${tr('undo')}</button>
      <button type="button" data-clear class="btn btn-quiet px-3 py-1.5 text-[13px]">${tr('clearAll')}</button>`;
    st.count = bar.querySelector('[data-count]');
    ctx.workspace.append(view, bar);

    const pos = (e: PointerEvent) => {
      const r = view.getBoundingClientRect();
      return { x: ((e.clientX - r.left) / r.width) * view.width, y: ((e.clientY - r.top) / r.height) * view.height };
    };
    let start: { x: number; y: number } | null = null;
    view.addEventListener('pointerdown', (e) => {
      view.setPointerCapture(e.pointerId);
      start = pos(e);
    });
    view.addEventListener('pointermove', (e) => {
      if (!start) return;
      const p = pos(e);
      st.drag = { x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) };
      redraw(ctx);
    });
    const end = () => {
      if (st.drag && st.drag.w > 4 && st.drag.h > 4) st.areas.push({ x: st.drag.x / k, y: st.drag.y / k, w: st.drag.w / k, h: st.drag.h / k });
      start = null;
      st.drag = null;
      redraw(ctx);
    };
    view.addEventListener('pointerup', end);
    view.addEventListener('pointercancel', end);
    bar.querySelector('[data-undo]')!.addEventListener('click', () => {
      st.areas.pop();
      redraw(ctx);
    });
    bar.querySelector('[data-clear]')!.addEventListener('click', () => {
      st.areas.length = 0;
      redraw(ctx);
    });
    redraw(ctx);
  },
  update: redraw,
  async run({ files, opts, state, progress }) {
    if (!state.areas?.length) throw new Error(tr('errNoAreas'));
    const f = files[0];
    const img = await loadImage(f);
    const { w, h } = dims(img);
    progress(0.3, tr('encoding'));
    const c = censor(drawTo(img, w, h), state.areas, opts, 1);
    const type = mimeFor(str(opts.format, 'keep'), f);
    const res = await encodeToTarget(c, { type, quality: 0.92 });
    return [{ name: `${baseName(f.name)}-censored.${extFor(type)}`, blob: res.blob, width: w, height: h, check: { ok: true, label: tr('areasN', { n: state.areas.length }) } }];
  },
};
export default engine;
