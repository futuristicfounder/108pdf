import { closePdf, openPdf, type PDFDocumentProxy } from '../pdfjs';
import type { PDFPageProxy } from 'pdfjs-dist';
import { parseRanges } from '../pdf';
import { csvCell } from './data-csv';
import { bool, str, type Engine } from './types';
import { tr } from '../i18n-client';

/*
 * Text out of PDFs, using the text layer (no OCR, so scanned pages come out empty).
 *  txt  plain text, optionally keeping the column layout with spaces
 *  md   Markdown: headings from font size, bullet lists, paragraphs joined
 *  csv  tables: cells split on wide gaps, then aligned to columns per page
 */

export interface Run {
  x: number;
  y: number;
  w: number;
  size: number;
  str: string;
  /** pdf.js font id, for looking up bold/italic and the family. */
  font?: string;
  /** False for rotated text (diagonal watermarks, vertical margin labels). */
  upright?: boolean;
}
export interface Line {
  y: number;
  size: number;
  runs: Run[];
}

/** Text runs of a page grouped into lines, top to bottom. */
export async function pageLines(doc: PDFDocumentProxy, n: number, page?: PDFPageProxy, uprightOnly = false): Promise<{ lines: Line[]; width: number }> {
  page ??= await doc.getPage(n);
  const vp = page.getViewport({ scale: 1 });
  const tc = await page.getTextContent();
  const runs: Run[] = [];
  for (const it of tc.items as any[]) {
    // pdf.js adds whitespace items to fill gaps; skip them and use real positions instead.
    if (!('str' in it) || !it.str.trim()) continue;
    const [a, b, , , e, f] = it.transform;
    const size = Math.hypot(a, b) || it.height || 10;
    // Convert to top-left origin through the viewport (handles rotated pages).
    const [x, y] = vp.convertToViewportPoint(e, f);
    // Text direction on screen; diagonal or vertical text is usually a watermark or a side label.
    const t = vp.transform;
    const dx = t[0] * a + t[2] * b;
    const dy = t[1] * a + t[3] * b;
    runs.push({ x, y, w: it.width, size, str: it.str, font: it.fontName, upright: dx > 0 && Math.abs(dy) < dx * 0.08 });
  }
  page.cleanup();
  if (uprightOnly) runs.splice(0, runs.length, ...runs.filter((r) => r.upright));
  runs.sort((p, q) => p.y - q.y || p.x - q.x);
  const lines: Line[] = [];
  for (const r of runs) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - r.y) < Math.max(2, Math.min(last.size, r.size) * 0.45)) {
      last.runs.push(r);
      last.size = Math.max(last.size, r.size);
    } else lines.push({ y: r.y, size: r.size, runs: [r] });
  }
  for (const l of lines) l.runs.sort((p, q) => p.x - q.x);
  return { lines, width: vp.width };
}

/** Joins the runs of a line, inserting spaces where there is a visible gap. */
export function lineText(l: Line) {
  let s = '';
  let end = -Infinity;
  for (const r of l.runs) {
    if (s && r.x - end > r.size * 0.18 && !/\s$/.test(s) && !/^\s/.test(r.str)) s += ' ';
    s += r.str;
    end = r.x + r.w;
  }
  return s.replace(/\s+$/, '');
}

function layoutText(l: Line, cw: number) {
  let s = '';
  for (const r of l.runs) {
    const col = Math.round(r.x / cw);
    if (col > s.length) s += ' '.repeat(col - s.length);
    else if (s && !/\s$/.test(s)) s += ' ';
    s += r.str;
  }
  return s.replace(/\s+$/, '');
}

export function bodySize(all: Line[]) {
  const w = new Map<number, number>();
  for (const l of all) for (const r of l.runs) w.set(Math.round(r.size), (w.get(Math.round(r.size)) ?? 0) + r.str.length);
  return [...w.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 11;
}

function toMarkdown(pages: Line[][]) {
  const body = bodySize(pages.flat());
  const out: string[] = [];
  for (const lines of pages) {
    let para = '';
    let prev: Line | null = null;
    const flush = () => {
      if (para) out.push(para.trim(), '');
      para = '';
    };
    const multi = lines.map((l) => lineCells(l).length >= 2);
    for (let li = 0; li < lines.length; li++) {
      const l = lines[li];
      const t = lineText(l).trim();
      if (!t) continue;
      // Two or more consecutive lines split into columns: a table.
      if (multi[li] && multi[li + 1]) {
        let end = li;
        while (multi[end + 1]) end++;
        flush();
        if (out[out.length - 1]?.startsWith('- ')) out.push('');
        const rows = toRows(lines.slice(li, end + 1));
        const cell = (c: string) => c.replace(/\|/g, '\\|');
        out.push(`| ${rows[0].map(cell).join(' | ')} |`, `|${rows[0].map(() => ' --- ').join('|')}|`, ...rows.slice(1).map((r) => `| ${r.map(cell).join(' | ')} |`), '');
        li = end;
        prev = lines[end];
        continue;
      }
      const k = l.size / body;
      const gap = prev ? l.y - prev.y : 0;
      if (k >= 1.15 && t.length < 120) {
        flush();
        out.push(`${k >= 1.8 ? '#' : k >= 1.4 ? '##' : '###'} ${t}`, '');
      } else if (/^([•●▪◦·\-*–]|\d{1,3}[.)])\s+/.test(t)) {
        flush();
        out.push(t.replace(/^[•●▪◦·\-*–]\s+/, '- '));
      } else {
        if (prev && (gap > l.size * 1.9 || out[out.length - 1]?.startsWith('- '))) {
          flush();
          if (out[out.length - 1]?.startsWith('- ')) out.push('');
        }
        para = para ? (para.endsWith('-') ? para.slice(0, -1) + t : `${para} ${t}`) : t;
      }
      prev = l;
    }
    flush();
    out.push('---', '');
  }
  while (out.length && (out[out.length - 1] === '' || out[out.length - 1] === '---')) out.pop();
  return out.join('\n').replace(/\n{3,}/g, '\n\n') + '\n';
}

