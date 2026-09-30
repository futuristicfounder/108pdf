import { tr } from './i18n-client';
import { decodeToCanvas, sniff } from './decode';

/* Image helpers shared by every image engine. All work happens on the main thread with <canvas>. */

export type Mime = 'image/jpeg' | 'image/png' | 'image/webp';

export const KB = 1024;

export function mimeFor(format: string | undefined, file?: File): Mime {
  if (format === 'png') return 'image/png';
  if (format === 'webp') return 'image/webp';
  if (format === 'jpeg') return 'image/jpeg';
  // 'keep': match the input when the browser can encode it
  if (file?.type === 'image/png') return 'image/png';
  if (file?.type === 'image/webp') return 'image/webp';
  // GIF and ICO are usually graphics with transparency: PNG keeps it, JPG would not.
  if (file?.type === 'image/gif' || file?.type === 'image/x-icon') return 'image/png';
  return 'image/jpeg';
}

export function extFor(mime: Mime) {
  return mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
}

export function baseName(name: string) {
  return name.replace(/\.[^.]+$/, '') || 'image';
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  // One decimal below 100 KB so 19.6 KB never displays as "20 KB" next to an "under 20 KB" check.
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 100 * 1024 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

export type Drawable = ImageBitmap | HTMLImageElement;

export async function loadImage(file: Blob): Promise<Drawable> {
  // HEIC, TIFF and SVG need their own decoder; everything else the browser draws itself.
  const kind = await sniff(file);
  if (kind === 'heic' || kind === 'tiff' || kind === 'svg') {
    const c = await decodeToCanvas(file, kind, (file as File).name ?? '');
    const bmp = await createImageBitmap(c);
    c.width = c.height = 1;
    return bmp;
  }
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      /* fall through to <img>, e.g. for some AVIF/BMP edge cases */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new Error(tr('errNotImage'));
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export function dims(img: Drawable) {
  return 'naturalWidth' in img ? { w: img.naturalWidth, h: img.naturalHeight } : { w: img.width, h: img.height };
}

export function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export function ctx2d(c: HTMLCanvasElement) {
  const x = c.getContext('2d', { alpha: true });
  if (!x) throw new Error(tr('errCanvas'));
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = 'high';
  return x;
}

/** Draws `src` into a new canvas, optionally filling a background (needed for JPEG). */
export function drawTo(
  src: CanvasImageSource,
  w: number,
  h: number,
  opts: { sx?: number; sy?: number; sw?: number; sh?: number; dx?: number; dy?: number; dw?: number; dh?: number; bg?: string | null } = {},
) {
  const c = canvas(w, h);
  const x = ctx2d(c);
  if (opts.bg) {
    x.fillStyle = opts.bg;
    x.fillRect(0, 0, c.width, c.height);
  }
  const sw = opts.sw ?? (src as any).width;
  const sh = opts.sh ?? (src as any).height;
  x.drawImage(src, opts.sx ?? 0, opts.sy ?? 0, sw, sh, opts.dx ?? 0, opts.dy ?? 0, opts.dw ?? c.width, opts.dh ?? c.height);
  return c;
}

/** Multi-step downscale keeps detail when shrinking by more than 2x. */
export function resample(src: HTMLCanvasElement | Drawable, w: number, h: number, bg: string | null = null): HTMLCanvasElement {
  let cur: CanvasImageSource = src;
  let { w: cw, h: ch } = 'getContext' in src ? { w: src.width, h: src.height } : dims(src as Drawable);
  while (cw / 2 > w && ch / 2 > h) {
    cw = Math.round(cw / 2);
    ch = Math.round(ch / 2);
    cur = drawTo(cur, cw, ch);
  }
  return drawTo(cur, w, h, { bg });
}

export function toBlob(c: HTMLCanvasElement, type: Mime, quality?: number): Promise<Blob> {
  return new Promise((res, rej) =>
    c.toBlob((b) => (b ? res(b) : rej(new Error(tr('errEncode')))), type, quality),
  );
}

/* ---------------- JPEG byte-level helpers ---------------- */

/** Writes DPI into the JFIF APP0 header (inserting one if missing). Portals like PAN read this. */
export async function setJpegDpi(blob: Blob, dpi: number): Promise<Blob> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return blob;
  const d = Math.max(1, Math.min(65535, Math.round(dpi)));
  const isJfif = buf[2] === 0xff && buf[3] === 0xe0 && buf[6] === 0x4a && buf[7] === 0x46 && buf[8] === 0x49 && buf[9] === 0x46;
  if (isJfif) {
    buf[13] = 1; // units: dots per inch
    buf[14] = d >> 8;
    buf[15] = d & 255;
    buf[16] = d >> 8;
    buf[17] = d & 255;
    return new Blob([buf], { type: 'image/jpeg' });
  }
  const app0 = new Uint8Array([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, d >> 8, d & 255, d >> 8, d & 255, 0x00, 0x00]);
  return new Blob([buf.subarray(0, 2), app0, buf.subarray(2)], { type: 'image/jpeg' });
}

/** Adds JPEG comment segments so a too-small file reaches a portal's minimum size. Image data is untouched. */
export async function padJpeg(blob: Blob, minBytes: number): Promise<Blob> {
  const missing = minBytes - blob.size;
  if (missing <= 0) return blob;
  const buf = new Uint8Array(await blob.arrayBuffer());
  // insert after SOI + APP0 when present
  let at = 2;
  if (buf[2] === 0xff && buf[3] === 0xe0) at = 4 + ((buf[4] << 8) | buf[5]);
  const parts: BlobPart[] = [buf.subarray(0, at)];
  let left = missing + 64;
  while (left > 0) {
    const payload = Math.min(65533, Math.max(1, left - 4));
    const seg = new Uint8Array(4 + payload);
    seg[0] = 0xff;
    seg[1] = 0xfe;
    seg[2] = (payload + 2) >> 8;
    seg[3] = (payload + 2) & 255;
    seg.fill(0x20, 4);
    parts.push(seg);
    left -= seg.length;
  }
  parts.push(buf.subarray(at));
  return new Blob(parts, { type: 'image/jpeg' });
}

/**
 * Grows a JPEG to exactly `bytes` with comment segments. Needs at least 4 missing bytes,
 * since the smallest comment segment is 4 bytes long. Image data is untouched.
 */
export async function padJpegExact(blob: Blob, bytes: number): Promise<Blob> {
  let left = bytes - blob.size;
  if (left <= 0) return blob;
  if (left < 4) throw new Error(tr('errEncode'));
  const buf = new Uint8Array(await blob.arrayBuffer());
  let at = 2;
  if (buf[2] === 0xff && buf[3] === 0xe0) at = 4 + ((buf[4] << 8) | buf[5]);
  const parts: BlobPart[] = [buf.subarray(0, at)];
  while (left > 0) {
    let len = Math.min(left, 65537);
    // Never leave 1 to 3 bytes over, they cannot form a segment.
    if (left - len > 0 && left - len < 4) len -= 4;
    const seg = new Uint8Array(len);
    seg[0] = 0xff;
    seg[1] = 0xfe;
    seg[2] = (len - 2) >> 8;
    seg[3] = (len - 2) & 255;
    seg.fill(0x20, 4);
    parts.push(seg);
    left -= len;
  }
  parts.push(buf.subarray(at));
  return new Blob(parts, { type: 'image/jpeg' });
}

export interface EncodeResult {
  blob: Blob;
  width: number;
  height: number;
  quality: number;
  scaled: boolean;
  padded: boolean;
}

/**
 * Encodes to the highest quality that is <= maxBytes, scaling down if needed.
 * Lands above minBytes by raising quality, then by padding (JPEG only).
 */
export async function encodeToTarget(
  src: HTMLCanvasElement,
  opts: { type: Mime; maxBytes?: number; minBytes?: number; quality?: number; allowScale?: boolean; dpi?: number },
): Promise<EncodeResult> {
  const { type, maxBytes, minBytes = 0, allowScale = true } = opts;
  const lossy = type !== 'image/png';
  let c = src;
  let scaled = false;
  const finish = async (blob: Blob, q: number): Promise<EncodeResult> => {
    let out = blob;
    let padded = false;
    if (type === 'image/jpeg' && opts.dpi) out = await setJpegDpi(out, opts.dpi);
    if (type === 'image/jpeg' && minBytes && out.size < minBytes) {
      out = await padJpeg(out, minBytes);
      padded = true;
    }
    return { blob: out, width: c.width, height: c.height, quality: q, scaled, padded };
  };

  if (!maxBytes) {
    const q = lossy ? (opts.quality ?? 0.82) : 1;
    let blob = await toBlob(c, type, q);
    if (minBytes && blob.size < minBytes && lossy) blob = await toBlob(c, type, 1);
    return finish(blob, q);
  }

  // Leave headroom for the DPI header and portal rounding.
  const cap = Math.floor(maxBytes * 0.985) - 32;
  const bg = type === 'image/jpeg' ? '#fff' : null;

  if (!lossy) {
    for (let pass = 0; pass < 8; pass++) {
      const b = await toBlob(c, type);
      if (b.size <= cap || !allowScale) return finish(b, 1);
      c = resample(c, c.width * Math.max(0.5, Math.sqrt(cap / b.size) * 0.95), c.height * Math.max(0.5, Math.sqrt(cap / b.size) * 0.95));
      scaled = true;
    }
    throw new Error(tr('errReach', { size: formatBytes(maxBytes) }));
  }

  const hi = await toBlob(c, type, 0.92);
  if (hi.size <= cap) {
    if (minBytes && hi.size < minBytes) {
      const max = await toBlob(c, type, 1);
      if (max.size <= cap) return finish(max, 1);
    }
    return finish(hi, 0.92);
  }

  // One probe at a mid quality tells us roughly how many pixels fit the budget,
  // so the quality search below runs on an already-small canvas (fast on phones).
  if (allowScale) {
    const probe = await toBlob(c, type, 0.72);
    if (probe.size > cap) {
      const f = Math.max(0.02, Math.sqrt(cap / probe.size) * 0.98);
      c = resample(c, c.width * f, c.height * f, bg);
      scaled = true;
    }
  }

  for (let pass = 0; pass < 8; pass++) {
    let lo = 0.1;
    let hiQ = 0.92;
    let best: { blob: Blob; q: number } | null = null;
    const top = await toBlob(c, type, hiQ);
    if (top.size <= cap) best = { blob: top, q: hiQ };
    else {
      const floor = await toBlob(c, type, lo);
      if (floor.size <= cap) {
        best = { blob: floor, q: lo };
        for (let i = 0; i < 6; i++) {
          const mid = (lo + hiQ) / 2;
          const b = await toBlob(c, type, mid);
          if (b.size <= cap) {
            best = { blob: b, q: mid };
            lo = mid;
          } else hiQ = mid;
        }
      }
    }
    // Very low quality looks worse than a slightly smaller image, so prefer scaling below q=0.4.
    if (best && (best.q >= 0.4 || !allowScale || c.width < 160)) {
      if (minBytes && best.blob.size < minBytes && best.q < 0.92) {
        const up = await toBlob(c, type, 1);
        if (up.size <= cap) return finish(up, 1);
      }
      return finish(best.blob, best.q);
    }
    if (!allowScale) throw new Error(tr('errReachDims', { size: formatBytes(maxBytes) }));
    c = resample(c, c.width * 0.85, c.height * 0.85, bg);
    scaled = true;
  }
  throw new Error(tr('errReach', { size: formatBytes(maxBytes) }));
}

/** Portals disagree on whether 1 KB is 1000 or 1024 bytes, so satisfy both. */
export const maxBytesFor = (kb: number) => Math.floor(kb * 1000);
export const minBytesFor = (kb: number) => (kb > 0 ? Math.ceil(kb * 1024 * 1.01) : 0);
