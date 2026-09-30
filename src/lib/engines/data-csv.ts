import { baseName, formatBytes } from '../image';
import { bool, num, str, type Engine, type Output } from './types';
import { tr } from '../i18n-client';

/*
 * Split CSV: cuts a CSV into several files by row count or into N equal parts.
 * Records are found with a quote-aware scan, so values that contain line breaks stay intact.
 */

/** Splits CSV text into raw record strings (without the line break). */
export function csvRecords(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    if (ch === 34) q = !q;
    else if (!q && (ch === 10 || ch === 13)) {
      out.push(text.slice(start, i));
      if (ch === 13 && text.charCodeAt(i + 1) === 10) i++;
      start = i + 1;
    }
  }
  if (start < text.length) out.push(text.slice(start));
  return out.filter((r, i, a) => r.length || i < a.length - 1);
}

/** Parses one CSV record into fields. */
export function csvFields(rec: string, delim = ','): string[] {
  const f: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < rec.length; i++) {
    const c = rec[i];
    if (q) {
      if (c === '"' && rec[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === delim) {
      f.push(cur);
      cur = '';
    } else cur += c;
  }
  f.push(cur);
  return f;
}

export const csvCell = (v: string, delim = ',') => (/["\r\n]/.test(v) || v.includes(delim) ? `"${v.replace(/"/g, '""')}"` : v);

const engine: Engine = {
  async prepare(ctx) {
    const text = await ctx.files[0].text();
    const recs = csvRecords(text.replace(/^\uFEFF/, ''));
    ctx.state.recs = recs;
    ctx.workspace.innerHTML = `<p class="rounded-xl bg-canvas p-3 text-[14px] text-ink-2">${tr('csvInfo', { n: recs.length.toLocaleString(), size: formatBytes(ctx.files[0].size) })}</p>`;
  },
  async run({ files, opts, state, progress }) {
    const f = files[0];
    const recs: string[] = state.recs ?? csvRecords((await f.text()).replace(/^\uFEFF/, ''));
    const header = bool(opts.header) ? recs[0] : null;
    const body = header !== null ? recs.slice(1) : recs;
    if (!body.length) throw new Error(tr('errEmptyCsv'));
    const per = str(opts.by) === 'parts' ? Math.ceil(body.length / Math.max(2, Math.round(num(opts.parts, 2)))) : Math.max(1, Math.round(num(opts.rows, 1000)));
    const total = Math.ceil(body.length / per);
    const out: Output[] = [];
    const pad = String(total).length;
    for (let i = 0; i < total; i++) {
      progress(i / total, tr('creatingPart', { i: i + 1, n: total }));
      const rows = body.slice(i * per, (i + 1) * per);
      const content = (header !== null ? [header, ...rows] : rows).join('\r\n') + '\r\n';
      out.push({ name: `${baseName(f.name)}-${String(i + 1).padStart(pad, '0')}.csv`, blob: new Blob(['\uFEFF' + content], { type: 'text/csv' }), check: { ok: true, label: tr('rowsN', { n: rows.length.toLocaleString() }) } });
    }
    return out;
  },
};
export default engine;
