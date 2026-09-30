import { baseName, canvas, ctx2d, dims, drawTo, encodeToTarget, extFor, loadImage, maxBytesFor, mimeFor, type Drawable, type Mime } from '../image';
import { mountPreview } from '../preview';
import { bool, num, str, type Ctx, type Engine, type Opts, type Output } from './types';
import { tr } from '../i18n-client';

/*
 * Draws text or a logo onto photos. Operations (preset `op`):
 *  caption   - name and date in a strip below the photo (exam forms such as UPSC)
 *  text      - free text at one of nine positions
 *  watermark - faint, rotated text, once or repeated across the photo
 *  logo      - a second image placed on top
 * Sizes are relative to the photo, so the small preview matches the full-size result.
 */

const FONTS: Record<string, string> = {
  sans: 'Inter, Arial, Helvetica, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  mono: '"Courier New", ui-monospace, monospace',
  hand: '"Comic Sans MS", "Segoe Print", "Bradley Hand", cursive',
  impact: 'Impact, "Arial Black", sans-serif',
};

/** Anchor point and alignment for a 3x3 position code like "bc" (bottom centre). */
function anchor(pos: string, W: number, H: number, m: number) {
  const v = pos[0] === 't' ? 'top' : pos[0] === 'm' ? 'middle' : 'bottom';
  const h = pos[1] === 'l' ? 'left' : pos[1] === 'c' ? 'center' : 'right';
  const x = h === 'left' ? m : h === 'center' ? W / 2 : W - m;
  const y = v === 'top' ? m : v === 'middle' ? H / 2 : H - m;
  return { x, y, align: h as CanvasTextAlign, v };
}

function fitFont(x: CanvasRenderingContext2D, text: string, size: number, maxW: number, weight: string, family: string) {
  let fs = size;
  x.font = `${weight} ${fs}px ${family}`;
  while (x.measureText(text).width > maxW && fs > 6) {
    fs *= 0.94;
    x.font = `${weight} ${fs}px ${family}`;
  }
  return fs;
}

function caption(src: HTMLCanvasElement, o: Opts) {
  const lines = [str(o.captionName).trim(), str(o.captionDate).trim()].filter(Boolean);
  const below = str(o.placement, 'below') === 'below';
  const strip = Math.round(src.height * (num(o.stripPct, 18) / 100));
  const W = src.width;
  const H = below ? src.height + strip : src.height;
  const c = canvas(W, H);
  const x = ctx2d(c);
  x.fillStyle = '#ffffff';
  x.fillRect(0, 0, W, H);
  x.drawImage(src, 0, 0);
  const top = H - strip;
  x.fillStyle = str(o.bg, '#ffffff');
  x.fillRect(0, top, W, strip);
  if (!lines.length) return c;
  x.fillStyle = str(o.textColor, '#000000');
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  const each = strip / lines.length;
  lines.forEach((line, i) => {
    fitFont(x, line, each * 0.62, W * 0.94, '700', FONTS.sans);
    x.fillText(line, W / 2, top + each * (i + 0.5));
  });
  return c;
}

