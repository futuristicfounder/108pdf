import { baseName, drawTo, dims, encodeToTarget, formatBytes, KB, loadImage, padJpegExact, toBlob } from '../image';
import { bool, num, type Engine, type Output } from './types';
import { tr } from '../i18n-client';

/** Upscaling stops here so phones do not run out of canvas memory. */
const MAX_SIDE = 8000;
const MAX_PIXELS = 40_000_000;

/*
 * Makes a JPG exactly the requested size. Quality goes up first (max 100), then the
 * dimensions if the user allows it, and the last few bytes are filled with JPEG comment
 * segments that every viewer and portal ignores. Files already above the target are
 * compressed down to it instead, so the result is always exact.
 */
const engine: Engine = {
  async run({ files, opts, progress }) {
    const targetKB = num(opts.targetKB);
    if (!(targetKB >= 1)) throw new Error(tr('errTargetMin'));
    if (targetKB > 50 * 1024) throw new Error(tr('errTargetMax'));
    const target = Math.round(targetKB * KB);
    const enlarge = bool(opts.enlarge);
    const out: Output[] = [];

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      progress(i / files.length, tr('increasing', { name: f.name }));
      const img = await loadImage(f);
      const { w, h } = dims(img);
      let c = drawTo(img, w, h, { bg: '#ffffff' });
      let blob = await toBlob(c, 'image/jpeg', 1);
      let enlarged = false;

      if (enlarge && blob.size < target * 0.9) {
        // JPEG size grows roughly with pixel count, so scale by the square root of the gap.
        const byBytes = Math.sqrt((target * 0.9) / blob.size);
        const bySide = MAX_SIDE / Math.max(w, h);
        const byPixels = Math.sqrt(MAX_PIXELS / (w * h));
        const s = Math.min(byBytes, bySide, byPixels);
        if (s > 1.01) {
          c = drawTo(c, w * s, h * s);
          blob = await toBlob(c, 'image/jpeg', 1);
          enlarged = true;
        }
      }

      let scaled = false;
      let ow = c.width;
      let oh = c.height;
      if (blob.size > target - 4) {
        const res = await encodeToTarget(c, { type: 'image/jpeg', maxBytes: target });
        blob = res.blob;
        scaled = res.scaled;
        ow = res.width;
        oh = res.height;
      }

      const final = await padJpegExact(blob, target);
      const notes: string[] = [];
      if (f.size > target) notes.push(tr('wasLarger', { size: formatBytes(f.size) }));
      else notes.push(tr('increasedFrom', { size: formatBytes(f.size) }));
      if (scaled) notes.push(tr('scaledToFit', { w: ow, h: oh }));
      else if (enlarged) notes.push(tr('enlargedTo', { w: ow, h: oh }));

      out.push({
        name: `${baseName(f.name)}-${targetKB}kb.jpg`,
        blob: final,
        width: ow,
        height: oh,
        note: notes.join('. '),
        check: { ok: final.size === target, label: tr('exactSize', { kb: targetKB, bytes: target.toLocaleString() }) },
      });
    }
    return out;
  },
};
export default engine;
