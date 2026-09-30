import { degrees } from 'pdf-lib';
import { loadPdf, pdfName, savePdf } from '../pdf';
import { num, type Engine } from './types';
import { tr } from '../i18n-client';

const engine: Engine = {
  previewTransform: (o) => `rotate(${num(o.rotate, 90)}deg)`,
  async run({ files, opts }) {
    const f = files[0];
    const doc = await loadPdf(f);
    const add = num(opts.rotate, 90);
    for (const p of doc.getPages()) p.setRotation(degrees((((p.getRotation().angle + add) % 360) + 360) % 360));
    return [{ name: pdfName(f.name, 'rotated'), blob: await savePdf(doc), check: { ok: true, label: tr('pagesRotated', { n: doc.getPageCount(), d: add }) } }];
  },
};
export default engine;
