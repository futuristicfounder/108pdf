import { tr } from './i18n-client';

/*
 * Universal image input. Every image tool accepts any common picture, whatever its extension
 * or MIME type says: the real format is sniffed from the first bytes, and formats the browser
 * cannot draw by itself (HEIC/HEIF from iPhones, TIFF from scanners, SVG) are decoded here and
 * handed on as an ordinary JPG or PNG, so every tool, preview and cropper just works.
 */

export type ImageKind = 'jpeg' | 'png' | 'gif' | 'webp' | 'bmp' | 'ico' | 'avif' | 'heic' | 'tiff' | 'svg';
export type FileKind = ImageKind | 'pdf' | null;

const MIME: Record<ImageKind, string> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  avif: 'image/avif',
  heic: 'image/heic',
  tiff: 'image/tiff',
  svg: 'image/svg+xml',
};

/** Formats every current browser decodes natively with createImageBitmap / <img>. */
const NATIVE = new Set<ImageKind>(['jpeg', 'png', 'gif', 'webp', 'bmp', 'ico', 'avif']);

export const mimeOfKind = (k: ImageKind) => MIME[k];
export const isImageKind = (k: FileKind): k is ImageKind => !!k && k !== 'pdf';

/** Detects the real format from the file's first bytes. */
export async function sniff(blob: Blob): Promise<FileKind> {
  const b = new Uint8Array(await blob.slice(0, 512).arrayBuffer());
  const at = (i: number, ...xs: number[]) => xs.every((x, k) => b[i + k] === x);
  const ascii = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
  if (at(0, 0xff, 0xd8, 0xff)) return 'jpeg';
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return 'png';
  if (ascii(0, 4) === 'GIF8') return 'gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return 'webp';
  if (ascii(0, 2) === 'BM') return 'bmp';
  if (at(0, 0, 0, 1, 0) || at(0, 0, 0, 2, 0)) return 'ico';
  if (at(0, 0x49, 0x49, 0x2a, 0) || at(0, 0x4d, 0x4d, 0, 0x2a)) return 'tiff';
  if (ascii(0, 5) === '%PDF-') return 'pdf';
  if (ascii(4, 4) === 'ftyp') {
    // ISO-BMFF: the major brand plus compatible brands tell AVIF from HEIC.
    const size = Math.min(b.length, (b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]);
    const brands: string[] = [];
    for (let i = 8; i + 4 <= size; i += 4) if (i !== 12) brands.push(ascii(i, 4));
    if (brands.some((x) => x === 'avif' || x === 'avis')) return 'avif';
    if (brands.some((x) => /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(x))) return 'heic';
    return null;
  }
  // SVG: text that contains an <svg element near the start (after any XML prolog or comments).
  const head = new TextDecoder().decode(b).replace(/^﻿/, '').trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*|<!DOCTYPE[^>]*>\s*)*<svg[\s>]/i.test(head)) return 'svg';
  return null;
}

/* ------------------------------------------------------------------ */
/* HEIC                                                                */
/* ------------------------------------------------------------------ */

export async function decodeHeic(blob: Blob, name = ''): Promise<ImageBitmap> {
  const { heicTo } = await import('heic-to');
  try {
    return await heicTo({ blob, type: 'bitmap' });
  } catch {
    throw new Error(tr('errHeic', { name }));
  }
}

/* ------------------------------------------------------------------ */
/* SVG                                                                 */
/* ------------------------------------------------------------------ */

