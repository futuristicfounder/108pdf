import { Cropper, type Rect } from '../cropper';
import { baseName, canvas, ctx2d, dims, encodeToTarget, extFor, KB, loadImage, maxBytesFor, mimeFor, minBytesFor, resample, drawTo } from '../image';
import { bool, num, str, type Ctx, type Engine, type Opts, type Output } from './types';
import { tr } from '../i18n-client';

const CAPTION_RATIO = 0.2;

function toPx(opts: Opts, srcW: number, srcH: number) {
  const unit = str(opts.unit, 'px');
  const dpi = num(opts.dpi, 300);
  const w = num(opts.width);
  const h = num(opts.height);
  if (unit === '%') {
    const p = (w || 50) / 100;
    return { W: Math.round(srcW * p), H: Math.round(srcH * p) };
  }
  const conv = (v: number) => (unit === 'cm' ? (v / 2.54) * dpi : unit === 'mm' ? (v / 25.4) * dpi : unit === 'in' ? v * dpi : v);
  return { W: Math.round(conv(w)), H: Math.round(conv(h)) };
}

/** Aspect the crop box should use for the current options, or null for free crop. */
function cropAspect(opts: Opts): number | null {
  const fit = str(opts.fit, 'scale');
  if (fit !== 'cover') return null;
  const { W, H } = toPx(opts, 1000, 1000);
  if (!W || !H) return null;
  const photoH = bool(opts.caption) ? H * (1 - CAPTION_RATIO) : H;
  return W / photoH;
}

const usesCropper = (ctx: Ctx) => ctx.files.length === 1 && ['cover', 'contain', 'bounds'].includes(str(ctx.opts.fit, 'scale'));

