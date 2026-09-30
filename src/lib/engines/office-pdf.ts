import { officeReady } from '../libreoffice';
import { bool, num, str, type Engine, type Output } from './types';
import { tr } from '../i18n-client';

/*
 * Word, Excel and PowerPoint to PDF with LibreOffice (WebAssembly) on the visitor's device.
 * The first run downloads the engine once; later files and visits convert straight away.
 */

const FORMATS: Record<string, string> = {
  doc: 'doc',
  docx: 'docx',
  odt: 'odt',
  rtf: 'rtf',
  txt: 'txt',
  xls: 'xls',
  xlsx: 'xlsx',
  ods: 'ods',
  csv: 'csv',
  ppt: 'ppt',
  pptx: 'pptx',
  odp: 'odp',
};

const engine: Engine = {
  // Start downloading and booting LibreOffice as soon as a file is chosen; it takes a while.
  prepare({ files }) {
    if (files.length) officeReady(() => {}).catch(() => {});
  },
  async run({ files, opts, progress }) {
    const c = await officeReady(progress);
    const out: Output[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const ext = (f.name.split('.').pop() ?? '').toLowerCase();
      const inputFormat = FORMATS[ext];
      if (!inputFormat) throw new Error(tr('errOfficeType', { name: f.name }));
      progress(0.95 + (i / files.length) * 0.05, tr('convertingN', { i: i + 1, n: files.length, name: f.name }));
      try {
        const r = await c.convert(
          new Uint8Array(await f.arrayBuffer()),
          {
            outputFormat: 'pdf',
            inputFormat: inputFormat as any,
            password: str(opts.password) || undefined,
            pdf: { quality: num(opts.quality, 90), pdfaLevel: bool(opts.pdfa) ? 'PDF/A-2b' : undefined },
          },
          f.name,
        );
        out.push({ name: f.name.replace(/\.[^.]+$/, '') + '.pdf', blob: new Blob([r.data as BlobPart], { type: 'application/pdf' }) });
      } catch (e: any) {
        const code = String(e?.code ?? e?.message ?? '');
        throw new Error(/PASSWORD/i.test(code) ? tr('errOfficePassword', { name: f.name }) : tr('errOfficeConvert', { name: f.name }));
      }
    }
    return out;
  },
};
export default engine;
