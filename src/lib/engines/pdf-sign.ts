import { openPdf } from '../pdfjs';
import { pdfName } from '../pdf';
import { canvas, ctx2d, loadImage, dims, toBlob } from '../image';
import { loadFonts } from '../fonts';
import { SIGNATURE_FONTS } from '../../data/fields';
import { drawStrokes, typed, trim, PAD_W, PAD_H, type Pt } from './gen-signature';
import { Editor, write } from './pdf-edit';
import { bool, num, str, type Ctx, type Engine } from './types';
import { tr, trn } from '../i18n-client';

/*
 * Sign PDF. Left: the PDF pages, where placed signatures can be dragged and resized.
 * Right: a signature maker (draw, type or upload) and a "Place on page" button.
 * Saving stamps the signature images into the original PDF with pdf-lib.
 */

const K = 3;

/** Makes near-white paper transparent so a photographed signature sits cleanly on the page. */
function clearPaper(c: HTMLCanvasElement) {
  const x = ctx2d(c);
  const im = x.getImageData(0, 0, c.width, c.height);
  const d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    // Smooth ramp keeps anti-aliased pen edges instead of a jagged cut-out.
    if (l > 200) d[i + 3] = Math.round(d[i + 3] * Math.max(0, (235 - l) / 35));
  }
  x.putImageData(im, 0, 0);
  return c;
}

/** The current signature as a trimmed canvas, or null when there is nothing to place. */
async function signature(ctx: Ctx): Promise<HTMLCanvasElement | null> {
  const o = ctx.opts;
  const st = ctx.state;
  const mode = str(o.mode, 'draw');
  const ink = str(o.ink, '#1d1d1f');
  if (mode === 'type') {
    const name = str(o.name).trim();
    if (!name) return null;
    const font = str(o.font, SIGNATURE_FONTS[0]);
    await loadFonts([font], name);
    return trim(typed(name, font, ink, K), 6 * K);
  }
  if (mode === 'upload') {
    if (!st.upload) return null;
    const { w, h } = dims(st.upload);
    const s = Math.min(1, 1600 / Math.max(w, h));
    const c = canvas(w * s, h * s);
    ctx2d(c).drawImage(st.upload, 0, 0, c.width, c.height);
    return bool(o.clean) ? trim(clearPaper(c), 4) ?? c : c;
  }
  if (!st.strokes.length) return null;
  const c = canvas(PAD_W * K, PAD_H * K);
  drawStrokes(ctx2d(c), st.strokes, num(o.pen, 4), ink, K);
  return trim(c, 6 * K);
}

function renderPad(ctx: Ctx) {
  const st = ctx.state;
  if (!st.pad) return;
  const o = ctx.opts;
  const mode = str(o.mode, 'draw');
  const pad: HTMLCanvasElement = st.pad;
  const x = ctx2d(pad);
  const dpr = st.dpr;
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.clearRect(0, 0, pad.width, pad.height);
  x.strokeStyle = '#c7c7cc';
  x.lineWidth = dpr;
  x.setLineDash([6 * dpr, 6 * dpr]);
  x.beginPath();
  x.moveTo(40 * dpr, PAD_H * 0.72 * dpr);
  x.lineTo((PAD_W - 40) * dpr, PAD_H * 0.72 * dpr);
  x.stroke();
  x.setLineDash([]);
  if (mode === 'type') {
    x.drawImage(typed(str(o.name).trim() || tr('sigSample'), str(o.font, SIGNATURE_FONTS[0]), str(o.ink, '#1d1d1f'), dpr), 0, 0);
  } else if (mode === 'upload') {
    if (st.upload) {
      const { w, h } = dims(st.upload);
      const s = Math.min((pad.width * 0.9) / w, (pad.height * 0.9) / h);
      x.drawImage(st.upload, (pad.width - w * s) / 2, (pad.height - h * s) / 2, w * s, h * s);
    }
  } else drawStrokes(x, st.strokes, num(o.pen, 4), str(o.ink, '#1d1d1f'), dpr);
  st.drawBar.hidden = mode !== 'draw';
  st.uploadBar.hidden = mode !== 'upload';
  pad.classList.toggle('cursor-crosshair', mode === 'draw');
  pad.classList.toggle('cursor-pointer', mode === 'upload');
}