function freeText(src: HTMLCanvasElement, o: Opts) {
  const c = drawTo(src, src.width, src.height);
  const x = ctx2d(c);
  const lines = str(o.text).split(/\\n|\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return c;
  const size = (Math.min(c.width, c.height) * num(o.size, 8)) / 100;
  const weight = bool(o.bold) ? '700' : '400';
  const family = FONTS[str(o.font, 'sans')] ?? FONTS.sans;
  const m = Math.min(c.width, c.height) * 0.04;
  const longest = lines.reduce((a, b) => (b.length > a.length ? b : a));
  const fs = fitFont(x, longest, size, c.width - m * 2, weight, family);
  const lh = fs * 1.2;
  const a = anchor(str(o.position, 'bc'), c.width, c.height, m);
  const blockH = lh * lines.length;
  const y0 = a.v === 'top' ? a.y : a.v === 'middle' ? a.y - blockH / 2 : a.y - blockH;
  x.textAlign = a.align;
  x.textBaseline = 'middle';
  if (bool(o.box)) {
    const bw = Math.max(...lines.map((l) => x.measureText(l).width)) + fs;
    const bx = a.align === 'left' ? a.x - fs / 2 : a.align === 'center' ? a.x - bw / 2 : a.x - bw + fs / 2;
    x.fillStyle = 'rgba(0,0,0,0.55)';
    x.beginPath();
    x.roundRect(bx, y0 - fs * 0.25, bw, blockH + fs * 0.5, fs * 0.3);
    x.fill();
  }
  lines.forEach((line, i) => {
    const y = y0 + lh * (i + 0.5);
    if (bool(o.outline)) {
      x.lineWidth = Math.max(2, fs / 8);
      x.strokeStyle = str(o.color, '#ffffff') === '#000000' ? '#ffffff' : '#000000';
      x.lineJoin = 'round';
      x.strokeText(line, a.x, y);
    }
    x.fillStyle = str(o.color, '#ffffff');
    x.fillText(line, a.x, y);
  });
  return c;
}

function watermark(src: HTMLCanvasElement, o: Opts) {
  const c = drawTo(src, src.width, src.height);
  const x = ctx2d(c);
  const text = str(o.text).trim();
  if (!text) return c;
  const size = (Math.min(c.width, c.height) * num(o.size, 10)) / 100;
  x.font = `700 ${size}px ${FONTS.sans}`;
  x.fillStyle = str(o.color, '#ffffff');
  x.globalAlpha = Math.min(1, Math.max(0.05, num(o.opacity, 35) / 100));
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  const rad = (num(o.angle, -30) * Math.PI) / 180;
  const tw = x.measureText(text).width;
  const stamp = (cx: number, cy: number) => {
    x.save();
    x.translate(cx, cy);
    x.rotate(rad);
    x.fillText(text, 0, 0);
    x.restore();
  };
  if (!bool(o.tiled)) stamp(c.width / 2, c.height / 2);
  else {
    const sx = tw + size * 2;
    const sy = size * 3.2;
    const R = Math.hypot(c.width, c.height);
    for (let j = 0, yy = -R; yy < R * 2; yy += sy, j++) for (let xx = -R + (j % 2) * (sx / 2); xx < R * 2; xx += sx) stamp(xx, yy);
  }
  x.globalAlpha = 1;
  return c;
}

function logo(src: HTMLCanvasElement, o: Opts, img: Drawable | null) {
  const c = drawTo(src, src.width, src.height);
  if (!img) return c;
  const x = ctx2d(c);
  const { w, h } = dims(img);
  const lw = (c.width * num(o.size, 20)) / 100;
  const lh = (lw * h) / w;
  const m = Math.min(c.width, c.height) * 0.03;
  const a = anchor(str(o.position, 'br'), c.width, c.height, m);
  const lx = a.align === 'left' ? a.x : a.align === 'center' ? a.x - lw / 2 : a.x - lw;
  const ly = a.v === 'top' ? a.y : a.v === 'middle' ? a.y - lh / 2 : a.y - lh;
  x.globalAlpha = Math.min(1, Math.max(0.05, num(o.opacity, 100) / 100));
  x.drawImage(img, lx, ly, lw, lh);
  x.globalAlpha = 1;
  return c;
}

function apply(src: HTMLCanvasElement, o: Opts, logoImg: Drawable | null) {
  switch (str(o.op)) {
    case 'caption':
      return caption(src, o);
    case 'watermark':
      return watermark(src, o);
    case 'logo':
      return logo(src, o, logoImg);
    default:
      return freeText(src, o);
  }
}

/** The logo is picked with a file input inside the options form. */
async function logoImage(ctx: Ctx): Promise<Drawable | null> {
  const input = document.querySelector<HTMLInputElement>('#tool-options input[name="logo"]');
  const f = input?.files?.[0];
  if (!f) return null;
  if (ctx.state.logoFile !== f) {
    ctx.state.logoFile = f;
    ctx.state.logoImg = await loadImage(f);
  }
  return ctx.state.logoImg;
}

function redraw(ctx: Ctx) {
  const p = ctx.state.preview;
  if (!p) return;
  clearTimeout(ctx.state.timer);
  ctx.state.timer = setTimeout(async () => p.show(apply(p.base, ctx.opts, await logoImage(ctx))), 30);
}

const engine: Engine = {
  async prepare(ctx) {
    ctx.state.preview = await mountPreview(ctx.workspace, ctx.files[0]);
    redraw(ctx);
  },
  update: redraw,

  async run(ctx) {
    const { files, opts, progress } = ctx;
    const op = str(opts.op, 'text');
    if (op === 'logo' && !(await logoImage(ctx))) throw new Error(tr('errNoLogo'));
    if ((op === 'text' || op === 'watermark') && !str(opts.text).trim()) throw new Error(tr('errNoText'));
    if (op === 'caption' && !str(opts.captionName).trim() && !str(opts.captionDate).trim()) throw new Error(tr('errNoCaption'));
    const logoImg = await logoImage(ctx);
    const maxKB = num(opts.maxKB);
    const out: Output[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      progress(i / files.length, tr('processing', { name: f.name }));
      const img = await loadImage(f);
      const { w, h } = dims(img);
      const type: Mime = op === 'caption' || maxKB ? 'image/jpeg' : mimeFor(str(opts.format, 'keep'), f);
      const c = apply(drawTo(img, w, h, { bg: type === 'image/jpeg' ? '#ffffff' : null }), opts, logoImg);
      const res = await encodeToTarget(type === 'image/jpeg' ? drawTo(c, c.width, c.height, { bg: '#ffffff' }) : c, {
        type,
        quality: 0.92,
        maxBytes: maxKB ? maxBytesFor(maxKB) : undefined,
      });
      out.push({
        name: `${baseName(f.name)}-${op}.${extFor(type)}`,
        blob: res.blob,
        width: res.width,
        height: res.height,
        note: res.scaled ? tr('scaledToFit', { w: res.width, h: res.height }) : undefined,
        check: { ok: !maxKB || res.blob.size <= maxKB * 1024, label: `${res.width} x ${res.height} px${maxKB ? `, ${tr('underKb', { n: maxKB })}` : ''}` },
      });
    }
    return out;
  },
};
export default engine;