/** Cells of one line, split where the gap between runs is wider than about a word space. */
export function lineCells(l: Line) {
  const cells: { x: number; t: string }[] = [];
  let end = -Infinity;
  for (const r of l.runs) {
    const gap = r.x - end;
    if (!cells.length || gap > r.size * 1.2) cells.push({ x: r.x, t: r.str });
    else cells[cells.length - 1].t += (gap > r.size * 0.18 ? ' ' : '') + r.str;
    end = r.x + r.w;
  }
  return cells.map((c) => ({ x: c.x, t: c.t.trim() })).filter((c) => c.t);
}

/** Rows of cells for a page: split each line on wide gaps, then snap cells to shared column starts. */
export function toRows(lines: Line[]): string[][] {
  const cellsPerLine = lines.map(lineCells);
  const starts: number[] = [];
  for (const cells of cellsPerLine)
    for (const c of cells) if (!starts.some((s) => Math.abs(s - c.x) < 8)) starts.push(c.x);
  starts.sort((a, b) => a - b);
  return cellsPerLine
    .filter((c) => c.length)
    .map((cells) => {
      const row = new Array(starts.length).fill('');
      for (const c of cells) {
        let best = 0;
        for (let i = 1; i < starts.length; i++) if (Math.abs(starts[i] - c.x) < Math.abs(starts[best] - c.x)) best = i;
        row[best] = row[best] ? `${row[best]} ${c.t}` : c.t;
      }
      return row;
    });
}

const engine: Engine = {
  async run({ files, opts, progress }) {
    const f = files[0];
    const doc = await openPdf(await f.arrayBuffer());
    const n = doc.numPages;
    const want = str(opts.pages).trim() ? parseRanges(str(opts.pages), n).flat() : Array.from({ length: n }, (_, i) => i);
    const op = str(opts.op, 'txt');
    const pages: Line[][] = [];
    for (let i = 0; i < want.length; i++) {
      progress(i / want.length, tr('readingPage', { i: i + 1, n: want.length }));
      pages.push((await pageLines(doc, want[i] + 1)).lines);
    }
    await closePdf(doc);
    const chars = pages.flat().reduce((a, l) => a + l.runs.reduce((b, r) => b + r.str.length, 0), 0);
    if (!chars) throw new Error(tr('errNoTextLayer'));
    const base = f.name.replace(/\.pdf$/i, '');
    if (op === 'md') {
      const md = toMarkdown(pages);
      return [{ name: `${base}.md`, blob: new Blob([md], { type: 'text/markdown' }), check: { ok: true, label: tr('charsN', { n: md.length.toLocaleString() }) } }];
    }
    if (op === 'csv') {
      const d = str(opts.delim, ',') === 'tab' ? '\t' : str(opts.delim, ',');
      // Prefer table blocks (2+ consecutive lines with columns); fall back to every line.
      const rows = pages.flatMap((p) => {
        const multi = p.map((l) => lineCells(l).length >= 2);
        const table = p.filter((_, i) => multi[i] && (multi[i - 1] || multi[i + 1]));
        return toRows(table.length ? table : p);
      });
      const csv = rows.map((r) => r.map((c) => csvCell(c, d)).join(d)).join('\r\n') + '\r\n';
      return [{ name: `${base}.csv`, blob: new Blob(['\uFEFF' + csv], { type: 'text/csv' }), check: { ok: true, label: tr('rowsN', { n: rows.length }) } }];
    }
    const keep = bool(opts.layout);
    const body = bodySize(pages.flat());
    const cw = body * 0.5;
    const text = pages
      .map((lines) => {
        const out: string[] = [];
        let prev: Line | null = null;
        for (const l of lines) {
          if (prev && l.y - prev.y > l.size * 2) out.push('');
          out.push(keep ? layoutText(l, cw) : lineText(l));
          prev = l;
        }
        return out.join('\n');
      })
      .join('\n\n\f\n');
    return [{ name: `${base}.txt`, blob: new Blob([text + '\n'], { type: 'text/plain' }), check: { ok: true, label: tr('charsN', { n: text.length.toLocaleString() }) } }];
  },
};
export default engine;
