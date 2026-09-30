import { PDFDocument } from 'pdf-lib';
import { ctx2d, dims, drawTo, encodeToTarget, formatBytes, KB, loadImage, resample } from '../image';
import { savePdf } from '../pdf';
import { num, str, type Engine } from './types';
import { tr, trn } from '../i18n-client';

/**
 * Scanner look for phone photos of documents: stretches levels so paper turns white and ink
 * dark, optionally in grayscale or pure black and white.
 */
export function enhanceDoc(c: HTMLCanvasElement, mode: string) {
  if (mode === 'none') return c;
  const x = ctx2d(c);
  const id = x.getImageData(0, 0, c.width, c.height);
  const d = id.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) hist[(d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0]++;
  const total = d.length / 4;
  const pct = (p: number) => {
    let acc = 0;
    for (let v = 0; v < 256; v++) if ((acc += hist[v]) >= total * p) return v;
    return 255;
  };
  const lo = pct(0.02);
  const hi = Math.max(lo + 20, pct(0.6)); // most of a page is paper: treat the median-bright part as white
  const k = 255 / (hi - lo);
  const map = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) map[v] = Math.pow(Math.min(1, Math.max(0, (v - lo) * k) / 255), 1.25) * 255;
  for (let i = 0; i < d.length; i += 4) {
    if (mode === 'color') {
      d[i] = map[d[i]];
      d[i + 1] = map[d[i + 1]];
      d[i + 2] = map[d[i + 2]];
    } else {
      const g = map[(d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0];
      const v = mode === 'bw' ? (g > 150 ? 255 : 0) : g;
      d[i] = d[i + 1] = d[i + 2] = v;
    }
  }
  x.putImageData(id, 0, 0);
  return c;
}

const SIZES = { a4: [595.28, 841.89], letter: [612, 792] } as const;
const MAX_SIDE = 2480; // A4 at 300 DPI

const engine: Engine = {
  async run({ files, opts, progress }) {
    const pageSize = str(opts.pageSize, 'a4') as 'a4' | 'letter' | 'fit';
    const margin = pageSize === 'fit' ? 0 : str(opts.margin, 'small') === 'none' ? 0 : 24;
    const maxKB = num(opts.maxKB);

    progress(0.05, tr('readingImages'));
    const canvases: HTMLCanvasElement[] = [];
    for (const f of files) {
      const img = await loadImage(f);
      const { w, h } = dims(img);
      const s = Math.min(1, MAX_SIDE / Math.max(w, h));
      canvases.push(enhanceDoc(s < 1 ? resample(img, w * s, h * s, '#fff') : drawTo(img, w, h, { bg: '#fff' }), str(opts.enhance, 'none')));
    }

    const build = async (budget?: number) => {
      const doc = await PDFDocument.create();
      for (let i = 0; i < canvases.length; i++) {
        progress(0.1 + (0.8 * i) / canvases.length, tr('addingPage', { i: i + 1, n: canvases.length }));
        const c = canvases[i];
        const enc = await encodeToTarget(c, { type: 'image/jpeg', quality: 0.9, maxBytes: budget });
        const img = await doc.embedJpg(await enc.blob.arrayBuffer());
        let pw: number, ph: number;
        if (pageSize === 'fit') {
          pw = c.width * 0.75;
          ph = c.height * 0.75;
        } else {
          const [a, b] = SIZES[pageSize];
          [pw, ph] = c.width > c.height ? [b, a] : [a, b];
        }
        const page = doc.addPage([pw, ph]);
        const s = Math.min((pw - margin * 2) / c.width, (ph - margin * 2) / c.height);
        const dw = c.width * s;
        const dh = c.height * s;
        page.drawImage(img, { x: (pw - dw) / 2, y: (ph - dh) / 2, width: dw, height: dh });
      }
      return savePdf(doc);
    };

    let blob: Blob;
    if (!maxKB) blob = await build();
    else {
      const cap = maxKB * 1000 * 0.98;
      let per = (cap - 2000) / canvases.length;
      blob = await build(per);
      for (let tries = 0; blob.size > cap && tries < 4; tries++) {
        per *= (cap / blob.size) * 0.95;
        blob = await build(per);
      }
    }
    return [
      {
        name: files.length === 1 ? files[0].name.replace(/\.[^.]+$/, '') + '.pdf' : str(opts.enhance, 'none') !== 'none' ? 'scan.pdf' : 'images.pdf',
        blob,
        check: maxKB
          ? { ok: blob.size <= maxKB * KB, label: blob.size <= maxKB * KB ? `${trn('pages', files.length)}, ${tr('under', { size: formatBytes(maxKB * KB) })}` : tr('couldOnlyReach', { size: formatBytes(blob.size) }) }
          : { ok: true, label: trn('pages', files.length) },
      },
    ];
  },
};
export default engine;