function svgSize(doc: Document) {
  const el = doc.documentElement;
  const vb = (el.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  const pw = parseFloat(el.getAttribute('width') ?? '');
  const ph = parseFloat(el.getAttribute('height') ?? '');
  const hasPx = (a: string | null) => a && !/%$/.test(a.trim());
  if (hasPx(el.getAttribute('width')) && hasPx(el.getAttribute('height')) && pw > 0 && ph > 0) return { w: pw, h: ph };
  if (vb.length === 4 && vb[2] > 0 && vb[3] > 0) return { w: vb[2], h: vb[3] };
  return { w: 300, h: 150 };
}

/**
 * Rasterises SVG markup at `width` px (0 = its own size). The markup is rewritten with explicit
 * pixel dimensions so the browser draws it sharply instead of scaling a small bitmap.
 */
export async function rasteriseSvg(text: string, width = 0) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  if (doc.querySelector('parsererror') || doc.documentElement.nodeName.toLowerCase() !== 'svg') throw new Error(tr('errSvg'));
  const { w, h } = svgSize(doc);
  const el = doc.documentElement;
  if (!el.getAttribute('viewBox')) el.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const W = Math.max(1, Math.round(width || w));
  const H = Math.max(1, Math.round((W * h) / w));
  el.setAttribute('width', String(W));
  el.setAttribute('height', String(H));
  if (!el.getAttribute('xmlns')) el.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(doc)], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { img, W, H, natural: { w, h } };
  } catch {
    throw new Error(tr('errSvg'));
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/* ------------------------------------------------------------------ */
/* TIFF (baseline: none, LZW, PackBits, Deflate; 1/4/8/16-bit)          */
/* ------------------------------------------------------------------ */

function lzw(src: Uint8Array, expected: number): Uint8Array {
  const out = new Uint8Array(expected);
  const prefix = new Int32Array(4096);
  const suffix = new Uint8Array(4096);
  const first = new Uint8Array(4096);
  const len = new Int32Array(4096);
  for (let i = 0; i < 256; i++) {
    prefix[i] = -1;
    suffix[i] = first[i] = i;
    len[i] = 1;
  }
  let next = 258;
  let width = 9;
  let old = -1;
  let op = 0;
  let pos = 0;
  const total = src.length * 8;
  const emit = (code: number) => {
    const n = len[code];
    let end = op + n - 1;
    for (let c = code; c >= 0 && end >= op; c = prefix[c]) {
      if (end < expected) out[end] = suffix[c];
      end--;
    }
    op += n;
  };
  while (pos + width <= total && op < expected) {
    let code = 0;
    for (let i = 0; i < width; i++, pos++) code = (code << 1) | ((src[pos >> 3] >> (7 - (pos & 7))) & 1);
    if (code === 257) break;
    if (code === 256) {
      next = 258;
      width = 9;
      old = -1;
      continue;
    }
    if (old === -1) {
      emit(code);
      old = code;
      continue;
    }
    if (code < next) {
      emit(code);
      if (next < 4096) {
        prefix[next] = old;
        suffix[next] = first[code];
        first[next] = first[old];
        len[next] = len[old] + 1;
        next++;
      }
    } else {
      if (next < 4096) {
        prefix[next] = old;
        suffix[next] = first[old];
        first[next] = first[old];
        len[next] = len[old] + 1;
        next++;
      }
      emit(next - 1);
    }
    old = code;
    if (next >= (1 << width) - 1 && width < 12) width++;
  }
  return out;
}

function packbits(src: Uint8Array, expected: number): Uint8Array {
  const out = new Uint8Array(expected);
  let i = 0;
  let o = 0;
  while (i < src.length && o < expected) {
    const n = (src[i++] << 24) >> 24;
    if (n >= 0) {
      for (let k = 0; k <= n && i < src.length; k++) out[o++] = src[i++];
    } else if (n !== -128) {
      const v = src[i++];
      for (let k = 0; k < 1 - n; k++) out[o++] = v;
    }
  }
  return out;
}

async function inflate(src: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([src]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function decodeTiff(buf: ArrayBuffer): Promise<ImageData> {
  const v = new DataView(buf);
  const bytes = new Uint8Array(buf);
  const le = v.getUint16(0) === 0x4949;
  const u16 = (o: number) => v.getUint16(o, le);
  const u32 = (o: number) => v.getUint32(o, le);
  if (u16(2) !== 42) throw new Error(tr('errNotImage'));
  const ifd = u32(4);
  const n = u16(ifd);
  const SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };
  const tags = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const e = ifd + 2 + i * 12;
    const tag = u16(e);
    const type = u16(e + 2);
    const count = u32(e + 4);
    const sz = SIZE[type] ?? 1;
    const off = sz * count <= 4 ? e + 8 : u32(e + 8);
    const vals: number[] = [];
    for (let k = 0; k < Math.min(count, 1 << 20); k++) {
      const p = off + k * sz;
      vals.push(type === 3 || type === 8 ? u16(p) : type === 4 || type === 9 ? u32(p) : type === 5 ? u32(p) / (u32(p + 4) || 1) : bytes[p]);
    }
    tags.set(tag, vals);
  }
  const g = (t: number, d?: number) => tags.get(t)?.[0] ?? d;
  const W = g(256)!;
  const H = g(257)!;
  const bps = g(258, 1)!;
  const comp = g(259, 1)!;
  const photo = g(262, 1)!;
  const spp = g(277, 1)!;
  const predictor = g(317, 1)!;
  const planar = g(284, 1)!;
  const sampleFormat = g(339, 1)!;
  if (!W || !H) throw new Error(tr('errNotImage'));
  if (comp === 7) return decodeJpegTiff(bytes, tags, W, H);
  if (planar !== 1 || ![1, 5, 8, 32773, 32946].includes(comp) || ![1, 2, 4, 8, 16].includes(bps) || sampleFormat === 3) {
    throw new Error(tr('errTiff'));
  }

  const tiled = tags.has(322);
  const cw = tiled ? g(322)! : W;
  const ch = tiled ? g(323)! : Math.min(H, g(278, H)!);
  const offsets = tags.get(tiled ? 324 : 273) ?? [];
  const counts = tags.get(tiled ? 325 : 279) ?? [];
  const rowBytes = Math.ceil((cw * spp * bps) / 8);
  const chunkBytes = rowBytes * ch;
  const fullRow = Math.ceil((W * spp * bps) / 8);
  const full = new Uint8Array(fullRow * H);
  const across = Math.ceil(W / cw);

  for (let k = 0; k < offsets.length; k++) {
    const raw = bytes.subarray(offsets[k], offsets[k] + (counts[k] ?? 0));
    let data: Uint8Array =
      comp === 1 ? raw : comp === 5 ? lzw(raw, chunkBytes) : comp === 32773 ? packbits(raw, chunkBytes) : await inflate(raw);
    if (predictor === 2 && bps >= 8) {
      data = new Uint8Array(data);
      for (let r = 0; r < ch; r++) {
        const base = r * rowBytes;
        if (bps === 8) for (let i = spp; i < cw * spp; i++) data[base + i] = (data[base + i] + data[base + i - spp]) & 255;
        else {
          const dv = new DataView(data.buffer, data.byteOffset + base, rowBytes);
          for (let i = spp; i < cw * spp && i * 2 + 1 < rowBytes; i++) dv.setUint16(i * 2, (dv.getUint16(i * 2, le) + dv.getUint16((i - spp) * 2, le)) & 0xffff, le);
        }
      }
    }
    // Copy the chunk's rows into place in the full image.
    const tx = tiled ? (k % across) * cw : 0;
    const ty = tiled ? Math.floor(k / across) * ch : k * ch;
    const xByte = Math.floor((tx * spp * bps) / 8);
    const copy = Math.min(rowBytes, fullRow - xByte);
    for (let r = 0; r < ch && ty + r < H; r++) full.set(data.subarray(r * rowBytes, r * rowBytes + copy), (ty + r) * fullRow + xByte);
  }

  const sample = (row: number, i: number) => {
    const base = row * fullRow;
    if (bps === 8) return full[base + i];
    if (bps === 16) return full[base + i * 2 + (le ? 1 : 0)];
    if (bps === 4) return ((full[base + (i >> 1)] >> (i & 1 ? 0 : 4)) & 15) * 17;
    if (bps === 2) return ((full[base + (i >> 2)] >> (6 - (i & 3) * 2)) & 3) * 85;
    return (full[base + (i >> 3)] >> (7 - (i & 7))) & 1 ? 255 : 0;
  };
  const cmap = tags.get(320);
  const out = new ImageData(W, H);
  const d = out.data;
  const hasAlpha = spp >= (photo === 2 ? 4 : photo === 5 ? 5 : 2) && tags.has(338);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      const s = x * spp;
      let r: number, gg: number, b: number;
      if (photo === 2) {
        r = sample(y, s);
        gg = sample(y, s + 1);
        b = sample(y, s + 2);
      } else if (photo === 3 && cmap) {
        const idx = bps === 8 ? full[y * fullRow + s] : bps < 8 ? Math.round((sample(y, s) * ((1 << bps) - 1)) / 255) : 0;
        const m = 1 << Math.min(bps, 8);
        r = cmap[idx] >> 8;
        gg = cmap[m + idx] >> 8;
        b = cmap[2 * m + idx] >> 8;
      } else if (photo === 5) {
        const k = sample(y, s + 3);
        r = ((255 - sample(y, s)) * (255 - k)) / 255;
        gg = ((255 - sample(y, s + 1)) * (255 - k)) / 255;
        b = ((255 - sample(y, s + 2)) * (255 - k)) / 255;
      } else if (photo === 0 || photo === 1) {
        const val = sample(y, s);
        r = gg = b = photo === 0 ? 255 - val : val;
      } else throw new Error(tr('errTiff'));
      d[o] = r;
      d[o + 1] = gg;
      d[o + 2] = b;
      d[o + 3] = hasAlpha ? sample(y, s + spp - 1) : 255;
    }
  }
  return out;
}

