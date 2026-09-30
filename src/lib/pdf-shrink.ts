import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, PDFRef, type PDFDocument, type PDFObject } from 'pdf-lib';

/*
 * Shrinks a PDF the way desktop tools do: every embedded photo is decoded, scaled down to at
 * most `maxSide` pixels and saved again as JPEG at quality `q`. Text, fonts and vector drawings
 * are untouched, so the result stays sharp, searchable and selectable.
 *
 * Handled: JPEG (DCTDecode) and 8-bit Flate images in RGB or grey, with or without PNG
 * predictors. Anything unusual (CMYK, indexed colours, masks, 16-bit) is left as it is.
 */

export interface ShrinkImage {
  ref: PDFRef;
  dict: PDFDict;
  /** The untouched stream, restored when a pass would not make this image smaller. */
  orig: PDFRawStream;
  /** Original stream size in bytes. */
  size: number;
  w: number;
  h: number;
  /** Decoded pixels, loaded lazily and kept for repeated passes. */
  source: () => Promise<CanvasImageSource | null>;
}

const N = (n: string) => PDFName.of(n);

function num(doc: PDFDocument, o: PDFObject | undefined): number {
  const v = o instanceof PDFRef ? doc.context.lookup(o) : o;
  return v instanceof PDFNumber ? v.asNumber() : NaN;
}

/** Number of colour components for the spaces we can recompress, else 0. */
function components(doc: PDFDocument, cs: PDFObject | undefined): number {
  const v = cs instanceof PDFRef ? doc.context.lookup(cs) : cs;
  if (v === N('DeviceRGB') || v === N('CalRGB')) return 3;
  if (v === N('DeviceGray') || v === N('CalGray')) return 1;
  if (v instanceof PDFArray && v.size() >= 2) {
    const kind = v.get(0);
    if (kind === N('ICCBased')) {
      const s = doc.context.lookup(v.get(1));
      const n = s instanceof PDFRawStream ? num(doc, s.dict.get(N('N'))) : NaN;
      return n === 1 || n === 3 ? n : 0;
    }
    if (kind === N('CalRGB')) return 3;
    if (kind === N('CalGray')) return 1;
  }
  return 0;
}

async function inflate(src: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([src as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Undoes PNG row filters (Predictor >= 10). */
function unpredict(data: Uint8Array, cols: number, bpp: number, rows: number): Uint8Array {
  const stride = cols * bpp;
  const out = new Uint8Array(stride * rows);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < rows; y++) {
    const f = data[y * (stride + 1)];
    const row = data.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let v = row[i] ?? 0;
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[i] = v & 255;
    }
    prev = cur;
  }
  return out;
}

/** Lists the images in `doc` that can be recompressed. */
export function findImages(doc: PDFDocument): ShrinkImage[] {
  const list: ShrinkImage[] = [];
  const smasks = new Set<PDFObject>();
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFRawStream) {
      const m = obj.dict.get(N('SMask'));
      if (m) smasks.add(m);
    }
  }
  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue;
    const d = obj.dict;
    if (d.get(N('Subtype')) !== N('Image') || smasks.has(ref)) continue;
    if (String(d.get(N('ImageMask')) ?? '') === 'true' || d.get(N('Decode')) || d.get(N('Mask'))) continue;
    const w = num(doc, d.get(N('Width')));
    const h = num(doc, d.get(N('Height')));
    const bpc = num(doc, d.get(N('BitsPerComponent')));
    const comps = components(doc, d.get(N('ColorSpace')));
    if (!(w > 0 && h > 0) || !comps) continue;
    const fl = d.get(N('Filter'));
    const filters = fl instanceof PDFArray ? fl.asArray().map(String) : fl ? [String(fl)] : [];
    const bytes = obj.contents;
    if (bytes.length < 8 * 1024) continue; // tiny images: nothing to gain
    let source: ShrinkImage['source'];
    if (filters.length === 1 && filters[0] === '/DCTDecode') {
      source = () => createImageBitmap(new Blob([bytes as BlobPart], { type: 'image/jpeg' })).catch(() => null);
    } else if (filters.length === 1 && filters[0] === '/FlateDecode' && bpc === 8) {
      const parms = d.get(N('DecodeParms'));
      const pd = parms instanceof PDFRef ? doc.context.lookup(parms) : parms;
      const predictor = pd instanceof PDFDict ? num(doc, pd.get(N('Predictor'))) || 1 : 1;
      if (predictor !== 1 && predictor < 10) continue;
      source = async () => {
        try {
          let raw = await inflate(bytes);
          if (predictor >= 10) raw = unpredict(raw, w, comps, h);
          if (raw.length < w * h * comps) return null;
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          const x = c.getContext('2d')!;
          const im = x.createImageData(w, h);
          const px = im.data;
          for (let i = 0, j = 0; i < w * h; i++, j += comps) {
            px[i * 4] = raw[j];
            px[i * 4 + 1] = raw[comps === 3 ? j + 1 : j];
            px[i * 4 + 2] = raw[comps === 3 ? j + 2 : j];
            px[i * 4 + 3] = 255;
          }
          x.putImageData(im, 0, 0);
          return c;
        } catch {
          return null;
        }
      };
    } else continue;
    let cached: Promise<CanvasImageSource | null> | null = null;
    list.push({ ref, dict: d, orig: obj, size: bytes.length, w, h, source: () => (cached ??= source()) });
  }
  return list;
}

/**
 * Replaces each image with a JPEG of at most maxSide px at quality q, when that is smaller.
 * Returns how many images changed. Works on `doc` in place; calling it again with other
 * settings starts from the original images, so passes can be tried one after another.
 */
export async function shrinkImages(doc: PDFDocument, images: ShrinkImage[], maxSide: number, q: number, onImage?: (i: number, n: number) => void): Promise<number> {
  let changed = 0;
  for (let i = 0; i < images.length; i++) {
    onImage?.(i + 1, images.length);
    const im = images[i];
    doc.context.assign(im.ref, im.orig);
    const src = await im.source();
    if (!src) continue;
    const s = Math.min(1, maxSide / Math.max(im.w, im.h));
    const W = Math.max(1, Math.round(im.w * s));
    const H = Math.max(1, Math.round(im.h * s));
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const x = c.getContext('2d')!;
    x.fillStyle = '#fff';
    x.fillRect(0, 0, W, H);
    x.imageSmoothingQuality = 'high';
    x.drawImage(src, 0, 0, W, H);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', q));
    c.width = c.height = 1;
    if (!blob || blob.size >= im.size * 0.95) continue;
    const dict = im.dict.clone(doc.context);
    dict.set(N('Width'), PDFNumber.of(W));
    dict.set(N('Height'), PDFNumber.of(H));
    dict.set(N('BitsPerComponent'), PDFNumber.of(8));
    dict.set(N('Filter'), N('DCTDecode'));
    dict.delete(N('DecodeParms'));
    // Canvas always writes colour JPEGs.
    if (components(doc, dict.get(N('ColorSpace'))) === 1) dict.set(N('ColorSpace'), N('DeviceRGB'));
    doc.context.assign(im.ref, PDFRawStream.of(dict, new Uint8Array(await blob.arrayBuffer())));
    changed++;
  }
  return changed;
}
