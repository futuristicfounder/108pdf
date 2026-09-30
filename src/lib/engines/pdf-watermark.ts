import { StandardFonts, degrees, rgb } from 'pdf-lib';
import { loadPdf, pdfName, savePdf } from '../pdf';
import { bool, num, str, type Engine } from './types';
import { tr } from '../i18n-client';

const engine: Engine = {
  async run({ files, opts }) {
    const f = files[0];
    const text = str(opts.text).trim();
    if (!text) throw new Error(tr('errWmEmpty'));
    if (/[^\x20-\x7E -ÿ]/.test(text)) throw new Error(tr('errWmChars'));
    const doc = await loadPdf(f);
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    const size = Math.min(160, Math.max(8, num(opts.fontSize, 48)));
    const opacity = Math.min(1, Math.max(0.05, num(opts.opacity, 20) / 100));
    const angle = num(opts.angle, 45);
    const tiled = bool(opts.tiled);
    const color = rgb(0.45, 0.45, 0.47);
    const tw = font.widthOfTextAtSize(text, size);
    const rad = (angle * Math.PI) / 180;

    const stamp = (page: ReturnType<typeof doc.getPages>[number], cx: number, cy: number) => {
      // drawText rotates around the text origin, so offset the origin to centre the text on (cx, cy)
      const x = cx - (Math.cos(rad) * tw) / 2 + (Math.sin(rad) * size) / 3;
      const y = cy - (Math.sin(rad) * tw) / 2 - (Math.cos(rad) * size) / 3;
      page.drawText(text, { x, y, size, font, color, opacity, rotate: degrees(angle) });
    };

    for (const page of doc.getPages()) {
      const { width, height } = page.getSize();
      if (!tiled) stamp(page, width / 2, height / 2);
      else {
        const stepX = tw * 0.9 + size * 2;
        const stepY = size * 4;
        for (let y = -height; y < height * 2; y += stepY)
          for (let x = -width; x < width * 2; x += stepX) stamp(page, x + ((y / stepY) % 2) * (stepX / 2), y);
      }
    }
    return [{ name: pdfName(f.name, 'watermarked'), blob: await savePdf(doc), check: { ok: true, label: tr('pagesStamped', { n: doc.getPageCount() }) } }];
  },
};
export default engine;
