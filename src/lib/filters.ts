import { canvas, ctx2d, drawTo } from './image';

/*
 * Pixel filters that run on a canvas with plain ImageData math, so they behave the same in
 * every browser (Safari has no ctx.filter). Each returns a new canvas and leaves the input alone.
 */

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

function pixels(src: HTMLCanvasElement) {
  const c = drawTo(src, src.width, src.height);
  const x = ctx2d(c);
  const id = x.getImageData(0, 0, c.width, c.height);
  return { c, x, id, d: id.data };
}

export function grayscale(src: HTMLCanvasElement) {
  const { c, x, id, d } = pixels(src);
  for (let i = 0; i < d.length; i += 4) {
    const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    d[i] = d[i + 1] = d[i + 2] = l;
  }
  x.putImageData(id, 0, 0);
  return c;
}

/** Pure black and white at a luminance threshold (0-255). */
export function threshold(src: HTMLCanvasElement, t = 128) {
  const { c, x, id, d } = pixels(src);
  for (let i = 0; i < d.length; i += 4) {
    const v = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2] >= t ? 255 : 0;
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  x.putImageData(id, 0, 0);
  return c;
}

export function invert(src: HTMLCanvasElement) {
  const { c, x, id, d } = pixels(src);
  for (let i = 0; i < d.length; i += 4) {
    d[i] = 255 - d[i];
    d[i + 1] = 255 - d[i + 1];
    d[i + 2] = 255 - d[i + 2];
  }
  x.putImageData(id, 0, 0);
  return c;
}

export function sepia(src: HTMLCanvasElement) {
  const { c, x, id, d } = pixels(src);
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i],
      g = d[i + 1],
      b = d[i + 2];
    d[i] = clamp(0.393 * r + 0.769 * g + 0.189 * b);
    d[i + 1] = clamp(0.349 * r + 0.686 * g + 0.168 * b);
    d[i + 2] = clamp(0.272 * r + 0.534 * g + 0.131 * b);
  }
  x.putImageData(id, 0, 0);
  return c;
}

/** Brightness, contrast and saturation, each -100..100. Warmth shifts red against blue. */
export function adjust(src: HTMLCanvasElement, o: { brightness?: number; contrast?: number; saturation?: number; warmth?: number }) {
  const { c, x, id, d } = pixels(src);
  const b = (o.brightness ?? 0) * 2.55;
  const ct = (o.contrast ?? 0) * 2.55;
  const cf = (259 * (ct + 255)) / (255 * (259 - ct));
  const s = 1 + (o.saturation ?? 0) / 100;
  const w = (o.warmth ?? 0) * 0.4;
  for (let i = 0; i < d.length; i += 4) {
    let r = cf * (d[i] + b - 128) + 128;
    let g = cf * (d[i + 1] + b - 128) + 128;
    let bl = cf * (d[i + 2] + b - 128) + 128;
    const l = 0.299 * r + 0.587 * g + 0.114 * bl;
    r = l + (r - l) * s + w;
    g = l + (g - l) * s;
    bl = l + (bl - l) * s - w;
    d[i] = clamp(r);
    d[i + 1] = clamp(g);
    d[i + 2] = clamp(bl);
  }
  x.putImageData(id, 0, 0);
  return c;
}

/** One horizontal + vertical box blur pass over all four channels. */
function boxPass(d: Uint8ClampedArray, w: number, h: number, r: number) {
  const tmp = new Float32Array(d.length);
  const win = r * 2 + 1;
  // horizontal
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let ch = 0; ch < 4; ch++) {
      let acc = 0;
      for (let k = -r; k <= r; k++) acc += d[row + Math.min(w - 1, Math.max(0, k)) * 4 + ch];
      for (let xx = 0; xx < w; xx++) {
        tmp[row + xx * 4 + ch] = acc / win;
        const add = Math.min(w - 1, xx + r + 1);
        const sub = Math.max(0, xx - r);
        acc += d[row + add * 4 + ch] - d[row + sub * 4 + ch];
      }
    }
  }
  // vertical
  for (let xx = 0; xx < w; xx++) {
    for (let ch = 0; ch < 4; ch++) {
      let acc = 0;
      for (let k = -r; k <= r; k++) acc += tmp[Math.min(h - 1, Math.max(0, k)) * w * 4 + xx * 4 + ch];
      for (let y = 0; y < h; y++) {
        d[y * w * 4 + xx * 4 + ch] = acc / win;
        const add = Math.min(h - 1, y + r + 1);
        const sub = Math.max(0, y - r);
        acc += tmp[add * w * 4 + xx * 4 + ch] - tmp[sub * w * 4 + xx * 4 + ch];
      }
    }
  }
}

/** Near-Gaussian blur: three box passes. `radius` in pixels. */
export function blur(src: HTMLCanvasElement, radius: number) {
  const r = Math.max(0, Math.round(radius / 1.7));
  if (r < 1) return drawTo(src, src.width, src.height);
  // Very large radii on big photos: blur a smaller copy and scale back up. Visually identical, much faster.
  const f = Math.min(1, 12 / r);
  const small = f < 1 ? drawTo(src, src.width * f, src.height * f) : src;
  const { c, x, id, d } = pixels(small);
  const rr = Math.max(1, Math.round(r * f));
  for (let p = 0; p < 3; p++) boxPass(d, c.width, c.height, rr);
  x.putImageData(id, 0, 0);
  return f < 1 ? drawTo(c, src.width, src.height) : c;
}

