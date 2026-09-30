import { baseName, dims, drawTo, encodeToTarget, extFor, loadImage, mimeFor, resample, toBlob, type Mime } from '../image';
import * as F from '../filters';
import { mountPreview } from '../preview';
import { num, str, type Ctx, type Engine, type Opts, type Output } from './types';
import { tr } from '../i18n-client';

/*
 * One engine for every "apply an effect to the whole photo" tool. The tool's preset picks
 * the operation (`op`); options are read from the form. A live preview is drawn on a
 * small copy of the first image, and the full-size files are processed on Run.
 */

const aspectOf = (v: unknown): number | null => {
  const [a, b] = String(v ?? '').split(':').map(Number);
  return a > 0 && b > 0 ? a / b : null;
};

/** Operations whose result has transparent pixels, so they must be saved as PNG. */
const needsAlpha = (o: Opts) => str(o.op) === 'round' || (str(o.op) === 'pad' && str(o.bg) === 'transparent');

/** `s` is output pixels per original pixel (1 for the real run, smaller for the preview). */
function apply(src: HTMLCanvasElement, o: Opts, s: number): HTMLCanvasElement {
  switch (str(o.op)) {
    case 'grayscale':
      return F.grayscale(src);
    case 'bw':
      return F.threshold(src, num(o.threshold, 128));
    case 'invert':
      return F.invert(src);
    case 'sepia':
      return F.sepia(src);
    case 'adjust':
      return F.adjust(src, { brightness: num(o.brightness), contrast: num(o.contrast), saturation: num(o.saturation), warmth: num(o.warmth) });
    case 'sharpen':
      return F.sharpen(src, num(o.amount, 100) / 100, Math.max(1, 1.5 * s));
    case 'blur':
      return F.blur(src, num(o.radius, 8) * s);
    case 'pixelate':
      return F.pixelate(src, Math.max(1, num(o.block, 16) * s));
    case 'motion':
      return F.motionBlur(src, num(o.distance, 30) * s, num(o.angle, 0));
    case 'deepfry': {
      const hot = F.adjust(src, { contrast: 55, saturation: 95, warmth: 35, brightness: 5 });
      return F.sharpen(hot, 2.5, Math.max(1, 2 * s));
    }
    case 'pixelart':
      return F.posterize(F.pixelate(src, Math.max(1, num(o.block, 12) * s)), num(o.levels, 6));
    case 'border':
      return F.border(src, num(o.size, 20) * s, str(o.color, '#ffffff'));
    case 'round':
      return F.roundCorners(src, (Math.min(src.width, src.height) * num(o.radiusPct, 12)) / 100);
    case 'pad': {
      const bg = str(o.bg, 'white');
      const fill = bg === 'white' ? '#ffffff' : bg === 'black' ? '#000000' : bg === 'color' ? str(o.color, '#ffffff') : bg;
      return F.fitOnCanvas(src, aspectOf(o.aspect), fill, Math.min(1, Math.max(0.1, num(o.zoom, 100) / 100)));
    }
    default:
      return drawTo(src, src.width, src.height);
  }
}

function outType(o: Opts, f: File): Mime {
  if (needsAlpha(o)) return 'image/png';
  if (str(o.op) === 'deepfry') return 'image/jpeg';
  return mimeFor(str(o.format, 'keep'), f);
}

function redraw(ctx: Ctx) {
  const p = ctx.state.preview;
  if (!p) return;
  // A short timeout rather than requestAnimationFrame, which stalls in background tabs.
  clearTimeout(ctx.state.timer);
  ctx.state.timer = setTimeout(() => p.show(apply(p.base, ctx.opts, p.scale)), 30);
}

const engine: Engine = {
  async prepare(ctx) {
    ctx.state.preview = await mountPreview(ctx.workspace, ctx.files[0]);
    redraw(ctx);
  },
  update: redraw,

  async run({ files, opts, progress }) {
    const out: Output[] = [];
    const outW = num(opts.outW);
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      progress(i / files.length, tr('processing', { name: f.name }));
      const img = await loadImage(f);
      const { w, h } = dims(img);
      const type = outType(opts, f);
      let c = apply(drawTo(img, w, h, { bg: type === 'image/jpeg' && !needsAlpha(opts) ? '#ffffff' : null }), opts, 1);
      if (outW && str(opts.op) === 'pad') c = resample(c, outW, Math.round((outW * c.height) / c.width), type === 'image/jpeg' ? '#ffffff' : null);
      if (type === 'image/jpeg') c = drawTo(c, c.width, c.height, { bg: '#ffffff' });

      let blob: Blob;
      if (str(opts.op) === 'deepfry') {
        // Re-encoding at very low quality twice gives the crunchy "deep fried" artefacts.
        let b = await toBlob(c, 'image/jpeg', 0.12);
        c = drawTo(await loadImage(b), c.width, c.height);
        b = await toBlob(c, 'image/jpeg', 0.2);
        blob = b;
      } else blob = (await encodeToTarget(c, { type, quality: 0.92 })).blob;

      out.push({
        name: `${baseName(f.name)}-${str(opts.op, 'edited')}.${extFor(type)}`,
        blob,
        width: c.width,
        height: c.height,
        check: { ok: true, label: `${c.width} x ${c.height} px, ${extFor(type).toUpperCase()}` },
      });
    }
    return out;
  },
};
export default engine;
