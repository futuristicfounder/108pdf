/*
 * Lossy PNG compression, the way TinyPNG does it: reduce the picture to at most 256 colours
 * (median cut, then Floyd-Steinberg dithering so gradients stay smooth) and save it as an
 * 8-bit palette PNG. Transparency is kept. Typically 50-80% smaller than a full-colour PNG.
 */

type Box = { lo: number; hi: number };

const KEY_BITS = 5;
const CH = 1 << KEY_BITS; // 32 levels per channel
const keyOf = (r: number, g: number, b: number, a: number) => ((r >> 3) << 15) | ((g >> 3) << 10) | ((b >> 3) << 5) | (a >> 3);

/** Builds a palette of up to `max` colours from the image's colour histogram (median cut). */
function palette(data: Uint8ClampedArray, max: number): Uint8Array {
  const counts = new Uint32Array(1 << 20);
  const sums = new Float64Array(4 << 20);
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    // Fully transparent pixels all map to one bucket; their colour does not matter.
    const k = a === 0 ? 0 : keyOf(data[i], data[i + 1], data[i + 2], a);
    counts[k]++;
    const s = k * 4;
    sums[s] += a ? data[i] : 0;
    sums[s + 1] += a ? data[i + 1] : 0;
    sums[s + 2] += a ? data[i + 2] : 0;
    sums[s + 3] += a;
  }
  const keys: number[] = [];
  for (let k = 0; k < counts.length; k++) if (counts[k]) keys.push(k);
  const chan = (k: number, c: number) => (k >> (15 - c * 5)) & (CH - 1);
  const arr = Uint32Array.from(keys);
  const boxes: Box[] = [{ lo: 0, hi: arr.length }];
  const stats = (b: Box) => {
    const mn = [CH, CH, CH, CH];
    const mx = [-1, -1, -1, -1];
    let n = 0;
    for (let i = b.lo; i < b.hi; i++) {
      const k = arr[i];
      n += counts[k];
      for (let c = 0; c < 4; c++) {
        const v = chan(k, c);
        if (v < mn[c]) mn[c] = v;
        if (v > mx[c]) mx[c] = v;
      }
    }
    let axis = 0;
    let span = -1;
    for (let c = 0; c < 4; c++) if (mx[c] - mn[c] > span) ((span = mx[c] - mn[c]), (axis = c));
    return { n, axis, span };
  };
  while (boxes.length < max) {
    // Split the box with the most pixels times colour spread.
    let best = -1;
    let bestScore = 0;
    let bestStats = { n: 0, axis: 0, span: 0 };
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].hi - boxes[i].lo < 2) continue;
      const st = stats(boxes[i]);
      const score = st.n * (st.span + 1);
      if (st.span > 0 && score > bestScore) ((bestScore = score), (best = i), (bestStats = st));
    }
    if (best < 0) break;
    const b = boxes[best];
    const sub = arr.subarray(b.lo, b.hi).sort((x, y) => chan(x, bestStats.axis) - chan(y, bestStats.axis));
    let acc = 0;
    let cut = b.lo + 1;
    for (let i = 0; i < sub.length; i++) {
      acc += counts[sub[i]];
      if (acc >= bestStats.n / 2) {
        cut = Math.min(b.hi - 1, Math.max(b.lo + 1, b.lo + i + 1));
        break;
      }
    }
    boxes.splice(best, 1, { lo: b.lo, hi: cut }, { lo: cut, hi: b.hi });
  }
  const pal = new Uint8Array(boxes.length * 4);
  boxes.forEach((b, j) => {
    let n = 0;
    const t = [0, 0, 0, 0];
    for (let i = b.lo; i < b.hi; i++) {
      const k = arr[i];
      n += counts[k];
      for (let c = 0; c < 4; c++) t[c] += sums[k * 4 + c];
    }
    const a = t[3] / n;
    for (let c = 0; c < 3; c++) pal[j * 4 + c] = Math.min(255, Math.round(t[c] / n));
    pal[j * 4 + 3] = Math.round(a);
  });
  return pal;
}