/** TIFF with JPEG-compressed strips or tiles: each chunk is a JPEG the browser can decode. */
async function decodeJpegTiff(bytes: Uint8Array, tags: Map<number, number[]>, W: number, H: number): Promise<ImageData> {
  const tiled = tags.has(322);
  const cw = tiled ? tags.get(322)![0] : W;
  const ch = tiled ? tags.get(323)![0] : Math.min(H, tags.get(278)?.[0] ?? H);
  const offsets = tags.get(tiled ? 324 : 273) ?? [];
  const counts = tags.get(tiled ? 325 : 279) ?? [];
  const tables = tags.get(347);
  const across = Math.ceil(W / cw);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d')!;
  for (let k = 0; k < offsets.length; k++) {
    let chunk: Uint8Array = bytes.subarray(offsets[k], offsets[k] + (counts[k] ?? 0));
    // Shared quantisation/Huffman tables (JPEGTables) go in front of each chunk's own data.
    if (tables && tables.length > 4) {
      const t = Uint8Array.from(tables);
      const merged = new Uint8Array(t.length - 2 + chunk.length - 2);
      merged.set(t.subarray(0, t.length - 2));
      merged.set(chunk.subarray(2), t.length - 2);
      chunk = merged;
    }
    const bmp = await createImageBitmap(new Blob([chunk], { type: 'image/jpeg' })).catch(() => {
      throw new Error(tr('errTiff'));
    });
    x.drawImage(bmp, tiled ? (k % across) * cw : 0, tiled ? Math.floor(k / across) * ch : k * ch);
    bmp.close();
  }
  return x.getImageData(0, 0, W, H);
}

