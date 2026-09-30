import { baseName, canvas, ctx2d, dims, loadImage, resample, toBlob, type Drawable } from '../image';
import { str, type Engine, type Output } from './types';
import { tr } from '../i18n-client';

/*
 * ico:     PNG/JPG/SVG to a multi-size .ico (PNG-compressed entries, supported by every browser and Windows Vista+).
 * favicon: the full favicon set for a website, with the HTML to paste.
 */

const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];

function square(img: Drawable, size: number, fit: string) {
  const { w, h } = dims(img);
  const c = canvas(size, size);
  const x = ctx2d(c);
  if (fit === 'cover') {
    const s = Math.min(w, h);
    const src = resample(cropTo(img, (w - s) / 2, (h - s) / 2, s, s), size, size);
    x.drawImage(src, 0, 0);
  } else {
    const k = size / Math.max(w, h);
    const src = resample(cropTo(img, 0, 0, w, h), Math.max(1, w * k), Math.max(1, h * k));
    x.drawImage(src, (size - src.width) / 2, (size - src.height) / 2);
  }
  return c;
}

function cropTo(img: Drawable, sx: number, sy: number, sw: number, sh: number) {
  const c = canvas(sw, sh);
  ctx2d(c).drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c;
}

export async function buildIco(pngs: { size: number; blob: Blob }[]): Promise<Blob> {
  const datas = await Promise.all(pngs.map(async (p) => new Uint8Array(await p.blob.arrayBuffer())));
  const head = new Uint8Array(6 + 16 * pngs.length);
  const dv = new DataView(head.buffer);
  dv.setUint16(2, 1, true); // type: icon
  dv.setUint16(4, pngs.length, true);
  let offset = head.length;
  pngs.forEach((p, i) => {
    const e = 6 + i * 16;
    head[e] = p.size >= 256 ? 0 : p.size;
    head[e + 1] = p.size >= 256 ? 0 : p.size;
    dv.setUint16(e + 4, 1, true); // colour planes
    dv.setUint16(e + 6, 32, true); // bits per pixel
    dv.setUint32(e + 8, datas[i].length, true);
    dv.setUint32(e + 12, offset, true);
    offset += datas[i].length;
  });
  return new Blob([head, ...datas.map((d) => d as BlobPart)], { type: 'image/x-icon' });
}

const png = async (img: Drawable, size: number, fit: string) => ({ size, blob: await toBlob(square(img, size, fit), 'image/png') });

const engine: Engine = {
  async run({ files, opts, progress }) {
    const fit = str(opts.fit, 'contain');
    const out: Output[] = [];
    if (str(opts.op) === 'favicon') {
      const f = files[0];
      const img = await loadImage(f);
      progress(0.2, tr('encoding'));
      const ico = await buildIco(await Promise.all([16, 32, 48].map((s) => png(img, s, fit))));
      const set: [string, number][] = [
        ['favicon-16x16.png', 16],
        ['favicon-32x32.png', 32],
        ['apple-touch-icon.png', 180],
        ['android-chrome-192x192.png', 192],
        ['android-chrome-512x512.png', 512],
      ];
      out.push({ name: 'favicon.ico', blob: ico, check: { ok: true, label: '16, 32, 48 px' } });
      for (const [name, s] of set) out.push({ name, blob: (await png(img, s, fit)).blob, width: s, height: s, check: { ok: true, label: `${s} x ${s} px` } });
      const title = str(opts.appName, 'My site');
      const manifest = {
        name: title,
        short_name: title,
        icons: [
          { src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' },
        ],
        theme_color: str(opts.color, '#ffffff'),
        background_color: str(opts.color, '#ffffff'),
        display: 'standalone',
      };
      out.push({ name: 'site.webmanifest', blob: new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/manifest+json' }) });
      const html = [
        '<link rel="icon" href="/favicon.ico" sizes="48x48">',
        '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">',
        '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">',
        '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">',
        '<link rel="manifest" href="/site.webmanifest">',
      ].join('\n');
      out.push({ name: 'favicon-html.txt', blob: new Blob([html + '\n'], { type: 'text/plain' }), note: tr('faviconHtml') });
      return out;
    }

    const sizes = str(opts.sizes, 'all') === 'all' ? ICO_SIZES : [Number(opts.sizes)];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      progress(i / files.length, tr('converting', { name: f.name }));
      const img = await loadImage(f);
      const ico = await buildIco(await Promise.all(sizes.map((s) => png(img, s, fit))));
      out.push({ name: `${baseName(f.name)}.ico`, blob: ico, check: { ok: true, label: `${sizes.join(', ')} px` } });
    }
    return out;
  },
};
export default engine;
