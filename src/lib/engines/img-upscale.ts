import { baseName, canvas, ctx2d, dims, encodeToTarget, extFor, loadImage, mimeFor, type Drawable } from '../image';
import { getSession, loadOrt, yieldFrame, type ModelSpec, type Session } from '../onnx';
import { num, str, type Ctx, type Engine, type Output } from './types';
import { tr } from '../i18n-client';

/*
 * Upscale Image 2x / 4x with Real-ESRGAN general x4v3 (SRVGGNetCompact, BSD-3, 2.4 MB fp16).
 * The photo is processed in overlapping tiles so memory stays small; 2x output is the 4x
 * result scaled down tile by tile, which is sharper than a plain 2x enlargement.
 */

const MODEL: ModelSpec = { name: 'realesr-general-x4v3-fp16.onnx', parts: 1, remote: 'https://huggingface.co/skillsafe-ai/realesr-general-x4v3/resolve/main/model_fp16.onnx' };
const TILE = 128;
const PAD = 12;
/** Largest output we build, in pixels. Safari's canvas limit is about 16.7 MP. */
const MAX_OUT = 16_000_000;

async function runTile(session: Session, src: HTMLCanvasElement): Promise<HTMLCanvasElement> {
  const ort = await loadOrt();
  const { width: w, height: h } = src;
  const px = ctx2d(src).getImageData(0, 0, w, h).data;
  const n = w * h;
  const input = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    input[i] = px[i * 4] / 255;
    input[n + i] = px[i * 4 + 1] / 255;
    input[2 * n + i] = px[i * 4 + 2] / 255;
  }
  const res = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, h, w]) });
  const t = res[session.outputNames[0]];
  const [, , oh, ow] = t.dims as number[];
  const o = t.data as Float32Array;
  const on = oh * ow;
  const c = canvas(ow, oh);
  const x = ctx2d(c);
  const im = x.createImageData(ow, oh);
  for (let i = 0; i < on; i++) {
    im.data[i * 4] = Math.min(255, Math.max(0, o[i] * 255 + 0.5));
    im.data[i * 4 + 1] = Math.min(255, Math.max(0, o[on + i] * 255 + 0.5));
    im.data[i * 4 + 2] = Math.min(255, Math.max(0, o[2 * on + i] * 255 + 0.5));
    im.data[i * 4 + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  return c;
}

/** Upscales `img` (w x h) by `scale` (2 or 4) into a new canvas. */
async function upscale(session: Session, img: CanvasImageSource, w: number, h: number, scale: number, progress: (f: number) => void) {
  const src = canvas(w, h);
  const sx = ctx2d(src);
  sx.fillStyle = '#ffffff';
  sx.fillRect(0, 0, w, h);
  sx.drawImage(img, 0, 0, w, h);
  const out = canvas(w * scale, h * scale);
  const ox = ctx2d(out);
  const k = scale / 4;
  const cols = Math.ceil(w / TILE);
  const rows = Math.ceil(h / TILE);
  let done = 0;
  for (let ty = 0; ty < rows; ty++)
    for (let tx = 0; tx < cols; tx++) {
      const x0 = tx * TILE;
      const y0 = ty * TILE;
      const tw = Math.min(TILE, w - x0);
      const th = Math.min(TILE, h - y0);
      // Read a margin around the tile so seams do not show, then keep only the centre.
      const px0 = Math.max(0, x0 - PAD);
      const py0 = Math.max(0, y0 - PAD);
      const px1 = Math.min(w, x0 + tw + PAD);
      const py1 = Math.min(h, y0 + th + PAD);
      const t = canvas(px1 - px0, py1 - py0);
      ctx2d(t).drawImage(src, px0, py0, t.width, t.height, 0, 0, t.width, t.height);
      const up = await runTile(session, t);
      ox.drawImage(up, (x0 - px0) * 4, (y0 - py0) * 4, tw * 4, th * 4, x0 * scale, y0 * scale, tw * 4 * k, th * 4 * k);
      progress(++done / (cols * rows));
      await yieldFrame();
    }
  return out;
}

/** Restores transparency by scaling the original alpha channel smoothly. */
function keepAlpha(out: HTMLCanvasElement, img: Drawable) {
  const x = ctx2d(out);
  x.globalCompositeOperation = 'destination-in';
  x.drawImage(img, 0, 0, out.width, out.height);
  x.globalCompositeOperation = 'source-over';
}

async function comparePreview(ctx: Ctx, img: Drawable) {
  const { w, h } = dims(img);
  const box = document.createElement('div');
  box.className = 'grid gap-3';
  const side = Math.min(96, w, h);
  box.innerHTML = `<div class="preview-box grid place-items-center overflow-hidden rounded-xl p-3"><canvas data-full class="block h-auto max-h-[44vh] max-w-full rounded-md shadow-sm"></canvas></div>
    <p class="text-center text-[13px] text-muted" data-cap>${w} x ${h} px</p>
    <div class="grid grid-cols-2 gap-3">
      <figure class="grid gap-1"><canvas data-before class="aspect-square w-full rounded-lg bg-canvas [image-rendering:auto]"></canvas><figcaption class="text-center text-[12px] text-muted">${tr('upBefore')}</figcaption></figure>
      <figure class="relative grid gap-1"><canvas data-after class="aspect-square w-full rounded-lg bg-canvas"></canvas><span data-busy class="absolute inset-x-2 top-2 rounded-md bg-canvas/90 p-2 text-center text-[12px] text-ink-2">${tr('upPreparing')}</span><figcaption class="text-center text-[12px] text-muted">${tr('upAfter')}</figcaption></figure>
    </div>`;
  ctx.workspace.append(box);
  const s = Math.min(1, 900 / Math.max(w, h));
  const full = box.querySelector<HTMLCanvasElement>('[data-full]')!;
  full.width = w * s;
  full.height = h * s;
  ctx2d(full).drawImage(img, 0, 0, full.width, full.height);
  // Zoomed crop from the centre: plain enlargement vs the AI result.
  const cx = Math.floor((w - side) / 2);
  const cy = Math.floor((h - side) / 2);
  const crop = canvas(side, side);
  ctx2d(crop).drawImage(img, cx, cy, side, side, 0, 0, side, side);
  const before = box.querySelector<HTMLCanvasElement>('[data-before]')!;
  before.width = before.height = side * 4;
  ctx2d(before).drawImage(crop, 0, 0, side * 4, side * 4);
  // Mark the crop on the full view.
  const fx = ctx2d(full);
  fx.strokeStyle = '#0071e3';
  fx.lineWidth = 2;
  fx.strokeRect(cx * s, cy * s, side * s, side * s);
  const busy = box.querySelector<HTMLElement>('[data-busy]')!;
  try {
    const session = await getSession(MODEL, (_f, l) => (busy.textContent = l));
    busy.textContent = tr('upWorking');
    const up = await upscale(session, crop, side, side, 4, () => {});
    const after = box.querySelector<HTMLCanvasElement>('[data-after]')!;
    after.width = after.height = side * 4;
    ctx2d(after).drawImage(up, 0, 0);
    busy.remove();
  } catch (e: any) {
    busy.textContent = e?.message ?? tr('errModel');
  }
}

const engine: Engine = {
  async prepare(ctx) {
    await comparePreview(ctx, await loadImage(ctx.files[0]));
  },
  async run({ files, opts, progress }) {
    const scale = num(opts.scale, 2) === 4 ? 4 : 2;
    const out: Output[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const span = 1 / files.length;
      const session = await getSession(MODEL, (p, l) => progress(i * span + p * span * 0.1, l));
      const img = await loadImage(f);
      let { w, h } = dims(img);
      let note: string | undefined;
      // Keep the result within what browsers can hold; shrink the input first if needed.
      const fit = Math.min(1, Math.sqrt(MAX_OUT / (w * h * scale * scale)));
      if (fit < 1) {
        w = Math.floor(w * fit);
        h = Math.floor(h * fit);
        note = tr('upShrunk', { w, h });
      }
      const c = await upscale(session, img, w, h, scale, (p) => progress(i * span + (0.1 + p * 0.85) * span, tr('upTiles', { name: f.name, p: Math.round(p * 100) })));
      const type = mimeFor(str(opts.format, 'keep'), f);
      if (type !== 'image/jpeg') keepAlpha(c, img);
      progress(i * span + span * 0.97, tr('encoding'));
      const res = await encodeToTarget(c, { type, quality: 0.93 });
      out.push({ name: `${baseName(f.name)}-${scale}x.${extFor(type)}`, blob: res.blob, width: c.width, height: c.height, note, check: { ok: true, label: `${scale}x, ${c.width} x ${c.height} px` } });
      c.width = c.height = 1;
    }
    return out;
  },
};
export default engine;
