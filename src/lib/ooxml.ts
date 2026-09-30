import JSZip from 'jszip';

/*
 * Minimal Office Open XML writers: just enough of DOCX and XLSX for converted PDFs.
 * Word and Excel, LibreOffice, Google Docs/Sheets and WPS all open these files.
 * Units: DOCX sizes are twips (1/20 pt) and half-points; images are EMU (12700 per pt).
 */

const esc = (s: string) =>
  s
    // XML 1.0 forbids most control characters; PDFs sometimes carry them in text.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const tw = (pt: number) => Math.round(pt * 20);

/* ------------------------------------------------------------------ */
/* DOCX                                                                */
/* ------------------------------------------------------------------ */

export interface DocRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  /** Points. */
  size?: number;
  font?: string;
  color?: string;
}

export interface DocPara {
  kind: 'p';
  runs: DocRun[];
  style?: 'Heading1' | 'Heading2' | 'Heading3' | 'Title';
  align?: 'left' | 'center' | 'right' | 'both';
  /** Points. */
  indent?: number;
  hanging?: number;
  before?: number;
  pageBreakBefore?: boolean;
}

export interface DocTable {
  kind: 'table';
  rows: DocRun[][][];
  /** Column widths in points. */
  widths: number[];
}

export interface DocImage {
  kind: 'image';
  data: Uint8Array;
  ext: 'png' | 'jpeg';
  /** Displayed size in points. */
  w: number;
  h: number;
  indent?: number;
  pageBreakBefore?: boolean;
}

export type DocBlock = DocPara | DocTable | DocImage;

export interface DocPage {
  /** Points. */
  width: number;
  height: number;
  margin: { top: number; right: number; bottom: number; left: number };
}

function runXml(r: DocRun) {
  const pr: string[] = [];
  if (r.font) pr.push(`<w:rFonts w:ascii="${esc(r.font)}" w:hAnsi="${esc(r.font)}" w:cs="${esc(r.font)}"/>`);
  if (r.bold) pr.push('<w:b/>');
  if (r.italic) pr.push('<w:i/>');
  if (r.color && r.color !== '000000') pr.push(`<w:color w:val="${r.color}"/>`);
  if (r.size) pr.push(`<w:sz w:val="${Math.round(r.size * 2)}"/><w:szCs w:val="${Math.round(r.size * 2)}"/>`);
  return `<w:r>${pr.length ? `<w:rPr>${pr.join('')}</w:rPr>` : ''}<w:t xml:space="preserve">${esc(r.text)}</w:t></w:r>`;
}

function paraXml(p: DocPara) {
  const pr: string[] = [];
  if (p.style) pr.push(`<w:pStyle w:val="${p.style}"/>`);
  if (p.pageBreakBefore) pr.push('<w:pageBreakBefore/>');
  pr.push(`<w:spacing w:before="${tw(p.before ?? 0)}" w:after="0"/>`);
  if (p.indent || p.hanging) pr.push(`<w:ind w:left="${tw((p.indent ?? 0) + (p.hanging ?? 0))}"${p.hanging ? ` w:hanging="${tw(p.hanging)}"` : ''}/>`);
  if (p.align && p.align !== 'left') pr.push(`<w:jc w:val="${p.align}"/>`);
  return `<w:p><w:pPr>${pr.join('')}</w:pPr>${p.runs.map(runXml).join('')}</w:p>`;
}

function tableXml(t: DocTable) {
  const grid = t.widths.map((w) => `<w:gridCol w:w="${tw(w)}"/>`).join('');
  const border = (s: string) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>`;
  const rows = t.rows
    .map(
      (row) =>
        `<w:tr>${row
          .map(
            (cell, i) =>
              `<w:tc><w:tcPr><w:tcW w:w="${tw(t.widths[i] ?? 60)}" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr>${cell.map(runXml).join('')}</w:p></w:tc>`,
          )
          .join('')}</w:tr>`,
    )
    .join('');
  const borders = `<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(border).join('')}</w:tblBorders>`;
  // An empty paragraph after the table keeps two neighbouring tables from merging in Word.
  return `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/>${borders}<w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="72" w:type="dxa"/><w:right w:w="72" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${rows}</w:tbl><w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr></w:p>`;
}

function imageXml(img: DocImage, rid: string, id: number) {
  const cx = Math.round(img.w * 12700);
  const cy = Math.round(img.h * 12700);
  const pr: string[] = [];
  if (img.pageBreakBefore) pr.push('<w:pageBreakBefore/>');
  pr.push('<w:spacing w:before="0" w:after="0"/>');
  if (img.indent) pr.push(`<w:ind w:left="${tw(img.indent)}"/>`);
  return `<w:p><w:pPr>${pr.join('')}</w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Picture ${id}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="image${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
}

const STYLES = (font: string, size: number) => `${XML}<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${esc(font)}" w:hAnsi="${esc(font)}" w:eastAsia="${esc(font)}" w:cs="${esc(font)}"/><w:sz w:val="${Math.round(size * 2)}"/><w:szCs w:val="${Math.round(size * 2)}"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/></w:rPr></w:style>
</w:styles>`;