function buildPanel(ctx: Ctx, ed: Editor) {
  const st = ctx.state;
  st.strokes = [] as Pt[][];
  st.dpr = Math.min(3, window.devicePixelRatio || 1);
  const box = document.createElement('div');
  box.className = 'grid gap-3 rounded-pearl border border-hairline p-3';
  const pad = canvas(PAD_W * st.dpr, PAD_H * st.dpr);
  pad.className = 'block h-auto w-full touch-none rounded-lg border border-hairline bg-white';
  pad.setAttribute('aria-label', tr('sigPad'));
  st.pad = pad;
  const drawBar = document.createElement('div');
  drawBar.className = 'flex flex-wrap gap-2';
  drawBar.innerHTML = `<button type="button" data-undo class="btn btn-quiet px-3 py-1.5 text-[13px]">${tr('undo')}</button>
    <button type="button" data-clear class="btn btn-quiet px-3 py-1.5 text-[13px]">${tr('clearAll')}</button>`;
  const uploadBar = document.createElement('label');
  uploadBar.className = 'btn btn-quiet cursor-pointer px-3 py-1.5 text-[13px]';
  uploadBar.innerHTML = `${tr('sigUpload')}<input type="file" accept="image/*,.heic,.heif,.tif,.tiff,.svg" class="sr-only">`;
  st.drawBar = drawBar;
  st.uploadBar = uploadBar;
  const pages = Array.from({ length: ed.pageCount }, (_, i) => `<option value="${i + 1}">${tr('pageN', { n: i + 1 })}</option>`).join('');
  const place = document.createElement('div');
  place.className = 'grid grid-cols-[1fr_auto] gap-2';
  place.innerHTML = `<select data-page class="field-input" aria-label="${tr('sigPage')}">${pages}</select>
    <button type="button" data-place class="btn btn-ghost">${tr('sigPlace')}</button>`;
  const hint = document.createElement('p');
  hint.className = 'text-[12px] text-muted';
  hint.textContent = tr('sigPlaceHint');
  box.append(pad, drawBar, uploadBar, place, hint);
  ctx.panel.append(box);

  let cur: Pt[] | null = null;
  const pos = (e: PointerEvent): Pt => {
    const r = pad.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * PAD_W, y: ((e.clientY - r.top) / r.height) * PAD_H, t: e.timeStamp };
  };
  pad.addEventListener('pointerdown', (e) => {
    const mode = str(ctx.opts.mode, 'draw');
    if (mode === 'upload') return uploadBar.querySelector('input')!.click();
    if (mode !== 'draw') return;
    pad.setPointerCapture(e.pointerId);
    cur = [pos(e)];
    st.strokes.push(cur);
    renderPad(ctx);
  });
  pad.addEventListener('pointermove', (e) => {
    if (!cur) return;
    const co: PointerEvent[] | undefined = (e as any).getCoalescedEvents?.();
    for (const ev of co?.length ? co : [e]) cur.push(pos(ev));
    renderPad(ctx);
  });
  const end = () => (cur = null);
  pad.addEventListener('pointerup', end);
  pad.addEventListener('pointercancel', end);
  drawBar.querySelector('[data-undo]')!.addEventListener('click', () => (st.strokes.pop(), renderPad(ctx)));
  drawBar.querySelector('[data-clear]')!.addEventListener('click', () => ((st.strokes.length = 0), renderPad(ctx)));
  uploadBar.querySelector('input')!.addEventListener('change', async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    st.upload = await loadImage(f);
    renderPad(ctx);
  });
  const sel = place.querySelector<HTMLSelectElement>('[data-page]')!;
  // Follow the page the user is looking at, so "Place" lands where they expect.
  const follow = () => (sel.value = String(ed.visiblePage()));
  window.addEventListener('scroll', follow, { passive: true });
  st.unfollow = () => window.removeEventListener('scroll', follow);
  place.querySelector('[data-place]')!.addEventListener('click', async () => {
    const c = await signature(ctx);
    const err = document.querySelector<HTMLElement>('#tool-app [data-error]');
    if (!c) {
      if (err) {
        err.hidden = false;
        err.querySelector('[data-error-text]')!.textContent = tr(str(ctx.opts.mode, 'draw') === 'type' ? 'errNoName' : str(ctx.opts.mode) === 'upload' ? 'errNoSigImage' : 'errNoSignature');
      }
      return;
    }
    if (err) err.hidden = true;
    await ed.addImage(Number(sel.value), await toBlob(c, 'image/png'), 0.28);
  });
  renderPad(ctx);
  loadFonts(SIGNATURE_FONTS).then(() => renderPad(ctx));
}

const engine: Engine = {
  async prepare(ctx) {
    ctx.state.editor?.destroy();
    const doc = await openPdf(await ctx.files[0].arrayBuffer());
    const ed = new Editor(ctx, doc, ['select']);
    ctx.state.editor = ed;
    ctx.state.cropper = {
      destroy: () => {
        ed.destroy();
        ctx.state.unfollow?.();
      },
    };
    await ed.mount();
    buildPanel(ctx, ed);
  },
  update: renderPad,
  async run({ files, state, progress }) {
    const ed: Editor = state.editor;
    const items = ed.items.filter((i) => i.type === 'image');
    if (!items.length) throw new Error(tr('errPlaceSig'));
    const blob = await write(files[0], items, progress);
    return [{ name: pdfName(files[0].name, 'signed'), blob, check: { ok: true, label: trn('signatures', items.length) } }];
  },
};
export default engine;
