import { PDFDocument } from 'pdf-lib';
import { loadPdf, savePdf } from '../pdf';
import type { Engine } from './types';
import { tr } from '../i18n-client';

const engine: Engine = {
  async run({ files, progress }) {
    if (files.length < 2) throw new Error(tr('errTwoPdfs'));
    const out = await PDFDocument.create();
    let pages = 0;
    for (let i = 0; i < files.length; i++) {
      progress(i / files.length, tr('adding', { name: files[i].name }));
      const src = await loadPdf(files[i]);
      const copied = await out.copyPages(src, src.getPageIndices());
      copied.forEach((p) => out.addPage(p));
      pages += copied.length;
    }
    progress(0.95, tr('saving'));
    return [{ name: 'merged.pdf', blob: await savePdf(out), check: { ok: true, label: tr('filesPages', { f: files.length, p: pages }) } }];
  },
};
export default engine;
