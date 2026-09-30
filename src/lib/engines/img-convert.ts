import { baseName, dims, drawTo, encodeToTarget, extFor, loadImage, mimeFor } from '../image';
import { num, str, type Engine, type Output } from './types';
import { tr } from '../i18n-client';

const engine: Engine = {
  async run({ files, opts, progress }) {
    const out: Output[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      progress(i / files.length, tr('converting', { name: f.name }));
      const img = await loadImage(f);
      const { w, h } = dims(img);
      const type = mimeFor(str(opts.format, 'jpeg'), f);
      const c = drawTo(img, w, h, { bg: type === 'image/jpeg' ? '#ffffff' : null });
      const res = await encodeToTarget(c, { type, quality: num(opts.quality, 92) / 100 });
      out.push({
        name: `${baseName(f.name)}.${extFor(type)}`,
        blob: res.blob,
        width: w,
        height: h,
        check: { ok: true, label: tr('metaRemoved', { fmt: extFor(type).toUpperCase(), w, h }) },
      });
    }
    return out;
  },
};
export default engine;
