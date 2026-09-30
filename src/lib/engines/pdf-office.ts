import * as pdfjs from 'pdfjs-dist';
import type { PDFPageProxy } from 'pdfjs-dist';
import { closePdf, openPdf } from '../pdfjs';
import { parseRanges } from '../pdf';
import { ctx2d, toBlob } from '../image';
import { buildDocx, buildXlsx, toCell, type Cell, type DocBlock, type DocRun, type Sheet } from '../ooxml';
import { bodySize, lineCells, pageLines, toRows, type Line, type Run } from './pdf-text';
import { objGet, toCanvas } from './pdf-images';
import { str, type Engine } from './types';
import { tr, trn } from '../i18n-client';

/*
 * PDF to Word and PDF to Excel, entirely in the browser.
 * pdf.js gives positioned text runs and images; we rebuild the reading order:
 *  docx  paragraphs (joined across lines), headings from font size, bold/italic from the font,
 *        bullet lists, tables from column-aligned lines, images where they sit on the page
 *  xlsx  table blocks per page, cells split on column gaps, numbers stored as numbers
 * Scanned pages have no text layer; in Word they come through as a full-page picture.
 */

const OPS = pdfjs.OPS;
type M = [number, number, number, number, number, number];
const mul = (m: M, n: M): M => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];

interface PageImage {
  y: number;
  x: number;
  w: number;
  h: number;
  data: Uint8Array;
  ext: 'png' | 'jpeg';
}

/** Images drawn on a page with their box in top-left page points. */
async function pageImages(page: PDFPageProxy): Promise<PageImage[]> {
  const vp = page.getViewport({ scale: 1 });
  const ops = await page.getOperatorList();
  const out: PageImage[] = [];
  let ctm: M = [1, 0, 0, 1, 0, 0];
  const stack: M[] = [];
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i];
    const args = ops.argsArray[i];
    if (fn === OPS.save) stack.push(ctm);
    else if (fn === OPS.restore) ctm = stack.pop() ?? ctm;
    else if (fn === OPS.transform) ctm = mul(ctm, args as M);
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push(ctm);
      if (Array.isArray(args?.[0]) && args[0].length === 6) ctm = mul(ctm, args[0] as M);
    } else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() ?? ctm;
    else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject || fn === OPS.paintImageXObjectRepeat) {
      const arg = args[0];
      const img = typeof arg === 'string' ? await objGet(arg.startsWith('g_') ? page.commonObjs : page.objs, arg) : arg;
      if (!img || Math.min(img.width, img.height) < 16) continue;
      // The image fills the unit square in the current transform.
      const pts = [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ].map(([u, v]) => vp.convertToViewportPoint(ctm[0] * u + ctm[2] * v + ctm[4], ctm[1] * u + ctm[3] * v + ctm[5]));
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const x0 = Math.max(0, Math.min(...xs));
      const y0 = Math.max(0, Math.min(...ys));
      const w = Math.min(vp.width, Math.max(...xs)) - x0;
      const h = Math.min(vp.height, Math.max(...ys)) - y0;
      if (w < 6 || h < 6) continue;
      const c = toCanvas(img);
      if (!c) continue;
      const alpha = img.kind === pdfjs.ImageKind.RGBA_32BPP;
      if (!alpha) {
        const x = ctx2d(c);
        x.globalCompositeOperation = 'destination-over';
        x.fillStyle = '#fff';
        x.fillRect(0, 0, c.width, c.height);
      }
      const blob = await toBlob(c, alpha ? 'image/png' : 'image/jpeg', 0.9);
      out.push({ x: x0, y: y0, w, h, data: new Uint8Array(await blob.arrayBuffer()), ext: alpha ? 'png' : 'jpeg' });
    }
  }
  return out;
}

interface FontInfo {
  bold: boolean;
  italic: boolean;
  family: string;
}

const FAMILIES: [RegExp, string][] = [
  [/arial|helvetica|liberationsans|arimo/i, 'Arial'],
  [/times|liberationserif|tinos|nimbusrom/i, 'Times New Roman'],
  [/courier|liberationmono|cousine|nimbusmon/i, 'Courier New'],
  [/calibri|carlito/i, 'Calibri'],
  [/cambria|caladea/i, 'Cambria'],
  [/georgia/i, 'Georgia'],
  [/verdana/i, 'Verdana'],
  [/tahoma/i, 'Tahoma'],
  [/garamond/i, 'Garamond'],
  [/segoe/i, 'Segoe UI'],
  [/roboto/i, 'Roboto'],
  [/opensans|open sans/i, 'Open Sans'],
  [/symbol/i, 'Symbol'],
  [/mangal/i, 'Mangal'],
  [/nirmala/i, 'Nirmala UI'],
];

