import { baseName, dims, formatBytes, loadImage } from '../image';
import { readDpi } from '../dpi';
import { readExif } from '../exif';
import type { Engine } from './types';
import { localHref, tr } from '../i18n-client';

/* Metadata viewer: file facts plus EXIF (camera, dates, GPS). Run saves a text report. */

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

async function report(f: File) {
  const bytes = new Uint8Array(await f.arrayBuffer());
  const { w, h } = dims(await loadImage(f));
  const dpi = readDpi(bytes);
  const exif = readExif(bytes);
  const rows: [string, string][] = [
    [tr('metaFile'), f.name],
    [tr('metaType'), f.type || '?'],
    [tr('metaSize'), `${formatBytes(f.size)} (${f.size.toLocaleString()} bytes)`],
    [tr('pixels'), `${w} x ${h} px (${((w * h) / 1e6).toFixed(1)} MP)`],
    ['DPI', dpi.x ? `${dpi.x} x ${dpi.y}` : tr('dpiNone')],
    [tr('metaModified'), new Date(f.lastModified).toLocaleString()],
    ...exif.entries.map((e) => [e.label, e.value] as [string, string]),
  ];
  return { rows, exif };
}

const engine: Engine = {
  async prepare(ctx) {
    const cards: string[] = [];
    for (const f of ctx.files) {
      const { rows, exif } = await report(f);
      cards.push(`<li class="rounded-xl bg-canvas p-4">
        <dl class="grid grid-cols-[minmax(110px,auto)_1fr] gap-x-4 gap-y-1.5 text-[14px]">
          ${rows.map(([k, v]) => `<dt class="text-muted">${esc(k)}</dt><dd class="break-words text-ink">${esc(v)}</dd>`).join('')}
        </dl>
        ${
          exif.gps
            ? `<p class="mt-3 rounded-lg bg-danger-soft p-3 text-[13px] text-danger">${esc(tr('gpsWarning'))} <a class="font-semibold underline" href="${localHref('/remove-exif-data')}">${esc(tr('removeIt'))}</a></p>`
            : exif.entries.length
              ? ''
              : `<p class="mt-3 text-[13px] text-muted">${esc(tr('noExif'))}</p>`
        }
      </li>`);
    }
    ctx.workspace.innerHTML = `<ul class="grid gap-2">${cards.join('')}</ul>`;
  },

  async run({ files }) {
    const parts: string[] = [];
    for (const f of files) {
      const { rows } = await report(f);
      const pad = Math.max(...rows.map(([k]) => k.length));
      parts.push(rows.map(([k, v]) => `${k.padEnd(pad)}  ${v}`).join('\n'));
    }
    const name = files.length === 1 ? `${baseName(files[0].name)}-metadata.txt` : 'metadata.txt';
    return [{ name, blob: new Blob([parts.join('\n\n' + '-'.repeat(40) + '\n\n') + '\n'], { type: 'text/plain' }), check: { ok: true, label: tr('reportReady') } }];
  },
};
export default engine;
