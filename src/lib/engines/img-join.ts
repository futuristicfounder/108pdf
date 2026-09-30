import { canvas, ctx2d, dims, encodeToTarget, KB, loadImage, maxBytesFor, resample } from '../image';
import { num, str, type Engine } from './types';
import { tr } from '../i18n-client';

const engine: Engine = {
  async run({ files, opts, progress }) {
    if (files.length < 2) throw new Error(tr('errTwoImages'));
    const vertical = str(opts.direction, 'vertical') === 'vertical';
    const gap = Math.max(0, num(opts.gap, 0));
    const maxKB = num(opts.maxKB);
    progress(0.1, tr('readingImages'));
    const imgs = await Promise.all(files.map(loadImage));
    const sizes = imgs.map(dims);
    // Match widths (stacked) or heights (side by side) to the largest, capped for sanity.
    const side = Math.min(2400, Math.max(...sizes.map((s) => (vertical ? s.w : s.h))));
    const scaled = imgs.map((img, i) => {
      const s = sizes[i];
      const f = side / (vertical ? s.w : s.h);
      return resample(img, s.w * f, s.h * f, '#fff');
    });
    const W = vertical ? side : scaled.reduce((a, c) => a + c.width, 0) + gap * (scaled.length - 1);
    const H = vertical ? scaled.reduce((a, c) => a + c.height, 0) + gap * (scaled.length - 1) : side;
    const c = canvas(W, H);
    const x = ctx2d(c);
    x.fillStyle = '#ffffff';
    x.fillRect(0, 0, W, H);
    let at = 0;
    for (const s of scaled) {
      x.drawImage(s, vertical ? 0 : at, vertical ? at : 0);
      at += (vertical ? s.height : s.width) + gap;
    }
    progress(0.7, tr('encoding'));
    const res = await encodeToTarget(c, { type: 'image/jpeg', maxBytes: maxKB ? maxBytesFor(maxKB) : undefined, quality: 0.9 });
    return [
      {
        name: 'joined.jpg',
        blob: res.blob,
        width: res.width,
        height: res.height,
        check: maxKB ? { ok: res.blob.size <= maxKB * KB, label: `${res.width} x ${res.height} px, ${tr('underKb', { n: maxKB })}` } : { ok: true, label: `${res.width} x ${res.height} px` },
      },
    ];
  },
};
export default engine;