const engine: Engine = {
  prepare(ctx) {
    ctx.state.cropper?.destroy();
    ctx.state.cropper = null;
    ctx.state.url && URL.revokeObjectURL(ctx.state.url);
    if (!usesCropper(ctx)) return;
    ctx.state.url = URL.createObjectURL(ctx.files[0]);
    const help = document.createElement('p');
    help.className = 'mb-3 text-center text-[13px] text-muted';
    help.textContent = tr(str(ctx.opts.fit) === 'cover' ? 'frameFace' : 'cropClose');
    ctx.workspace.append(help);
    ctx.state.cropper = new Cropper(ctx.workspace, ctx.state.url, { aspect: cropAspect(ctx.opts) });
  },

  update(ctx) {
    if (!!ctx.state.cropper !== usesCropper(ctx)) {
      ctx.workspace.innerHTML = '';
      engine.prepare!(ctx);
      return;
    }
    ctx.state.cropper?.setAspect(cropAspect(ctx.opts));
  },

  async run({ files, opts, state, progress }) {
    const fit = str(opts.fit, 'scale');
    const maxKB = num(opts.maxKB);
    const minKB = num(opts.minKB);
    const unit = str(opts.unit, 'px');
    const physical = unit === 'cm' || unit === 'mm' || unit === 'in';
    const dpi = physical || num(opts.dpi) ? num(opts.dpi, 300) : undefined;
    const caption = bool(opts.caption);
    const out: Output[] = [];

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      progress(i / files.length, tr('resizing', { name: f.name }));
      const img = await loadImage(f);
      const { w: sw0, h: sh0 } = dims(img);
      let type = mimeFor(str(opts.format, 'keep'), f);
      if ((maxKB || caption) && type === 'image/png') type = 'image/jpeg';
      const bg = type === 'image/jpeg' ? '#ffffff' : null;

      // Source region: user crop (single file) or centred crop for the target aspect.
      let src: Rect = state.cropper && files.length === 1 ? state.cropper.getRect() : { x: 0, y: 0, w: sw0, h: sh0 };
      let { W, H } = toPx(opts, src.w, src.h);
      const keep = opts.keepAspect !== false;

      if (fit === 'cover' && !state.cropper && W && H) {
        const a = W / (caption ? H * (1 - CAPTION_RATIO) : H);
        let cw = sw0;
        let ch = cw / a;
        if (ch > sh0) {
          ch = sh0;
          cw = ch * a;
        }
        src = { x: (sw0 - cw) / 2, y: (sh0 - ch) / 2, w: cw, h: ch };
      }

      let result: HTMLCanvasElement;
      const region = drawTo(img, src.w, src.h, { sx: src.x, sy: src.y, sw: src.w, sh: src.h, bg });

      if (fit === 'bounds') {
        const minSide = num(opts.minSide, 350);
        const maxSide = num(opts.maxSide, 1000);
        let s = Math.min(1, maxSide / Math.max(src.w, src.h));
        if (Math.min(src.w, src.h) * s < minSide) s = minSide / Math.min(src.w, src.h);
        W = Math.min(maxSide, Math.round(src.w * s));
        H = Math.min(maxSide, Math.round(src.h * s));
        result = resample(region, W, H, bg);
      } else if (fit === 'scale' || (!W && !H) || !W || !H) {
        if (!W && !H) throw new Error(tr('errWidthHeight'));
        if (keep || !W || !H) {
          const s = W && H ? Math.min(W / src.w, H / src.h) : W ? W / src.w : H / src.h;
          W = Math.round(src.w * s);
          H = Math.round(src.h * s);
        }
        result = resample(region, W, H, bg);
      } else if (fit === 'contain') {
        const s = Math.min(W / src.w, H / src.h);
        const dw = Math.round(src.w * s);
        const dh = Math.round(src.h * s);
        const inner = resample(region, dw, dh, bg);
        result = canvas(W, H);
        const x = ctx2d(result);
        x.fillStyle = '#ffffff';
        x.fillRect(0, 0, W, H);
        x.drawImage(inner, Math.round((W - dw) / 2), Math.round((H - dh) / 2));
      } else {
        // cover / stretch: region already has the right aspect for cover
        const photoH = caption ? Math.round(H * (1 - CAPTION_RATIO)) : H;
        const photo = resample(region, W, photoH, bg);
        result = canvas(W, H);
        const x = ctx2d(result);
        x.fillStyle = '#ffffff';
        x.fillRect(0, 0, W, H);
        x.drawImage(photo, 0, 0);
        if (caption) drawCaption(x, W, H, photoH, str(opts.captionName), str(opts.captionDate));
      }

      if (W > 12000 || H > 12000) throw new Error(tr('errTooLarge'));

      const res = await encodeToTarget(result, {
        type,
        maxBytes: maxKB ? maxBytesFor(maxKB) : undefined,
        minBytes: minBytesFor(minKB),
        quality: num(opts.quality, 92) / 100,
        allowScale: false,
        dpi: type === 'image/jpeg' ? dpi : undefined,
      });

      const parts = [`${res.width} x ${res.height} px`];
      if (dpi && type === 'image/jpeg') parts.push(`${dpi} DPI`);
      out.push({
        name: `${baseName(f.name)}-${res.width}x${res.height}.${extFor(type)}`,
        blob: res.blob,
        width: res.width,
        height: res.height,
        note: res.padded ? tr('padded') : undefined,
        check: maxKB
          ? { ok: res.blob.size <= maxKB * KB && res.blob.size >= minKB * KB, label: `${parts.join(', ')}, ${minKB ? `${minKB}-${maxKB} KB` : tr('underKb', { n: maxKB })}` }
          : { ok: true, label: parts.join(', ') },
      });
    }
    return out;
  },
};

function drawCaption(x: CanvasRenderingContext2D, W: number, H: number, top: number, name: string, date: string) {
  const strip = H - top;
  const lines = [name.trim(), date.trim()].filter(Boolean);
  if (!lines.length) return;
  const size = Math.max(9, Math.floor((strip / Math.max(lines.length, 1)) * 0.62));
  x.fillStyle = '#000000';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  lines.forEach((line, i) => {
    let fs = size;
    x.font = `600 ${fs}px Arial, sans-serif`;
    while (x.measureText(line).width > W * 0.94 && fs > 8) {
      fs -= 1;
      x.font = `600 ${fs}px Arial, sans-serif`;
    }
    x.fillText(line, W / 2, top + (strip / lines.length) * (i + 0.5));
  });
}

export default engine;
