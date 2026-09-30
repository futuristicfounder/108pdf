import { formatBytes } from '../image';
import { str, type Engine } from './types';
import { tr } from '../i18n-client';

/* Create ZIP: packs any files into one archive, in the browser. */

const engine: Engine = {
  async run({ files, opts, progress }) {
    const { default: JSZip } = await import('jszip');
    const zip = new JSZip();
    const used = new Map<string, number>();
    for (const f of files) {
      const n = used.get(f.name) ?? 0;
      used.set(f.name, n + 1);
      zip.file(n ? f.name.replace(/(\.[^.]+)?$/, `-${n + 1}$1`) : f.name, f, { date: new Date(f.lastModified) });
    }
    const store = str(opts.level) === 'store';
    const blob = await zip.generateAsync({ type: 'blob', compression: store ? 'STORE' : 'DEFLATE', compressionOptions: { level: 6 } }, (m) => progress(m.percent / 100, tr('zipping')));
    const name = (str(opts.zipName, 'files').replace(/\.zip$/i, '').replace(/[\\/:*?"<>|]+/g, '-') || 'files') + '.zip';
    const before = files.reduce((a, f) => a + f.size, 0);
    return [{ name, blob, check: { ok: true, label: tr('zipInfo', { n: files.length, before: formatBytes(before) }) } }];
  },
};
export default engine;
