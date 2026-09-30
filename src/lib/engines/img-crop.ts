import { Cropper } from '../cropper';
import { baseName, canvas, ctx2d, encodeToTarget, extFor, loadImage, mimeFor } from '../image';
import { num, str, type Engine } from './types';
import { tr } from '../i18n-client';

const aspectOf = (v: unknown): number | null => {
  const s = String(v ?? 'free');
  if (s === 'free') return null;
  const [a, b] = s.split(':').map(Number);
  return a > 0 && b > 0 ? a / b : null;
};

const engine: Engine = {
  prepare(ctx) {
    ctx.state.cropper?.destroy();
    if (ctx.state.url) URL.revokeObjectURL(ctx.state.url);
    ctx.state.url = URL.createObjectURL(ctx.files[0]);
    const circle = str(ctx.opts.shape) === 'circle';
    ctx.state.circle = circle;
    ctx.state.cropper = new Cropper(ctx.workspace, ctx.state.url, { aspect: circle ? 1 : aspectOf(ctx.opts.aspect), circle });
  },
  update(ctx) {
    const circle = str(ctx.opts.shape) === 'circle';
    if (circle !== ctx.state.circle) {
      ctx.workspace.innerHTML = '';
      engine.prepare!(ctx);
      return;
    }
    ctx.state.cropper?.setAspect(circle ? 1 : aspectOf(ctx.opts.aspect));
  },
  async run({ files, opts, state }) {
    const f = files[0];
    const img = await loadImage(f);
    const r = state.cropper.getRect();
    const circle = str(opts.shape) === 'circle';
    const type = circle ? 'image/png' : mimeFor(str(opts.format, 'keep'), f);
    const c = canvas(r.w, r.h);
    const x = ctx2d(c);
    if (type === 'image/jpeg') {
      x.fillStyle = '#fff';
      x.fillRect(0, 0, r.w, r.h);
    }
    if (circle) {
      x.beginPath();
      x.ellipse(r.w / 2, r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2);
      x.clip();
    }
    x.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
    const res = await encodeToTarget(c, { type, quality: num(opts.quality, 92) / 100 });
    return [
      {
        name: `${baseName(f.name)}-cropped.${extFor(type)}`,
        blob: res.blob,
        width: r.w,
        height: r.h,
        check: { ok: true, label: `${r.w} x ${r.h} px${circle ? `, ${tr('transparentPng')}` : ''}` },
      },
    ];
  },
};
export default engine;
