import { baseName, dims, drawTo, loadImage, toBlob } from '../image';
import { isJpeg, isPng, readDpi, writeDpi } from '../dpi';
import { num, str, type Engine, type Output } from './types';
import { tr } from '../i18n-client';

/*
 * Convert DPI: rewrites the DPI fields only, so pixels and quality are untouched.
 * Formats that cannot store DPI (WebP, AVIF, GIF, BMP) are converted to JPG first.
 * Check DPI: reports the stored DPI and the print size it implies.
 */

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const printSize = (w: number, h: number, dpi: number) => {
  const cm = (px: number) => ((px / dpi) * 2.54).toFixed(2);
  const inch = (px: number) => (px / dpi).toFixed(2);
  return `${cm(w)} x ${cm(h)} cm (${inch(w)} x ${inch(h)} in)`;
};

async function inspect(f: File) {
  const bytes = new Uint8Array(await f.arrayBuffer());
  const info = readDpi(bytes);
  const { w, h } = dims(await loadImage(f));
  return { bytes, info, w, h };
}

const engine: Engine = {
  async prepare(ctx) {
    if (str(ctx.opts.op) !== 'check') return;
    const rows: string[] = [];
    for (const f of ctx.files) {
      const { info, w, h } = await inspect(f);
      const dpi = info.x || 0;
      rows.push(`<li class="rounded-xl bg-canvas p-4">
        <p class="truncate text-[15px] font-semibold text-ink">${esc(f.name)}</p>
        <dl class="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[14px]">
          <dt class="text-muted">DPI</dt><dd class="font-semibold text-ink">${dpi ? `${info.x} x ${info.y}` : esc(tr('dpiNone'))}</dd>
          <dt class="text-muted">${esc(tr('pixels'))}</dt><dd class="text-ink">${w} x ${h} px</dd>
          <dt class="text-muted">${esc(tr('printSize'))}</dt><dd class="text-ink">${printSize(w, h, dpi || 96)}${dpi ? '' : ` ${esc(tr('at96'))}`}</dd>
        </dl>
      </li>`);
    }
    ctx.workspace.innerHTML = `<ul class="grid gap-2">${rows.join('')}</ul>`;
  },

  async run({ files, opts, progress }) {
    const check = str(opts.op) === 'check';
    const dpi = Math.round(num(opts.dpi, 300));
    if (!check && (dpi < 1 || dpi > 65535)) throw new Error(tr('errDpi'));
    const out: Output[] = [];

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      progress(i / files.length, tr('processing', { name: f.name }));
      const { bytes, info, w, h } = await inspect(f);

      if (check) {
        const d = info.x || 0;
        out.push({ name: f.name, blob: f, width: w, height: h, check: { ok: !!d, label: d ? `${d} DPI, ${printSize(w, h, d)}` : tr('dpiNone') } });
        continue;
      }

      let src = bytes;
      let converted = false;
      if (!isJpeg(src) && !isPng(src)) {
        const c = drawTo(await loadImage(f), w, h, { bg: '#ffffff' });
        src = new Uint8Array(await (await toBlob(c, 'image/jpeg', 0.95)).arrayBuffer());
        converted = true;
      }
      const res = writeDpi(src, dpi)!;
      const png = isPng(res);
      const after = readDpi(res);
      out.push({
        name: `${baseName(f.name)}-${dpi}dpi.${png ? 'png' : 'jpg'}`,
        blob: new Blob([res as BlobPart], { type: png ? 'image/png' : 'image/jpeg' }),
        width: w,
        height: h,
        note: converted ? tr('convertedToJpg') : info.x ? tr('wasDpi', { n: info.x }) : tr('pixelsUnchanged'),
        check: { ok: after.x === dpi && after.y === dpi, label: `${dpi} DPI, ${printSize(w, h, dpi)}` },
      });
    }
    return out;
  },
};
export default engine;
