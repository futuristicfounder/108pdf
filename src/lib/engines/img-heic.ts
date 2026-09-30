import { baseName, canvas, ctx2d, encodeToTarget, extFor, formatBytes, loadImage, mimeFor } from '../image';
import { decodeHeic, sniff } from '../decode';
import { num, str, type Engine, type Output } from './types';
import { tr } from '../i18n-client';

/*
 * HEIC / HEIF to JPG, PNG or WebP. heic-to runs libheif in a Web Worker, so the photo is
 * decoded on the device. The library (about 3 MB) loads only when a HEIC file is added.
 */

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** HEIC goes through libheif; any other picture dropped here is converted too. */
async function decode(f: File): Promise<ImageBitmap> {
  if ((await sniff(f)) === 'heic') return decodeHeic(f, f.name);
  const img = await loadImage(f);
  return img instanceof ImageBitmap ? img : createImageBitmap(img);
}

const THUMB = 360;

const engine: Engine = {
  async prepare(ctx) {
    // Browsers cannot show HEIC, so decode small previews for the dashboard.
    const ul = document.createElement('ul');
    ul.className = ctx.files.length === 1 ? 'grid' : 'grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4';
    ul.innerHTML = ctx.files
      .map(
        (f, i) => `<li class="grid gap-1.5" data-i="${i}">
          <span class="preview-box grid ${ctx.files.length === 1 ? 'min-h-[320px]' : 'aspect-square'} place-items-center overflow-hidden rounded-xl p-2"><span data-ph class="text-[13px] text-muted">${tr('decoding')}</span></span>
          <span class="truncate text-center text-[12px] text-muted" data-cap>${esc(f.name)} · ${formatBytes(f.size)}</span>
        </li>`,
      )
      .join('');
    ctx.workspace.append(ul);
    const st = ctx.state;
    st.alive = true;
    ctx.state.cropper = { destroy: () => (st.alive = false) };
    void (async () => {
      for (let i = 0; i < ctx.files.length && st.alive; i++) {
        const li = ul.querySelector(`[data-i="${i}"]`)!;
        try {
          const bmp = await decode(ctx.files[i]);
          const s = Math.min(1, (ctx.files.length === 1 ? 900 : THUMB) / Math.max(bmp.width, bmp.height));
          const c = canvas(bmp.width * s, bmp.height * s);
          ctx2d(c).drawImage(bmp, 0, 0, c.width, c.height);
          c.className = `block h-auto max-w-full rounded-md shadow-sm ${ctx.files.length === 1 ? 'max-h-[60vh]' : 'max-h-full'}`;
          li.querySelector('[data-ph]')!.replaceWith(c);
          li.querySelector('[data-cap]')!.textContent = `${ctx.files[i].name} · ${bmp.width} x ${bmp.height} px · ${formatBytes(ctx.files[i].size)}`;
          bmp.close();
        } catch (e: any) {
          li.querySelector('[data-ph]')!.textContent = e?.message ?? tr('error');
        }
      }
    })();
  },
  async run({ files, opts, progress }) {
    const out: Output[] = [];
    const type = mimeFor(str(opts.format, 'jpeg'));
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      progress(i / files.length, tr('converting', { name: f.name }));
      const bmp = await decode(f);
      const c = canvas(bmp.width, bmp.height);
      const x = ctx2d(c);
      if (type === 'image/jpeg') {
        x.fillStyle = '#ffffff';
        x.fillRect(0, 0, c.width, c.height);
      }
      x.drawImage(bmp, 0, 0);
      bmp.close();
      const res = await encodeToTarget(c, { type, quality: num(opts.quality, 92) / 100 });
      out.push({
        name: `${baseName(f.name)}.${extFor(type)}`,
        blob: res.blob,
        width: c.width,
        height: c.height,
        check: { ok: true, label: `${extFor(type).toUpperCase()}, ${c.width} x ${c.height} px` },
      });
      c.width = c.height = 1;
    }
    return out;
  },
};
export default engine;