/** Unsharp mask. `amount` 0..3, radius in pixels. */
export function sharpen(src: HTMLCanvasElement, amount = 1, radius = 1.5) {
  const soft = blur(src, Math.max(1.7, radius * 1.7));
  const sd = ctx2d(soft).getImageData(0, 0, soft.width, soft.height).data;
  const { c, x, id, d } = pixels(src);
  for (let i = 0; i < d.length; i += 4) {
    d[i] = clamp(d[i] + (d[i] - sd[i]) * amount);
    d[i + 1] = clamp(d[i + 1] + (d[i + 1] - sd[i + 1]) * amount);
    d[i + 2] = clamp(d[i + 2] + (d[i + 2] - sd[i + 2]) * amount);
  }
  x.putImageData(id, 0, 0);
  return c;
}

/** Block mosaic. `block` is the size of one block in pixels. */
export function pixelate(src: HTMLCanvasElement, block: number) {
  const b = Math.max(1, Math.round(block));
  const w = Math.max(1, Math.round(src.width / b));
  const h = Math.max(1, Math.round(src.height / b));
  const small = drawTo(src, w, h);
  const c = canvas(src.width, src.height);
  const x = c.getContext('2d')!;
  x.imageSmoothingEnabled = false;
  x.drawImage(small, 0, 0, c.width, c.height);
  return c;
}

/** Reduces each channel to `levels` steps, the flat look of pixel art and posters. */
export function posterize(src: HTMLCanvasElement, levels = 6) {
  const { c, x, id, d } = pixels(src);
  const step = 255 / Math.max(1, levels - 1);
  for (let i = 0; i < d.length; i += 4) {
    d[i] = Math.round(d[i] / step) * step;
    d[i + 1] = Math.round(d[i + 1] / step) * step;
    d[i + 2] = Math.round(d[i + 2] / step) * step;
  }
  x.putImageData(id, 0, 0);
  return c;
}

/** Streak along an angle, like a moving camera. `distance` in pixels. */
export function motionBlur(src: HTMLCanvasElement, distance: number, angle = 0) {
  const c = drawTo(src, src.width, src.height);
  const x = ctx2d(c);
  const n = Math.min(48, Math.max(2, Math.round(distance / 2)));
  const rad = (angle * Math.PI) / 180;
  const dx = Math.cos(rad) * distance;
  const dy = Math.sin(rad) * distance;
  // Running average: copy k is drawn at alpha 1/k, which weights all copies equally.
  for (let k = 1; k <= n; k++) {
    const t = k / n - 0.5;
    x.globalAlpha = 1 / (k + 1);
    x.drawImage(src, dx * t, dy * t);
  }
  x.globalAlpha = 1;
  return c;
}

/** Rounded rectangle clip on a transparent canvas. `radius` in pixels. */
export function roundCorners(src: HTMLCanvasElement, radius: number) {
  const c = canvas(src.width, src.height);
  const x = ctx2d(c);
  const r = Math.min(radius, src.width / 2, src.height / 2);
  x.beginPath();
  x.roundRect(0, 0, c.width, c.height, r);
  x.clip();
  x.drawImage(src, 0, 0);
  return c;
}

/** Solid frame around the image. */
export function border(src: HTMLCanvasElement, size: number, color: string) {
  const b = Math.max(0, Math.round(size));
  const c = canvas(src.width + b * 2, src.height + b * 2);
  const x = ctx2d(c);
  x.fillStyle = color;
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(src, b, b);
  return c;
}

/**
 * Places the whole image on a canvas of the given aspect without cropping.
 * `bg` is a colour, "blur" (a blurred, zoomed copy of the photo) or "transparent".
 * `scale` below 1 shrinks the photo further inside the frame (zoom out).
 */
export function fitOnCanvas(src: HTMLCanvasElement, aspect: number | null, bg: string, scale = 1) {
  const a = aspect ?? src.width / src.height;
  let W = src.width;
  let H = W / a;
  if (H < src.height) {
    H = src.height;
    W = H * a;
  }
  const c = canvas(W, H);
  const x = ctx2d(c);
  if (bg === 'blur') {
    const s = Math.max(c.width / src.width, c.height / src.height);
    const cover = drawTo(src, src.width * s, src.height * s);
    const soft = blur(cover, Math.max(c.width, c.height) / 25);
    x.drawImage(soft, (c.width - soft.width) / 2, (c.height - soft.height) / 2);
  } else if (bg !== 'transparent') {
    x.fillStyle = bg;
    x.fillRect(0, 0, c.width, c.height);
  }
  const fit = Math.min(c.width / src.width, c.height / src.height) * scale;
  const dw = src.width * fit;
  const dh = src.height * fit;
  x.drawImage(src, (c.width - dw) / 2, (c.height - dh) / 2, dw, dh);
  return c;
}
