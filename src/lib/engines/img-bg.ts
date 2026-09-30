import { baseName, canvas, ctx2d, dims, loadImage, toBlob, type Drawable } from '../image';
import { getSession, loadOrt, yieldFrame, type ModelSpec } from '../onnx';
import { num, str, type Ctx, type Engine, type Output } from './types';
import { tr } from '../i18n-client';

/*
 * Remove Background with ORMBG (Open Remove Background Model, Apache-2.0), an ISNet model,
 * int8 quantised to 44 MB and run with ONNX Runtime Web. The mask is computed once per photo;
 * switching between transparent, white, colour and blurred backgrounds is then instant.
 */

const MODEL: ModelSpec = { name: 'ormbg-quantized.onnx', parts: 2, remote: 'https://huggingface.co/onnx-community/ormbg-ONNX/resolve/main/onnx/model_quantized.onnx' };
const SIZE = 1024;
const PREVIEW = 900;

const masks = new WeakMap<File, Promise<HTMLCanvasElement>>();

/** Alpha mask at SIZE x SIZE, white where the subject is. */
async function computeMask(img: Drawable, progress: Ctx['progress']): Promise<HTMLCanvasElement> {
  const session = await getSession(MODEL, (f, l) => progress(f * 0.7, l));
  const ort = await loadOrt();
  progress(0.75, tr('bgFinding'));
  await yieldFrame();
  const c = canvas(SIZE, SIZE);
  ctx2d(c).drawImage(img, 0, 0, SIZE, SIZE);
  const px = ctx2d(c).getImageData(0, 0, SIZE, SIZE).data;
  const n = SIZE * SIZE;
  const input = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    input[i] = px[i * 4] / 255;
    input[n + i] = px[i * 4 + 1] / 255;
    input[2 * n + i] = px[i * 4 + 2] / 255;
  }
  const feeds = { [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, SIZE, SIZE]) };
  const res = await session.run(feeds);
  const out = res[session.outputNames[0]].data as Float32Array;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < n; i++) {
    if (out[i] < lo) lo = out[i];
    if (out[i] > hi) hi = out[i];
  }
  const span = hi - lo || 1;
  const m = canvas(SIZE, SIZE);
  const mx = ctx2d(m);
  const im = mx.createImageData(SIZE, SIZE);
  for (let i = 0; i < n; i++) {
    const a = (out[i] - lo) / span;
    im.data[i * 4 + 3] = Math.round(Math.min(1, Math.max(0, a)) * 255);
  }
  mx.putImageData(im, 0, 0);
  return m;
}

function maskFor(f: File, img: Drawable, progress: Ctx['progress']) {
  let p = masks.get(f);
  if (!p) {
    p = computeMask(img, progress);
    p.catch(() => masks.delete(f));
    masks.set(f, p);
  }
  return p;
}

/** Subject on the chosen background at w x h. */
function compose(img: Drawable, mask: HTMLCanvasElement, w: number, h: number, opts: Ctx['opts']) {
  const cut = canvas(w, h);
  const cx = ctx2d(cut);
  cx.drawImage(img, 0, 0, w, h);
  cx.globalCompositeOperation = 'destination-in';
  cx.drawImage(mask, 0, 0, w, h);
  const bg = str(opts.bg, 'transparent');
  if (bg === 'transparent') return cut;
  const out = canvas(w, h);
  const x = ctx2d(out);
  if (bg === 'blur') {
    const r = Math.max(2, (num(opts.blur, 12) / 1000) * Math.max(w, h));
    // Draw oversized so the blurred edges do not fade to transparent.
    x.filter = `blur(${r}px)`;
    x.drawImage(img, -r * 2, -r * 2, w + r * 4, h + r * 4);
    x.filter = 'none';
  } else {
    x.fillStyle = bg === 'white' ? '#ffffff' : str(opts.color, '#0071e3');
    x.fillRect(0, 0, w, h);
  }
  x.drawImage(cut, 0, 0);
  return out;
}

function paint(ctx: Ctx) {
  const st = ctx.state;
  if (!st.mask || !st.view) return;
  const out = compose(st.small, st.mask, st.small.width, st.small.height, ctx.opts);
  const v: HTMLCanvasElement = st.view;
  v.width = out.width;
  v.height = out.height;
  ctx2d(v).drawImage(out, 0, 0);
}

const engine: Engine = {
  async prepare(ctx) {
    const st = ctx.state;
    const f = ctx.files[0];
    const img = await loadImage(f);
    const { w, h } = dims(img);
    const s = Math.min(1, PREVIEW / Math.max(w, h));
    st.small = canvas(w * s, h * s);
    ctx2d(st.small).drawImage(img, 0, 0, st.small.width, st.small.height);
    const wrap = document.createElement('div');
    wrap.className = 'grid gap-3';
    wrap.innerHTML = `<div class="preview-box relative grid place-items-center overflow-hidden rounded-xl p-3">
        <canvas data-view class="block h-auto max-h-[62vh] max-w-full rounded-md"></canvas>
        <div data-busy class="absolute inset-0 grid place-items-center bg-canvas/70 backdrop-blur-sm">
          <div class="grid w-64 gap-2 text-center"><div class="h-1.5 overflow-hidden rounded-full bg-parchment"><div data-bar class="h-full w-0 rounded-full bg-primary transition-[width]"></div></div><p data-msg class="text-[13px] text-ink-2">${tr('bgPreparing')}</p></div>
        </div>
      </div>
      ${ctx.files.length > 1 ? `<p class="text-center text-[13px] text-muted">${tr('bgPreviewFirst', { n: ctx.files.length })}</p>` : ''}`;
    ctx.workspace.append(wrap);
    st.view = wrap.querySelector('[data-view]');
    const v: HTMLCanvasElement = st.view;
    v.width = st.small.width;
    v.height = st.small.height;
    ctx2d(v).drawImage(st.small, 0, 0);
    const busy = wrap.querySelector<HTMLElement>('[data-busy]')!;
    const bar = wrap.querySelector<HTMLElement>('[data-bar]')!;
    const msg = wrap.querySelector<HTMLElement>('[data-msg]')!;
    try {
      st.mask = await maskFor(f, img, (p, l) => {
        bar.style.width = `${Math.round(p * 100)}%`;
        if (l) msg.textContent = l;
      });
      busy.remove();
      paint(ctx);
    } catch (e: any) {
      msg.textContent = e?.message ?? tr('errModel');
      bar.parentElement!.remove();
    }
  },
  update: paint,
  async run({ files, opts, progress }) {
    const out: Output[] = [];
    const bg = str(opts.bg, 'transparent');
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const span = 1 / files.length;
      const img = await loadImage(f);
      const mask = await maskFor(f, img, (p, l) => progress(i * span + p * span * 0.9, `${l} (${f.name})`));
      progress(i * span + span * 0.92, tr('encoding'));
      const { w, h } = dims(img);
      const c = compose(img, mask, w, h, opts);
      const png = bg === 'transparent';
      const blob = await toBlob(c, png ? 'image/png' : 'image/jpeg', 0.92);
      out.push({ name: `${baseName(f.name)}-no-bg.${png ? 'png' : 'jpg'}`, blob, width: w, height: h, check: { ok: true, label: png ? `${w} x ${h} px, ${tr('transparentPng')}` : `${w} x ${h} px, JPG` } });
    }
    return out;
  },
};
export default engine;