/* ------------------------------------------------------------------ */
/* Entry points                                                        */
/* ------------------------------------------------------------------ */

/** Decodes a format the browser cannot draw by itself into a canvas. */
export async function decodeToCanvas(blob: Blob, kind: FileKind, name = ''): Promise<HTMLCanvasElement> {
  const c = document.createElement('canvas');
  const x = c.getContext('2d')!;
  if (kind === 'heic') {
    const bmp = await decodeHeic(blob, name);
    c.width = bmp.width;
    c.height = bmp.height;
    x.drawImage(bmp, 0, 0);
    bmp.close();
  } else if (kind === 'tiff') {
    const im = await decodeTiff(await blob.arrayBuffer());
    c.width = im.width;
    c.height = im.height;
    x.putImageData(im, 0, 0);
  } else if (kind === 'svg') {
    const text = await blob.text();
    // Give small vector files enough pixels to be useful as a photo (2000 px on the long side).
    const probe = await rasteriseSvg(text);
    const long = Math.max(probe.natural.w, probe.natural.h);
    const width = long < 2000 ? (probe.natural.w * 2000) / long : 0;
    const { img, W, H } = width ? await rasteriseSvg(text, width) : probe;
    c.width = W;
    c.height = H;
    x.drawImage(img, 0, 0, W, H);
  } else throw new Error(tr('errNotImage'));
  return c;
}

/**
 * Returns a file every image tool can use as it is: native formats come back unchanged
 * (with the MIME type fixed when the name or type was wrong), others are converted to
 * JPG (HEIC photos) or PNG (TIFF, SVG, which may be transparent or line art).
 */
export async function normalizeImage(f: File): Promise<File> {
  const kind = await sniff(f);
  if (!isImageKind(kind)) return f;
  const base = f.name.replace(/\.[^.]+$/, '') || 'image';
  if (NATIVE.has(kind)) return f.type === MIME[kind] ? f : new File([f], f.name, { type: MIME[kind], lastModified: f.lastModified });
  const c = await decodeToCanvas(f, kind, f.name);
  const jpg = kind === 'heic';
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error(tr('errEncode')))), jpg ? 'image/jpeg' : 'image/png', 0.95));
  c.width = c.height = 1;
  return new File([blob], `${base}.${jpg ? 'jpg' : 'png'}`, { type: blob.type, lastModified: f.lastModified });
}
