import { toBlob } from '../image';
import { num, str, type Engine, type Output } from './types';
import { tr } from '../i18n-client';

const engine: Engine = {
  async run({ files, opts, progress }) {
    const { openPdf, renderPage } = await import('../pdfjs');
    const f = files[0];
    const doc = await openPdf(await f.arrayBuffer());
    const png = str(opts.format, 'jpeg') === 'png';
    const dpi = num(opts.dpi, 150);
    const base = f.name.replace(/\.pdf$/i, '');
    const out: Output[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      progress((i - 1) / doc.numPages, tr('renderingPage', { i, n: doc.numPages }));
      const c = await renderPage(doc, i, dpi / 72);
      const blob = await toBlob(c, png ? 'image/png' : 'image/jpeg', png ? undefined : num(opts.quality, 90) / 100);
      out.push({ name: `${base}-page-${i}.${png ? 'png' : 'jpg'}`, blob, width: c.width, height: c.height, check: { ok: true, label: `${c.width} x ${c.height} px` } });
      c.width = c.height = 0;
    }
    await doc.loadingTask.destroy();
    return out;
  },
};
export default engine;
