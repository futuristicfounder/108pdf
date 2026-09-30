import { baseName, canvas, ctx2d, dims, encodeToTarget, extFor, loadImage, mimeFor } from '../image';
import { num, str, type Engine, type Output } from './types';
import { tr } from '../i18n-client';
import { rasteriseSvg, sniff } from '../decode';

async function raster(f: File, width: number) {
  const img = await loadImage(f);
  const { w, h } = dims(img);
  const W = Math.max(1, Math.round(width || w));
  return { img, W, H: Math.max(1, Math.round((W * h) / w)) };
}

/*
 * SVG to PNG/JPG/WebP at any width. The SVG's own size (width/height or viewBox) sets the
 * aspect; the markup is rewritten with explicit pixel dimensions so the browser rasterises it
 * sharply at the requested size instead of scaling a small bitmap.
 */

const engine: Engine = {
  async run({ files, opts, progress }) {
    const out: Output[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      progress(i / files.length, tr('converting', { name: f.name }));
      // Not an SVG? Draw whatever picture it is at the requested width instead.
      const { img, W, H } = (await sniff(f)) === 'svg' ? await rasteriseSvg(await f.text(), num(opts.width)) : await raster(f, num(opts.width));
      if (W * H > 60_000_000) throw new Error(tr('errTooLarge'));
      const type = mimeFor(str(opts.format, 'png'));
      const c = canvas(W, H);
      const x = ctx2d(c);
      const bg = str(opts.bg, 'transparent');
      if (type === 'image/jpeg' || bg !== 'transparent') {
        x.fillStyle = bg === 'transparent' ? '#ffffff' : bg;
        x.fillRect(0, 0, W, H);
      }
      x.drawImage(img, 0, 0, W, H);
      const res = await encodeToTarget(c, { type, quality: 0.95 });
      out.push({ name: `${baseName(f.name)}.${extFor(type)}`, blob: res.blob, width: W, height: H, check: { ok: true, label: `${W} x ${H} px, ${extFor(type).toUpperCase()}` } });
    }
    return out;
  },
};
export default engine;