/** Maps every pixel to the palette with Floyd-Steinberg error diffusion. */
function remap(img: ImageData, pal: Uint8Array, dither: boolean): Uint8Array {
  const { width: w, height: h, data } = img;
  const n = pal.length / 4;
  const out = new Uint8Array(w * h);
  const cache = new Int16Array(1 << 20).fill(-1);
  const nearest = (r: number, g: number, b: number, a: number) => {
    const k = keyOf(r, g, b, a);
    let idx = cache[k];
    if (idx >= 0) return idx;
    let best = Infinity;
    for (let j = 0; j < n; j++) {
      const dr = pal[j * 4] - r;
      const dg = pal[j * 4 + 1] - g;
      const db = pal[j * 4 + 2] - b;
      const da = pal[j * 4 + 3] - a;
      const d = dr * dr * 2 + dg * dg * 4 + db * db * 3 + da * da * 3;
      if (d < best) ((best = d), (idx = j));
    }
    cache[k] = idx;
    return idx;
  };
  // Error buffers for the current and next row (RGBA).
  let cur = new Float32Array((w + 2) * 4);
  let nxt = new Float32Array((w + 2) * 4);
  const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const e = (x + 1) * 4;
      const r = clamp(data[i] + cur[e]);
      const g = clamp(data[i + 1] + cur[e + 1]);
      const b = clamp(data[i + 2] + cur[e + 2]);
      const a = clamp(data[i + 3] + cur[e + 3]);
      const j = data[i + 3] === 0 ? nearest(0, 0, 0, 0) : nearest(r, g, b, a);
      out[y * w + x] = j;
      if (!dither) continue;
      const er = [r - pal[j * 4], g - pal[j * 4 + 1], b - pal[j * 4 + 2], a - pal[j * 4 + 3]];
      for (let c = 0; c < 4; c++) {
        const v = er[c] * 0.85; // slightly damped: less noise, still smooth gradients
        cur[e + 4 + c] += (v * 7) / 16;
        nxt[e - 4 + c] += (v * 3) / 16;
        nxt[e + c] += (v * 5) / 16;
        nxt[e + 4 + c] += v / 16;
      }
    }
    [cur, nxt] = [nxt, cur];
    nxt.fill(0);
  }
  return out;
}

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const v = new DataView(out.buffer);
  v.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  let c = 0xffffffff;
  for (let i = 4; i < 8 + data.length; i++) c = CRC[(c ^ out[i]) & 255] ^ (c >>> 8);
  v.setUint32(8 + data.length, (c ^ 0xffffffff) >>> 0);
  return out;
}

async function zlib(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Encodes the canvas as a palette PNG with at most `colors` colours. */
export async function quantizePng(c: HTMLCanvasElement, colors = 256, dither = true): Promise<Blob> {
  const x = c.getContext('2d')!;
  const img = x.getImageData(0, 0, c.width, c.height);
  const pal = palette(img.data, Math.max(2, Math.min(256, colors)));
  const idx = remap(img, pal, dither);
  const n = pal.length / 4;
  const { width: w, height: h } = img;
  const raw = new Uint8Array((w + 1) * h);
  for (let y = 0; y < h; y++) raw.set(idx.subarray(y * w, y * w + w), y * (w + 1) + 1);
  const ihdr = new Uint8Array(13);
  const hv = new DataView(ihdr.buffer);
  hv.setUint32(0, w);
  hv.setUint32(4, h);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 3; // indexed colour
  const plte = new Uint8Array(n * 3);
  const trns = new Uint8Array(n);
  let hasAlpha = false;
  for (let j = 0; j < n; j++) {
    plte.set(pal.subarray(j * 4, j * 4 + 3), j * 3);
    trns[j] = pal[j * 4 + 3];
    if (trns[j] < 255) hasAlpha = true;
  }
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('PLTE', plte),
    ...(hasAlpha ? [chunk('tRNS', trns)] : []),
    chunk('IDAT', await zlib(raw)),
    chunk('IEND', new Uint8Array(0)),
  ];
  return new Blob(parts, { type: 'image/png' });
}