async function fontInfo(page: PDFPageProxy, id: string, generic: string | undefined, cache: Map<string, FontInfo>): Promise<FontInfo> {
  let f = cache.get(id);
  if (f) return f;
  const obj: any = await Promise.race([objGet(page.commonObjs, id), new Promise((r) => setTimeout(() => r(null), 200))]);
  const name: string = String(obj?.name ?? '').replace(/^[A-Z]{6}\+/, '');
  const family = FAMILIES.find(([re]) => re.test(name))?.[1] ?? (generic === 'serif' ? 'Times New Roman' : generic === 'monospace' ? 'Courier New' : 'Calibri');
  f = {
    bold: !!obj?.bold || /bold|black|heavy|semibold|demi|,b\b/i.test(name),
    italic: !!obj?.italic || /italic|oblique|,i\b/i.test(name),
    family,
  };
  cache.set(id, f);
  return f;
}

interface PageData {
  lines: Line[];
  images: PageImage[];
  width: number;
  height: number;
  fonts: Map<string, FontInfo>;
}

const BULLET = /^([•●▪◦·\-*–○■□➢►✓✔]|\(?\d{1,3}[.)]|\(?[a-z][.)]|\(?[ivx]{1,4}[.)])\s+/i;

/** Joins runs of one line into Word runs, merging neighbours with the same style. */
function lineRuns(l: Line, fonts: Map<string, FontInfo>, body: number, into: DocRun[] = []) {
  let end = -Infinity;
  for (const r of l.runs) {
    const f = fonts.get(r.font ?? '');
    let text = r.str;
    if (end > -Infinity && r.x - end > r.size * 0.18 && !/\s$/.test(into[into.length - 1]?.text ?? '') && !/^\s/.test(text)) text = ' ' + text;
    end = r.x + r.w;
    const size = Math.round(r.size * 2) / 2;
    const run: DocRun = { text, bold: f?.bold, italic: f?.italic, font: f?.family, size: Math.abs(size - body) < 0.6 ? undefined : size };
    const prev = into[into.length - 1];
    if (prev && prev.bold === run.bold && prev.italic === run.italic && prev.font === run.font && prev.size === run.size) prev.text += run.text;
    else into.push(run);
  }
  return into;
}

function appendLine(runs: DocRun[], l: Line, fonts: Map<string, FontInfo>, body: number) {
  const last = runs[runs.length - 1];
  // Undo end-of-line hyphenation ("infor- mation"), otherwise join lines with a space.
  if (last && /[a-z]-$/.test(last.text)) last.text = last.text.slice(0, -1);
  else if (last && !/\s$/.test(last.text)) last.text += ' ';
  lineRuns(l, fonts, body, runs);
}

function lineX0(l: Line) {
  return l.runs[0].x;
}
function lineX1(l: Line) {
  const r = l.runs[l.runs.length - 1];
  return r.x + r.w;
}

