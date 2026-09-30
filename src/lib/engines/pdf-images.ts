import * as pdfjs from 'pdfjs-dist';
import { closePdf, openPdf } from '../pdfjs';
import { canvas, ctx2d, toBlob } from '../image';
import { num, str, type Engine, type Output } from './types';
import { tr } from '../i18n-client';

/*
 * Extract images from PDF. pdf.js decodes every embedded picture (JPEG, JPEG 2000, Flate,
 * CMYK, indexed colours) exactly as it would to draw the page; each unique image is saved once
 * at its native pixel size.
 */

const OPS = pdfjs.OPS;

export function objGet(store: any, id: string): Promise<any> {
  return new Promise((res) => {
    try {
      if (store.has?.(id)) return res(store.get(id));
      store.get(id, res);
    } catch {
      res(null);
    }
  });
}

export function toCanvas(img: any): HTMLCanvasElement | null {
  if (!img) return null;
  const w = img.width;
  const h = img.height;
  if (!w || !h) return null;
  const c = canvas(w, h);
  const x = ctx2d(c);
  if (img.bitmap) {
    x.drawImage(img.bitmap, 0, 0);
    return c;
  }
  if (!img.data) return null;
  const id = x.createImageData(w, h);
  const d = id.data;
  const s: Uint8ClampedArray | Uint8Array = img.data;
  if (img.kind === pdfjs.ImageKind.RGBA_32BPP) d.set(s.subarray(0, d.length));
  else if (img.kind === pdfjs.ImageKind.RGB_24BPP) {
    for (let i = 0, j = 0; j < d.length; i += 3, j += 4) {
      d[j] = s[i];
      d[j + 1] = s[i + 1];
      d[j + 2] = s[i + 2];
      d[j + 3] = 255;
    }
  } else {
    // 1 bit per pixel, rows padded to whole bytes.
    const row = (w + 7) >> 3;
    for (let y = 0; y < h; y++)
      for (let X = 0; X < w; X++) {
        const bit = (s[y * row + (X >> 3)] >> (7 - (X & 7))) & 1;
        const j = (y * w + X) * 4;
        d[j] = d[j + 1] = d[j + 2] = bit ? 255 : 0;
        d[j + 3] = 255;
      }
  }
  x.putImageData(id, 0, 0);
  return c;
}

/** Size plus a grid of sampled pixels: equal for identical images, cheap to compute. */
function fingerprint(c: HTMLCanvasElement) {
  const x = ctx2d(c);
  const parts = [c.width, c.height];
  for (let j = 1; j < 8; j++)
    for (let i = 1; i < 8; i++) {
      const d = x.getImageData(Math.floor((c.width * i) / 8), Math.floor((c.height * j) / 8), 1, 1).data;
      parts.push(d[0], d[1], d[2], d[3]);
    }
  return parts.join(',');
}

const engine: Engine = {
  async run({ files, opts, progress }) {
    const f = files[0];
    const doc = await openPdf(await f.arrayBuffer());
    const minSide = num(opts.minSide, 32);
    const type = str(opts.format, 'png') === 'jpeg' ? 'image/jpeg' : 'image/png';
    const ext = type === 'image/png' ? 'png' : 'jpg';
    const seen = new Set<string>();
    const prints = new Set<string>();
    const out: Output[] = [];
    const base = f.name.replace(/\.pdf$/i, '');
    for (let p = 1; p <= doc.numPages; p++) {
      progress((p - 1) / doc.numPages, tr('readingPage', { i: p, n: doc.numPages }));
      const page = await doc.getPage(p);
      const ops = await page.getOperatorList();
      let k = 0;
      for (let i = 0; i < ops.fnArray.length; i++) {
        const fn = ops.fnArray[i];
        if (fn !== OPS.paintImageXObject && fn !== OPS.paintImageXObjectRepeat && fn !== OPS.paintInlineImageXObject) continue;
        const arg = ops.argsArray[i][0];
        let img: any;
        if (typeof arg === 'string') {
          if (seen.has(arg)) continue;
          seen.add(arg);
          img = await objGet(arg.startsWith('g_') ? page.commonObjs : page.objs, arg);
        } else img = arg;
        if (!img || Math.min(img.width, img.height) < minSide) continue;
        const c = toCanvas(img);
        if (!c) continue;
        // The same picture repeated on several pages (logos, a shared photo) is saved once.
        const fp = fingerprint(c);
        if (prints.has(fp)) continue;
        prints.add(fp);
        if (type === 'image/jpeg') {
          const x = ctx2d(c);
          x.globalCompositeOperation = 'destination-over';
          x.fillStyle = '#fff';
          x.fillRect(0, 0, c.width, c.height);
        }
        k++;
        out.push({ name: `${base}-p${p}-${k}.${ext}`, blob: await toBlob(c, type, 0.92), width: c.width, height: c.height, check: { ok: true, label: `${tr('pageN', { n: p })}, ${c.width} x ${c.height} px` } });
      }
      page.cleanup();
    }
    await closePdf(doc);
    if (!out.length) throw new Error(tr('errNoImages'));
    return out;
  },
};
export default engine;
