import { PDFPage } from 'pdf-lib';
import { Cropper, type Rect } from '../cropper';
import { openPdf, renderPage } from '../pdfjs';
import { loadPdf, pdfName, savePdf } from '../pdf';
import { str, type Ctx, type Engine } from './types';
import { tr, trn } from '../i18n-client';

/*
 * Crop PDF. Drag the box on a page preview; the crop is stored as fractions of the visible
 * page and written as a CropBox, so text and vectors stay sharp (nothing is re-rendered).
 */

/** Maps a crop box in view fractions (top-left origin, after rotation) to PDF user space. */
function toPdfBox(page: PDFPage, f: Rect) {
  const box = page.getCropBox();
  const rot = ((page.getRotation().angle % 360) + 360) % 360;
  const map = (u: number, v: number) => {
    if (rot === 90) return [box.x + v * box.width, box.y + u * box.height];
    if (rot === 180) return [box.x + (1 - u) * box.width, box.y + v * box.height];
    if (rot === 270) return [box.x + (1 - v) * box.width, box.y + (1 - u) * box.height];
    return [box.x + u * box.width, box.y + (1 - v) * box.height];
  };
  const [ax, ay] = map(f.x, f.y);
  const [bx, by] = map(f.x + f.w, f.y + f.h);
  return { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) };
}

async function show(ctx: Ctx) {
  const st = ctx.state;
  const keep: Rect | undefined = st.cropper?.getFraction();
  st.cropper?.destroy();
  const c = await renderPage(st.doc, st.page, 1.4);
  const url = await new Promise<string>((res) => c.toBlob((b) => res(URL.createObjectURL(b!)), 'image/jpeg', 0.85));
  if (st.url) URL.revokeObjectURL(st.url);
  st.url = url;
  st.cropper = new Cropper(st.stage, url, { initial: keep });
  st.label.textContent = tr('pageNofT', { n: st.page, t: st.doc.numPages });
  st.prev.disabled = st.page <= 1;
  st.next.disabled = st.page >= st.doc.numPages;
}

const engine: Engine = {
  async prepare(ctx) {
    const st = ctx.state;
    st.doc = await openPdf(await ctx.files[0].arrayBuffer());
    st.page = 1;
    const nav = document.createElement('div');
    nav.className = 'mb-3 flex items-center justify-center gap-2';
    nav.innerHTML = `<button type="button" data-prev class="btn btn-quiet px-3 py-1.5 text-[13px]">‹</button>
      <span data-label class="min-w-28 text-center text-[13px] text-muted"></span>
      <button type="button" data-next class="btn btn-quiet px-3 py-1.5 text-[13px]">›</button>`;
    st.stage = document.createElement('div');
    st.label = nav.querySelector('[data-label]');
    st.prev = nav.querySelector('[data-prev]');
    st.next = nav.querySelector('[data-next]');
    st.prev.onclick = () => {
      st.page--;
      show(ctx);
    };
    st.next.onclick = () => {
      st.page++;
      show(ctx);
    };
    ctx.workspace.append(nav, st.stage);
    st.cropper = { destroy() {}, getFraction: () => undefined };
    await show(ctx);
  },
  async run({ files, opts, state, progress }) {
    const f = files[0];
    const frac: Rect | undefined = state.cropper?.getFraction();
    if (!frac || (frac.x < 0.002 && frac.y < 0.002 && frac.w > 0.996 && frac.h > 0.996)) throw new Error(tr('errCropFull'));
    const doc = await loadPdf(f);
    const pages = doc.getPages();
    const only = str(opts.apply, 'all') === 'current' ? [state.page - 1] : pages.map((_, i) => i);
    only.forEach((i, k) => {
      progress(k / only.length, tr('addingPage', { i: k + 1, n: only.length }));
      const p = pages[i];
      const b = toPdfBox(p, frac);
      p.setCropBox(b.x, b.y, b.w, b.h);
      p.setTrimBox(b.x, b.y, b.w, b.h);
    });
    const blob = await savePdf(doc);
    return [{ name: pdfName(f.name, 'cropped'), blob, check: { ok: true, label: `${trn('pages', only.length)}, ${Math.round(frac.w * 100)}% x ${Math.round(frac.h * 100)}%` } }];
  },
};
export default engine;
