import { PDFDocument } from 'pdf-lib';
import { loadPdf, parseRanges, pdfName, savePdf } from '../pdf';
import { mountPageGrid, toRanges, type PageGrid } from '../page-grid';
import { str, type Ctx, type Engine, type Output } from './types';
import { tr, trn } from '../i18n-client';

/*
 * Split PDF / Extract pages. Pages show as tickable thumbnails; the ranges field and the
 * ticks stay in sync, so users can click pages or type "1-3, 5".
 */

function rangesInput() {
  return document.querySelector<HTMLInputElement>('#tool-options [name="ranges"]');
}

/** Groups of pages the current options produce, or null when the ranges text is invalid. */
function jobs(opts: Ctx['opts'], count: number): number[][] | null {
  const mode = str(opts.splitMode, 'ranges');
  let groups: number[][];
  try {
    groups = parseRanges(str(opts.ranges), count);
  } catch {
    return null;
  }
  if (mode === 'extract') return [[...new Set(groups.flat())]];
  if (mode === 'each') return [...new Set(groups.flat())].sort((a, b) => a - b).map((i) => [i]);
  return groups;
}

function badges(ctx: Ctx) {
  const grid: PageGrid | undefined = ctx.state.grid;
  if (!grid) return;
  const js = jobs(ctx.opts, grid.count) ?? [];
  const part = new Map<number, number>();
  js.forEach((g, n) => g.forEach((i) => part.has(i) || part.set(i, n + 1)));
  grid.setBadges((i) => (js.length > 1 && part.has(i) ? tr('partN', { n: part.get(i)! }) : ''));
}

const engine: Engine = {
  async prepare(ctx) {
    const f = ctx.files[0];
    const count = (await loadPdf(f)).getPageCount();
    const first = jobs(ctx.opts, count);
    const initial = first ? first.flat() : Array.from({ length: count }, (_, i) => i);
    const grid = await mountPageGrid(ctx.workspace, f, initial, (sel) => {
      const inp = rangesInput();
      if (!inp) return;
      inp.value = toRanges(sel);
      ctx.opts.ranges = inp.value;
      badges(ctx);
    });
    ctx.state.grid = grid;
    ctx.state.cropper = { destroy: () => grid.destroy() };
    const inp = rangesInput();
    if (inp && !first) inp.value = toRanges(initial);
    ctx.opts.ranges = inp?.value ?? '';
    badges(ctx);
  },
  update(ctx) {
    const grid: PageGrid | undefined = ctx.state.grid;
    if (!grid) return;
    const js = jobs(ctx.opts, grid.count);
    if (js) grid.select(js.flat());
    badges(ctx);
  },
  async run({ files, opts, progress }) {
    const f = files[0];
    const src = await loadPdf(f);
    const count = src.getPageCount();
    const mode = str(opts.splitMode, 'ranges');
    if (!str(opts.ranges).trim()) throw new Error(tr('errNoSelection'));
    parseRanges(str(opts.ranges), count); // throws a readable error for bad input
    const list = jobs(opts, count)!;
    const out: Output[] = [];
    for (let i = 0; i < list.length; i++) {
      progress(i / list.length, tr('creatingPart', { i: i + 1, n: list.length }));
      const doc = await PDFDocument.create();
      const pages = await doc.copyPages(src, list[i]);
      pages.forEach((p) => doc.addPage(p));
      const g = list[i];
      const label = g.length === 1 ? `page-${g[0] + 1}` : `pages-${g[0] + 1}-${g[g.length - 1] + 1}`;
      out.push({
        name: pdfName(f.name, mode === 'extract' ? 'extracted' : label),
        blob: await savePdf(doc),
        check: { ok: true, label: trn('pages', g.length) },
      });
    }
    return out;
  },
};
export default engine;
