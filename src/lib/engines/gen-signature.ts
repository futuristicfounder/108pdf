import { canvas, ctx2d, toBlob } from '../image';
import { loadFonts } from '../fonts';
import { SIGNATURE_FONTS } from '../../data/fields';
import { num, str, type Ctx, type Engine } from './types';
import { tr } from '../i18n-client';

/*
 * Signature generator. Draw with finger, mouse or stylus, or type your name in a script font.
 * Strokes are kept as points and re-drawn at 3x for a sharp, tightly trimmed PNG.
 */

export type Pt = { x: number; y: number; t: number };
export const PAD_W = 720;
export const PAD_H = 260;
const OUT = 3;

export function drawStrokes(x: CanvasRenderingContext2D, strokes: Pt[][], pen: number, ink: string, k: number) {
  x.strokeStyle = ink;
  x.fillStyle = ink;
  x.lineCap = 'round';
  x.lineJoin = 'round';
  for (const s of strokes) {
    if (s.length === 1) {
      x.beginPath();
      x.arc(s[0].x * k, s[0].y * k, (pen * k) / 2, 0, Math.PI * 2);
      x.fill();
      continue;
    }
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1];
      const b = s[i];
      const v = Math.hypot(b.x - a.x, b.y - a.y) / Math.max(1, b.t - a.t);
      // Faster strokes are thinner, like ink from a real pen.
      x.lineWidth = Math.max(pen * 0.45, pen * (1.25 - Math.min(0.8, v * 0.35))) * k;
      const m = i < s.length - 1 ? { x: (b.x + s[i + 1].x) / 2, y: (b.y + s[i + 1].y) / 2 } : b;
      const p = i > 1 ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : a;
      x.beginPath();
      x.moveTo(p.x * k, p.y * k);
      x.quadraticCurveTo(b.x * k, b.y * k, m.x * k, m.y * k);
      x.stroke();
    }
  }
}

export function typed(name: string, font: string, ink: string, k: number) {
  const c = canvas(PAD_W * k, PAD_H * k);
  const x = ctx2d(c);
  let size = 120 * k;
  x.font = `${size}px "${font}"`;
  while (x.measureText(name).width > c.width * 0.9 && size > 20) {
    size *= 0.92;
    x.font = `${size}px "${font}"`;
  }
  x.fillStyle = ink;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(name, c.width / 2, c.height / 2);
  return c;
}