export async function buildDocx(blocks: DocBlock[], page: DocPage, defaults: { font: string; size: number; title?: string }): Promise<Blob> {
  const zip = new JSZip();
  const rels: string[] = [`<Relationship Id="rIdStyles" Type="${REL}/styles" Target="styles.xml"/>`];
  let imgN = 0;
  const body = blocks
    .map((b) => {
      if (b.kind === 'p') return paraXml(b);
      if (b.kind === 'table') return tableXml(b);
      imgN++;
      const name = `image${imgN}.${b.ext === 'png' ? 'png' : 'jpeg'}`;
      zip.file(`word/media/${name}`, b.data);
      rels.push(`<Relationship Id="rIdImg${imgN}" Type="${REL}/image" Target="media/${name}"/>`);
      return imageXml(b, `rIdImg${imgN}`, imgN);
    })
    .join('');
  const m = page.margin;
  const sect = `<w:sectPr><w:pgSz w:w="${tw(page.width)}" w:h="${tw(page.height)}"${page.width > page.height ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${tw(m.top)}" w:right="${tw(m.right)}" w:bottom="${tw(m.bottom)}" w:left="${tw(m.left)}" w:header="360" w:footer="360" w:gutter="0"/></w:sectPr>`;
  zip.file(
    '[Content_Types].xml',
    `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
  );
  zip.file('_rels/.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`);
  zip.file('docProps/core.xml', coreXml(defaults.title));
  zip.file('word/_rels/document.xml.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`);
  zip.file('word/styles.xml', STYLES(defaults.font, defaults.size));
  zip.file(
    'word/document.xml',
    `${XML}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="${REL}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${body}${sect}</w:body></w:document>`,
  );
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

function coreXml(title?: string) {
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  return `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">${title ? `<dc:title>${esc(title)}</dc:title>` : ''}<dc:creator>108pdf.com</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`;
}

/* ------------------------------------------------------------------ */
/* XLSX                                                                */
/* ------------------------------------------------------------------ */

/** A number with a built-in format: 3 = #,##0 and 4 = #,##0.00. */
export type Cell = string | number | null | { n: number; fmt: 3 | 4 };
export interface Sheet {
  name: string;
  rows: Cell[][];
  /** Row indexes to show in bold (table headers). */
  bold?: Set<number>;
}

const colName = (i: number) => {
  let s = '';
  for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
};

/** Sheet names: max 31 chars, no []:*?/\ and unique. */
function sheetNames(names: string[]) {
  const used = new Set<string>();
  return names.map((n) => {
    const base = n.replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, 28) || 'Sheet';
    let s = base;
    for (let k = 2; used.has(s.toLowerCase()); k++) s = `${base} ${k}`;
    used.add(s.toLowerCase());
    return s;
  });
}

function sheetXml(sh: Sheet) {
  const cols: number[] = [];
  for (const r of sh.rows) r.forEach((c, i) => (cols[i] = Math.max(cols[i] ?? 0, Math.min(60, c !== null && typeof c === 'object' ? String(c.n).length + 4 : String(c ?? '').length))));
  const colsXml = cols.length ? `<cols>${cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.max(8, w + 2)}" customWidth="1"/>`).join('')}</cols>` : '';
  const rows = sh.rows
    .map((r, ri) => {
      const s = sh.bold?.has(ri) ? ' s="1"' : '';
      const cells = r
        .map((c, ci) => {
          if (c === null || c === '') return '';
          const ref = `${colName(ci)}${ri + 1}`;
          if (typeof c === 'number') return `<c r="${ref}"${s}><v>${c}</v></c>`;
          // Styles 2..5: #,##0 and #,##0.00, then the same in bold.
          if (typeof c === 'object') return `<c r="${ref}" s="${(c.fmt === 3 ? 2 : 3) + (s ? 2 : 0)}"><v>${c.n}</v></c>`;
          return `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${esc(c)}</t></is></c>`;
        })
        .join('');
      return `<row r="${ri + 1}">${cells}</row>`;
    })
    .join('');
  return `${XML}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL}">${colsXml}<sheetData>${rows}</sheetData></worksheet>`;
}

export async function buildXlsx(sheets: Sheet[], title?: string): Promise<Blob> {
  const zip = new JSZip();
  const names = sheetNames(sheets.map((s) => s.name));
  zip.file(
    '[Content_Types].xml',
    `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
  );
  zip.file('_rels/.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`);
  zip.file('docProps/core.xml', coreXml(title));
  zip.file(
    'xl/workbook.xml',
    `${XML}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL}"><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rIdStyles" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
  );
  zip.file(
    'xl/styles.xml',
    `${XML}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="3" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/><xf numFmtId="4" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/></cellXfs></styleSheet>`,
  );
  sheets.forEach((s, i) => zip.file(`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)));
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

/**
 * Turns a cell's text into a number when it clearly is one ("1,23,456.50", "-12", "(300.00)", "₹ 500").
 * Leading zeros, long digit strings (account numbers), dates and percentages stay text.
 */
export function toCell(s: string): Cell {
  const t = s.trim();
  if (!t) return null;
  const m = /^([-+]?)\s*(?:[₹$€£¥]|Rs\.?|INR)?\s*(\()?([-+]?)(\d{1,3}(?:,\d{2,3})+|\d+)(\.\d+)?(\))?\s*(Cr|Dr)?$/i.exec(t);
  if (!m) return t;
  const [, sign, open, sign2, int, frac = '', close, crdr] = m;
  if (!!open !== !!close) return t;
  const digits = int.replace(/,/g, '');
  if ((digits.length > 1 && digits.startsWith('0') && !frac) || digits.length > 15) return t;
  const n = Number(digits + frac);
  if (!Number.isFinite(n)) return t;
  // "Cr"/"Dr" suffixes are meaningful in statements; keep them as text so nothing is lost.
  if (crdr) return t;
  const v = sign === '-' || sign2 === '-' || open ? -n : n;
  // Keep the look of the source: two decimals or thousands separators become a number format.
  if (frac.length === 3) return { n: v, fmt: 4 };
  if (int.includes(',')) return { n: v, fmt: 3 };
  return v;
}