export function toDocBlocks(pages: PageData[]) {
  const body = bodySize(pages.flatMap((p) => p.lines));
  const allLines = pages.flatMap((p) => p.lines);
  // Page margins: the most common left edge and the right-most text edge across the document.
  const lefts = allLines.map(lineX0).sort((a, b) => a - b);
  const left = lefts.length ? lefts[Math.floor(lefts.length * 0.1)] : 72;
  const w0 = pages[0]?.width ?? 612;
  const rights = allLines.map(lineX1).sort((a, b) => a - b);
  const right = rights.length ? w0 - rights[Math.floor(rights.length * 0.9)] : 72;
  const margin = {
    left: Math.min(108, Math.max(28, left)),
    right: Math.min(108, Math.max(28, right)),
    top: 48,
    bottom: 48,
  };
  const content = w0 - margin.left - margin.right;
  const blocks: DocBlock[] = [];
  const families = new Map<string, number>();
  for (const p of pages)
    for (const l of p.lines)
      for (const r of l.runs) {
        const fam = p.fonts.get(r.font ?? '')?.family;
        if (fam) families.set(fam, (families.get(fam) ?? 0) + r.str.length);
      }
  const mainFont = [...families.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'Calibri';

  pages.forEach((pg, pi) => {
    const firstOnPage = blocks.length;
    type Item = { y: number; line?: Line; img?: PageImage };
    const items: Item[] = [...pg.lines.map((l) => ({ y: l.y - l.size, line: l })), ...pg.images.map((img) => ({ y: img.y, img }))].sort((a, b) => a.y - b.y);
    const multi = items.map((it) => !!it.line && lineCells(it.line).length >= 2);
    let prevBottom = 0;
    let para: { runs: DocRun[]; last: Line; x0: number; block: DocBlock } | null = null;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.img) {
        para = null;
        const scale = Math.min(1, content / it.img.w);
        blocks.push({ kind: 'image', data: it.img.data, ext: it.img.ext, w: it.img.w * scale, h: it.img.h * scale, indent: Math.max(0, Math.min(content - it.img.w * scale, it.img.x - margin.left)) });
        prevBottom = it.img.y + it.img.h;
        continue;
      }
      const l = it.line!;
      // Table: two or more neighbouring lines split into the same kind of columns.
      if (multi[i] && multi[i + 1]) {
        let end = i;
        while (multi[end + 1] && items[end + 1].line && items[end + 1].line!.y - items[end].line!.y! < items[end].line!.size * 3) end++;
        if (end > i) {
          para = null;
          const tl = items.slice(i, end + 1).map((x) => x.line!);
          const rows = toRows(tl);
          // Column widths from the gaps between column starts.
          const starts: number[] = [];
          for (const ln of tl) for (const c of lineCells(ln)) if (!starts.some((s) => Math.abs(s - c.x) < 8)) starts.push(c.x);
          starts.sort((a, b) => a - b);
          const tableRight = Math.max(...tl.map(lineX1));
          // Plus room for the cell padding, so a word that fitted in the PDF does not wrap in Word.
          const widths = starts.map((s, k) => Math.max(24, (k + 1 < starts.length ? starts[k + 1] : tableRight) - s) + 10);
          const total = widths.reduce((a, b) => a + b, 0);
          const k = total > content ? content / total : 1;
          const boldRows = tl.map((ln) => ln.runs.every((r) => pg.fonts.get(r.font ?? '')?.bold));
          // Keep the gap above the table (an empty paragraph already adds about one line).
          const gapAbove = tl[0].y - tl[0].size - prevBottom - body * 1.2;
          if (gapAbove > 4 && blocks.length > firstOnPage) blocks.push({ kind: 'p', runs: [], before: Math.min(36, Math.round(gapAbove)) });
          blocks.push({
            kind: 'table',
            widths: widths.map((w) => w * k),
            rows: rows.map((r, ri) => r.map((c) => (c ? [{ text: c, bold: boldRows[ri] || undefined, font: undefined }] : []))),
          });
          prevBottom = tl[tl.length - 1].y;
          i = end;
          continue;
        }
      }
      const x0 = lineX0(l);
      const x1 = lineX1(l);
      const text = l.runs.map((r) => r.str).join('').trim();
      const gap = l.y - l.size - prevBottom;
      const k = l.size / body;
      const centered = Math.abs((x0 + x1) / 2 - pg.width / 2) < pg.width * 0.04 && x0 - margin.left > 36;
      const isHeading = k >= 1.18 && text.length < 140;
      const isBullet = BULLET.test(text);
      // Continue the paragraph when the line follows closely at the same size and indent.
      if (
        para &&
        !isHeading &&
        !isBullet &&
        gap < l.size * 0.9 &&
        Math.abs(l.size - para.last.size) < 1 &&
        Math.abs(x0 - para.x0) < l.size * 3 &&
        !(para.block as any).align?.match(/center/)
      ) {
        appendLine(para.runs, l, pg.fonts, body);
        para.last = l;
        prevBottom = l.y;
        continue;
      }
      const runs = lineRuns(l, pg.fonts, body);
      const block: DocBlock = {
        kind: 'p',
        runs,
        style: isHeading ? (k >= 1.8 ? 'Heading1' : k >= 1.4 ? 'Heading2' : 'Heading3') : undefined,
        align: centered ? 'center' : undefined,
        indent: centered ? 0 : Math.max(0, Math.round(x0 - margin.left)),
        hanging: isBullet ? 14 : undefined,
        before: Math.max(0, Math.min(36, Math.round(gap))),
      };
      blocks.push(block);
      para = isHeading ? null : { runs, last: l, x0, block };
      prevBottom = l.y;
    }
    const head = blocks[firstOnPage] as any;
    if (head) {
      if (pi > 0) head.pageBreakBefore = true;
      if (head.kind === 'p') head.before = 0;
    }
  });
  // The document default font already covers most runs; only name the font where it differs.
  for (const b of blocks) {
    const runs = b.kind === 'p' ? b.runs : b.kind === 'table' ? b.rows.flat(2) : [];
    for (const r of runs) if (r.font === mainFont) r.font = undefined;
  }
  return { blocks, margin, body, mainFont };
}

