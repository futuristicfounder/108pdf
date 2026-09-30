import { baseName, dims, drawTo, loadImage, toBlob } from '../image';
import { num, type Engine, type Output } from './types';
import { tr } from '../i18n-client';

/*
 * PNG/JPG to EPS. Writes a Level 2 EPS that embeds the image as JPEG (DCTDecode) inside an
 * ASCII85 stream. Opens in Illustrator, InDesign, CorelDRAW, Photoshop and Ghostscript.
 * EPS has no alpha channel, so transparent areas become white.
 */

function ascii85(bytes: Uint8Array) {
  const out: string[] = [];
  let line = '';
  const push = (s: string) => {
    line += s;
    if (line.length >= 76) {
      out.push(line);
      line = '';
    }
  };
  for (let i = 0; i < bytes.length; i += 4) {
    const n = Math.min(4, bytes.length - i);
    const v = (((bytes[i] << 24) >>> 0) + ((bytes[i + 1] ?? 0) << 16) + ((bytes[i + 2] ?? 0) << 8) + (bytes[i + 3] ?? 0)) >>> 0;
    if (v === 0 && n === 4) {
      push('z');
      continue;
    }
    let t = v;
    const c = new Array(5);
    for (let j = 4; j >= 0; j--) {
      c[j] = String.fromCharCode((t % 85) + 33);
      t = Math.floor(t / 85);
    }
    push(c.slice(0, n + 1).join(''));
  }
  if (line) out.push(line);
  return out.join('\n') + '~>';
}

export async function toEps(jpeg: Uint8Array, w: number, h: number, title: string) {
  const head = [
    '%!PS-Adobe-3.0 EPSF-3.0',
    `%%BoundingBox: 0 0 ${w} ${h}`,
    `%%HiResBoundingBox: 0 0 ${w} ${h}`,
    `%%Title: ${title.replace(/[()\\]/g, '')}`,
    '%%Creator: 108pdf.com',
    '%%LanguageLevel: 2',
    '%%DocumentData: Clean7Bit',
    '%%Pages: 1',
    '%%EndComments',
    '%%Page: 1 1',
    'gsave',
    `${w} ${h} scale`,
    '/DeviceRGB setcolorspace',
    `<< /ImageType 1 /Width ${w} /Height ${h} /BitsPerComponent 8 /Decode [0 1 0 1 0 1] /ImageMatrix [${w} 0 0 -${h} 0 ${h}] /DataSource currentfile /ASCII85Decode filter /DCTDecode filter >> image`,
  ].join('\n');
  const tail = ['grestore', 'showpage', '%%EOF', ''].join('\n');
  return new Blob([head, '\n', ascii85(jpeg), '\n', tail], { type: 'application/postscript' });
}

const engine: Engine = {
  async run({ files, opts, progress }) {
    const out: Output[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      progress(i / files.length, tr('converting', { name: f.name }));
      const img = await loadImage(f);
      const { w, h } = dims(img);
      const c = drawTo(img, w, h, { bg: '#ffffff' });
      const jpg = new Uint8Array(await (await toBlob(c, 'image/jpeg', num(opts.quality, 92) / 100)).arrayBuffer());
      out.push({ name: `${baseName(f.name)}.eps`, blob: await toEps(jpg, c.width, c.height, f.name), check: { ok: true, label: `${c.width} x ${c.height} px, EPS` } });
    }
    return out;
  },
};
export default engine;
