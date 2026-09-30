import { PDFDocument } from 'pdf-lib';
import { formatBytes, KB, toBlob } from '../image';
import { loadPdf, pdfName, savePdf } from '../pdf';
import { num, str, type Engine } from './types';
import { findImages, shrinkImages } from '../pdf-shrink';
import { tr } from '../i18n-client';

/** (render scale, JPEG quality) from sharpest to smallest. Scale 1 = 72 DPI. */
const LADDER: [number, number][] = [
  [2.1, 0.8],
  [1.8, 0.72],
  [1.5, 0.66],
  [1.3, 0.6],
  [1.15, 0.55],
  [1.0, 0.5],
  [0.88, 0.45],
  [0.76, 0.4],
  [0.66, 0.36],
  [0.56, 0.32],
  [0.48, 0.28],
];
const LEVELS = { balanced: 3, strong: 6 } as const;

async function rasterise(bytes: ArrayBuffer, scale: number, q: number, onPage: (i: number, n: number) => void): Promise<Blob> {
  const { openPdf, renderPage, pageSize } = await import('../pdfjs');
  const doc = await openPdf(bytes);
  const out = await PDFDocument.create();
  for (let i = 1; i <= doc.numPages; i++) {
    onPage(i, doc.numPages);
    const size = await pageSize(doc, i);
    const c = await renderPage(doc, i, scale);
    const jpg = await toBlob(c, 'image/jpeg', q);
    const img = await out.embedJpg(await jpg.arrayBuffer());
    const page = out.addPage([size.w, size.h]);
    page.drawImage(img, { x: 0, y: 0, width: size.w, height: size.h });
    c.width = c.height = 0;
  }
  await doc.loadingTask.destroy();
  return savePdf(out);
}

/** Image-only passes (longest side px, JPEG quality), sharpest first. Text stays as text. */
const IMG_LADDER: [number, number][] = [
  [10000, 0.92],
  [3200, 0.86],
  [2400, 0.8],
  [2000, 0.72],
  [1700, 0.66],
  [1400, 0.6],
  [1200, 0.55],
  [1000, 0.5],
  [850, 0.45],
  [700, 0.4],
  [560, 0.36],
  [440, 0.32],
];
const IMG_LEVELS = { balanced: 5, strong: 8 } as const;

const engine: Engine = {
  async run({ files, opts, progress }) {
    const f = files[0];
    const bytes = await f.arrayBuffer();
    const maxKB = str(opts.mode, 'level') === 'target' ? num(opts.maxKB) : 0;
    const level = str(opts.level, 'balanced') as 'light' | 'balanced' | 'strong';

    progress(0.05, tr('optimising'));
    const doc = await loadPdf(bytes);
    const lossless = await savePdf(doc);
    const best0 = lossless.size < f.size ? lossless : f;

    const done = (blob: Blob, note?: string) => [
      {
        name: pdfName(f.name, maxKB ? `${maxKB >= 1024 ? `${maxKB / 1024}mb` : `${maxKB}kb`}` : 'compressed'),
        blob,
        note,
        check: maxKB
          ? { ok: blob.size <= maxKB * KB, label: blob.size <= maxKB * KB ? tr('under', { size: formatBytes(maxKB * KB) }) : tr('smallestReadable', { size: formatBytes(blob.size) }) }
          : { ok: blob.size < f.size, label: blob.size < f.size ? tr('smallerThan', { p: Math.round((1 - blob.size / f.size) * 100), size: formatBytes(f.size) }) : tr('alreadyOptimisedShort') },
      },
    ];

    // Pass 1: recompress the photos inside the PDF, keeping text and vectors as they are.
    const images = findImages(doc);
    const imgPass = async (step: number, from: number, to: number) => {
      const [side, q] = IMG_LADDER[step];
      const n = await shrinkImages(doc, images, side, q, (i, t) => progress(from + ((to - from) * i) / t, tr('compressingImage', { i, n: t })));
      return n ? savePdf(doc) : null;
    };

    if (!maxKB) {
      if (level === 'light' || !images.length) {
        if (level === 'strong' && !images.length) {
          // Nothing to recompress: only turning pages into pictures can shrink it further.
          const [s, q] = LADDER[LEVELS.strong];
          const r = await rasterise(bytes, s, q, (i, n) => progress(0.1 + (0.85 * i) / n, tr('compressingPage', { i, n })));
          if (r.size < best0.size * 0.9) return done(r, tr('pagesToImages'));
        }
        return done(best0, tr('textUnchanged'));
      }
      const r = await imgPass(IMG_LEVELS[level], 0.1, 0.95);
      return r && r.size < best0.size ? done(r, tr('imagesCompressed')) : done(best0, tr('structureSmaller'));
    }

    const cap = maxKB * 1000 * 0.98;
    if (best0.size <= cap) return done(best0, tr('reachedLossless'));

    let smallest: Blob = best0;
    // Binary search the image ladder for the sharpest step that fits.
    if (images.length) {
      let lo = 0;
      let hi = IMG_LADDER.length - 1;
      let best: Blob | null = null;
      let attempt = 0;
      while (lo <= hi) {
        const mid = Math.floor((lo + hi) / 2);
        attempt++;
        const r = await imgPass(mid, Math.min(0.9, 0.05 + attempt * 0.1), Math.min(0.95, 0.15 + attempt * 0.1));
        if (!r) break;
        if (r.size < smallest.size) smallest = r;
        if (r.size <= cap) {
          best = r;
          hi = mid - 1;
        } else lo = mid + 1;
      }
      if (best) return done(best, tr('imagesCompressed'));
    }

    // Still too big: render pages as pictures. Binary search the ladder for the sharpest step that fits.
    let lo = 0;
    let hi = LADDER.length - 1;
    let best: Blob | null = null;
    let attempt = 0;
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      attempt++;
      const [s, q] = LADDER[mid];
      const r = await rasterise(bytes, s, q, (i, n) => progress(Math.min(0.95, 0.08 + attempt * 0.2 * (i / n)), tr('pass', { a: attempt, i, n })));
      if (r.size < smallest.size) smallest = r;
      if (r.size <= cap) {
        best = r;
        hi = mid - 1;
      } else lo = mid + 1;
    }
    if (best) return done(best, tr('pagesToImages'));
    return done(smallest, tr('couldNotReachPdf'));
  },
};
export default engine;
