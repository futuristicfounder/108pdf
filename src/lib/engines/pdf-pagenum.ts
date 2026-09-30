import { StandardFonts, rgb } from 'pdf-lib';
import { loadPdf, pdfName, savePdf } from '../pdf';
import { num, str, type Engine } from './types';
import { tr } from '../i18n-client';

/** Standard PDF fonts only cover Latin text, so fall back to English words for other scripts. */
const LATIN = /^[\x20-\x7E\xA0-\xFF]*$/;
const EN_PAGE = { pageN: 'Page {n}', pageNofT: 'Page {n} of {t}' };
function pageWord(key: 'pageN' | 'pageNofT', vars: Record<string, number>) {
  const s = tr(key, vars);
  return LATIN.test(s) ? s : EN_PAGE[key].replace(/\{(\w+)\}/g, (_, k) => String(vars[k]));
}

const engine: Engine = {
  async run({ files, opts }) {
    const f = files[0];
    const doc = await loadPdf(f);
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const pos = str(opts.position, 'bottom-center');
    const fmt = str(opts.format, 'n');
    const start = Math.round(num(opts.start, 1));
    const size = Math.min(40, Math.max(6, num(opts.fontSize, 11)));
    const margin = 28;
    const pages = doc.getPages();
    const total = pages.length + start - 1;
    pages.forEach((page, i) => {
      const n = i + start;
      const text = fmt === 'page' ? pageWord('pageN', { n }) : fmt === 'page-of' ? pageWord('pageNofT', { n, t: total }) : fmt === 'slash' ? `${n} / ${total}` : String(n);
      const { width, height } = page.getSize();
      const tw = font.widthOfTextAtSize(text, size);
      const x = pos.endsWith('left') ? margin : pos.endsWith('right') ? width - margin - tw : (width - tw) / 2;
      const y = pos.startsWith('top') ? height - margin - size : margin;
      page.drawText(text, { x, y, size, font, color: rgb(0.2, 0.2, 0.22) });
    });
    return [{ name: pdfName(f.name, 'numbered'), blob: await savePdf(doc), check: { ok: true, label: tr('pagesNumbered', { n: pages.length }) } }];
  },
};
export default engine;