function toSheets(pages: PageData[], opts: { perPage: boolean; tablesOnly: boolean }, base: string): Sheet[] {
  const sheets: Sheet[] = [];
  let cur: Sheet | null = null;
  pages.forEach((pg, pi) => {
    const lines = pg.lines;
    const multi = lines.map((l) => lineCells(l).length >= 2);
    const inTable = lines.map((_, i) => multi[i] && (multi[i - 1] || multi[i + 1]));
    const useTables = inTable.some(Boolean);
    if (!cur || opts.perPage) {
      cur = { name: opts.perPage ? tr('pageN', { n: pi + 1 }) : base, rows: [], bold: new Set() };
      sheets.push(cur);
    } else if (cur.rows.length) cur.rows.push([]);
    const sheet: Sheet = cur;
    // Split the page into runs of table / non-table lines, keeping the reading order.
    let i = 0;
    while (i < lines.length) {
      const t = useTables ? inTable[i] : true;
      let j = i;
      while (j + 1 < lines.length && (useTables ? inTable[j + 1] : true) === t) j++;
      const chunk = lines.slice(i, j + 1);
      if (t) {
        const rows = toRows(chunk);
        rows.forEach((r, ri) => {
          const allBold = chunk[ri]?.runs.every((run: Run) => pg.fonts.get(run.font ?? '')?.bold);
          if (allBold) sheet.bold!.add(sheet.rows.length);
          sheet.rows.push(r.map((c): Cell => toCell(c)));
        });
      } else if (!opts.tablesOnly) {
        for (const l of chunk) sheet.rows.push([l.runs.map((r) => r.str).join(' ').replace(/\s+/g, ' ').trim()]);
      }
      i = j + 1;
    }
  });
  return sheets.filter((s) => s.rows.length);
}

const engine: Engine = {
  async run({ files, opts, progress }) {
    const f = files[0];
    const doc = await openPdf(await f.arrayBuffer());
    const n = doc.numPages;
    const want = str(opts.pages).trim() ? parseRanges(str(opts.pages), n).flat() : Array.from({ length: n }, (_, i) => i);
    const op = str(opts.op, 'docx');
    const withImages = op === 'docx' && opts.images !== false;
    const pages: PageData[] = [];
    const fontCache = new Map<string, FontInfo>();
    for (let i = 0; i < want.length; i++) {
      progress(i / want.length, tr('readingPage', { i: i + 1, n: want.length }));
      const page = await doc.getPage(want[i] + 1);
      const vp = page.getViewport({ scale: 1 });
      // The operator list loads the page's fonts, which we need for bold/italic.
      const images = withImages ? await pageImages(page) : (await page.getOperatorList(), []);
      const tc = await page.getTextContent();
      const fonts = new Map<string, FontInfo>();
      for (const it of tc.items as any[]) if (it.fontName && !fonts.has(it.fontName)) fonts.set(it.fontName, await fontInfo(page, it.fontName, (tc.styles as any)[it.fontName]?.fontFamily, fontCache));
      const { lines } = await pageLines(doc, want[i] + 1, page, true);
      // Text hidden behind a full-page scan is an OCR layer; keep it (it's the editable text) and drop the picture.
      const cover = images.find((im) => im.w * im.h > vp.width * vp.height * 0.8);
      const kept = cover && lines.length > 3 ? images.filter((im) => im !== cover) : images;
      pages.push({ lines, images: kept, width: vp.width, height: vp.height, fonts });
    }
    await closePdf(doc);
    const base = f.name.replace(/\.pdf$/i, '');
    const chars = pages.reduce((a, p) => a + p.lines.reduce((b, l) => b + l.runs.length, 0), 0);
    const imgs = pages.reduce((a, p) => a + p.images.length, 0);
    progress(0.97, tr('buildingFile'));
    if (op === 'xlsx') {
      if (!chars) throw new Error(tr('errNoTextLayer'));
      const sheets = toSheets(pages, { perPage: str(opts.sheets, 'one') === 'page', tablesOnly: str(opts.content, 'tables') === 'tables' }, base);
      if (!sheets.length) throw new Error(tr('errNoTables'));
      const rows = sheets.reduce((a, s) => a + s.rows.length, 0);
      return [{ name: `${base}.xlsx`, blob: await buildXlsx(sheets, base), check: { ok: true, label: tr('sheetsRows', { s: sheets.length, n: rows }) } }];
    }
    if (!chars && !imgs) throw new Error(tr('errNoTextLayer'));
    const { blocks, margin, body, mainFont } = toDocBlocks(pages);
    const first = pages[0];
    const blob = await buildDocx(blocks, { width: first.width, height: first.height, margin }, { font: mainFont, size: Math.round(body * 2) / 2, title: base });
    const note = !chars ? tr('scanNoteDocx') : undefined;
    return [{ name: `${base}.docx`, blob, note, check: { ok: true, label: trn('pages', pages.length) } }];
  },
};
export default engine;
