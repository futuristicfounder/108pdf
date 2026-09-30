import { baseName, drawTo, encodeToTarget, extFor, formatBytes, KB, loadImage, dims, maxBytesFor, mimeFor, minBytesFor } from '../image';
import { num, str, type Engine, type Output } from './types';
import { tr, trn } from '../i18n-client';
import { quantizePng } from '../png-quant';

const engine: Engine = {
  async run({ files, opts, progress }) {
    const maxKB = num(opts.maxKB);
    const minKB = num(opts.minKB);
    const targetMode = str(opts.mode, maxKB ? 'target' : 'quality') === 'target' && maxKB > 0;
    const out: Output[] = [];

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      progress(i / files.length, tr('compressing', { name: f.name }));
      const img = await loadImage(f);
      const { w, h } = dims(img);
      // KB targets need a lossy format; PNG cannot be tuned by quality.
      let type = mimeFor(str(opts.format, 'keep'), f);
      if (targetMode && type === 'image/png') type = 'image/jpeg';
      const c = drawTo(img, w, h, { bg: type === 'image/jpeg' ? '#ffffff' : null });

      const res = await encodeToTarget(c, {
        type,
        maxBytes: targetMode ? maxBytesFor(maxKB) : undefined,
        minBytes: targetMode ? minBytesFor(minKB) : 0,
        quality: targetMode ? undefined : num(opts.quality, 75) / 100,
      });

      let blob = res.blob;
      let note = res.scaled ? tr('scaledToFit', { w: res.width, h: res.height }) : undefined;
      // PNG is lossless, so quality alone changes nothing: reduce it to a palette like TinyPNG.
      const q = num(opts.quality, 75);
      if (!targetMode && type === 'image/png' && q < 95) {
        const small = await quantizePng(c, q >= 60 ? 256 : q >= 40 ? 128 : 64);
        if (small.size < blob.size) {
          blob = small;
          note = tr('pngColours', { n: q >= 60 ? 256 : q >= 40 ? 128 : 64 });
        }
      }
      if (!targetMode && blob.size >= f.size && f.type === type) {
        blob = f;
        note = tr('alreadyOptimised');
      }
      if (res.padded) note = tr('padded');

      const suffix = targetMode ? `${maxKB}kb` : 'compressed';
      out.push({
        name: `${baseName(f.name)}-${suffix}.${extFor(type)}`,
        blob,
        width: res.width,
        height: res.height,
        note,
        check: targetMode
          ? {
              ok: blob.size <= maxKB * KB && blob.size >= minKB * KB,
              label: minKB ? tr('within', { min: minKB, max: maxKB }) : tr('under', { size: `${maxKB} KB` }),
            }
          : { ok: blob.size < f.size, label: tr('smallerThan', { p: Math.max(0, Math.round((1 - blob.size / f.size) * 100)), size: formatBytes(f.size) }) },
      });
    }
    return out;
  },
};
export default engine;