/** Crops to the ink with a small margin. */
export function trim(src: HTMLCanvasElement, pad: number) {
  const d = ctx2d(src).getImageData(0, 0, src.width, src.height).data;
  let x0 = src.width;
  let y0 = src.height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < src.height; y++)
    for (let x = 0; x < src.width; x++)
      if (d[(y * src.width + x) * 4 + 3] > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return null;
  x0 = Math.max(0, x0 - pad);
  y0 = Math.max(0, y0 - pad);
  x1 = Math.min(src.width - 1, x1 + pad);
  y1 = Math.min(src.height - 1, y1 + pad);
  const c = canvas(x1 - x0 + 1, y1 - y0 + 1);
  ctx2d(c).drawImage(src, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
  return c;
}

function render(ctx: Ctx) {
  const st = ctx.state;
  if (!st.pad) return;
  const o = ctx.opts;
  const mode = str(o.mode, 'draw');
  const pad: HTMLCanvasElement = st.pad;
  const x = ctx2d(pad);
  const dpr = st.dpr;
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.clearRect(0, 0, pad.width, pad.height);
  // Signing line
  x.strokeStyle = '#c7c7cc';
  x.lineWidth = dpr;
  x.setLineDash([6 * dpr, 6 * dpr]);
  x.beginPath();
  x.moveTo(40 * dpr, PAD_H * 0.72 * dpr);
  x.lineTo((PAD_W - 40) * dpr, PAD_H * 0.72 * dpr);
  x.stroke();
  x.setLineDash([]);
  if (mode === 'type') {
    const name = str(o.name).trim() || tr('sigSample');
    x.drawImage(typed(name, str(o.font, SIGNATURE_FONTS[0]), str(o.ink, '#1d1d1f'), dpr), 0, 0);
  } else drawStrokes(x, st.strokes, num(o.pen, 4), str(o.ink, '#1d1d1f'), dpr);
  st.bar.hidden = mode !== 'draw';
  pad.classList.toggle('cursor-crosshair', mode === 'draw');
}

const engine: Engine = {
  async prepare(ctx) {
    const st = ctx.state;
    st.strokes = [] as Pt[][];
    st.dpr = Math.min(3, window.devicePixelRatio || 1);
    const pad = canvas(PAD_W * st.dpr, PAD_H * st.dpr);
    pad.className = 'block h-auto w-full touch-none rounded-xl border border-hairline bg-white';
    pad.setAttribute('aria-label', tr('sigPad'));
    st.pad = pad;
    const bar = document.createElement('div');
    bar.className = 'mt-3 flex flex-wrap items-center gap-2';
    bar.innerHTML = `<span class="mr-auto text-[13px] text-muted">${tr('sigHint')}</span>
      <button type="button" data-undo class="btn btn-quiet px-3 py-1.5 text-[13px]">${tr('undo')}</button>
      <button type="button" data-clear class="btn btn-quiet px-3 py-1.5 text-[13px]">${tr('clearAll')}</button>`;
    st.bar = bar;
    ctx.workspace.append(pad, bar);

    let cur: Pt[] | null = null;
    const pos = (e: PointerEvent): Pt => {
      const r = pad.getBoundingClientRect();
      return { x: ((e.clientX - r.left) / r.width) * PAD_W, y: ((e.clientY - r.top) / r.height) * PAD_H, t: e.timeStamp };
    };
    pad.addEventListener('pointerdown', (e) => {
      if (str(ctx.opts.mode, 'draw') !== 'draw') return;
      pad.setPointerCapture(e.pointerId);
      cur = [pos(e)];
      st.strokes.push(cur);
      render(ctx);
    });
    pad.addEventListener('pointermove', (e) => {
      if (!cur) return;
      const co: PointerEvent[] | undefined = (e as any).getCoalescedEvents?.();
      const evs = co?.length ? co : [e];
      for (const ev of evs) cur.push(pos(ev));
      render(ctx);
    });
    const end = () => (cur = null);
    pad.addEventListener('pointerup', end);
    pad.addEventListener('pointercancel', end);
    bar.querySelector('[data-undo]')!.addEventListener('click', () => {
      st.strokes.pop();
      render(ctx);
    });
    bar.querySelector('[data-clear]')!.addEventListener('click', () => {
      st.strokes.length = 0;
      render(ctx);
    });
    render(ctx);
    loadFonts(SIGNATURE_FONTS).then(() => render(ctx));
  },
  update: render,
  async run({ opts, state, progress }) {
    const mode = str(opts.mode, 'draw');
    const ink = str(opts.ink, '#1d1d1f');
    let c: HTMLCanvasElement;
    if (mode === 'type') {
      const name = str(opts.name).trim();
      if (!name) throw new Error(tr('errNoName'));
      await loadFonts([str(opts.font, SIGNATURE_FONTS[0])], name);
      c = typed(name, str(opts.font, SIGNATURE_FONTS[0]), ink, OUT);
    } else {
      if (!state.strokes?.length) throw new Error(tr('errNoSignature'));
      c = canvas(PAD_W * OUT, PAD_H * OUT);
      drawStrokes(ctx2d(c), state.strokes, num(opts.pen, 4), ink, OUT);
    }
    progress(0.6, tr('encoding'));
    const t = trim(c, 12 * OUT);
    if (!t) throw new Error(tr('errNoSignature'));
    const bg = str(opts.bg, 'transparent');
    let outC = t;
    if (bg !== 'transparent') {
      outC = canvas(t.width, t.height);
      const x = ctx2d(outC);
      x.fillStyle = bg;
      x.fillRect(0, 0, t.width, t.height);
      x.drawImage(t, 0, 0);
    }
    const type = bg === 'transparent' ? 'image/png' : 'image/jpeg';
    const blob = await toBlob(outC, type, 0.95);
    return [{ name: `signature.${type === 'image/png' ? 'png' : 'jpg'}`, blob, width: outC.width, height: outC.height, check: { ok: true, label: `${outC.width} x ${outC.height} px${bg === 'transparent' ? `, ${tr('transparentPng')}` : ''}` } }];
  },
};
export default engine;
