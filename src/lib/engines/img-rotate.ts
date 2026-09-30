import { baseName, canvas, ctx2d, dims, encodeToTarget, extFor, loadImage, mimeFor } from '../image';
import { bool, num, type Engine, type Output } from './types';
import { tr } from '../i18n-client';

const engine: Engine = {
  previewTransform: (o) => `rotate(${num(o.rotate, 90)}deg) scale(${bool(o.flipH) ? -1 : 1}, ${bool(o.flipV) ? -1 : 1})`,
  async run({ files, opts, progress }) {
    const deg = ((num(opts.rotate, 90) % 360) + 360) % 360;
    const fh = bool(opts.flipH);
    const fv = bool(opts.flipV);
    const out: Output[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      progress(i / files.length, tr('rotating', { name: f.name }));
      const img = await loadImage(f);
      const { w, h } = dims(img);
      const swap = deg === 90 || deg === 270;
      const c = canvas(swap ? h : w, swap ? w : h);
      const x = ctx2d(c);
      const type = mimeFor('keep', f);
      if (type === 'image/jpeg') {
        x.fillStyle = '#fff';
        x.fillRect(0, 0, c.width, c.height);
      }
      x.translate(c.width / 2, c.height / 2);
      x.rotate((deg * Math.PI) / 180);
      x.scale(fh ? -1 : 1, fv ? -1 : 1);
      x.drawImage(img, -w / 2, -h / 2);
      const res = await encodeToTarget(c, { type, quality: 0.92 });
      out.push({ name: `${baseName(f.name)}-rotated.${extFor(type)}`, blob: res.blob, width: c.width, height: c.height });
    }
    return out;
  },
};
export default engine;
