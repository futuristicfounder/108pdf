import { PDFDocument } from 'pdf-lib';
import { tr } from './i18n-client';

export async function loadPdf(file: File | ArrayBuffer): Promise<PDFDocument> {
  const bytes = file instanceof ArrayBuffer ? file : await file.arrayBuffer();
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (e: any) {
    if (/encrypt/i.test(e?.message ?? '')) {
      throw new Error(file instanceof File ? tr('errPdfPasswordNamed', { name: file.name }) : tr('errPdfPassword'));
    }
    throw new Error(file instanceof File ? tr('errPdfReadNamed', { name: file.name }) : tr('errPdfRead'));
  }
}

export async function savePdf(doc: PDFDocument): Promise<Blob> {
  doc.setProducer('108pdf.com');
  doc.setCreator('108pdf.com');
  const bytes = await doc.save({ useObjectStreams: true });
  return new Blob([bytes as BlobPart], { type: 'application/pdf' });
}

export const pdfName = (name: string, suffix: string) => `${name.replace(/\.pdf$/i, '')}-${suffix}.pdf`;

/** Parses "1-3, 5, 8-" into groups of 0-based page indexes. */
export function parseRanges(input: string, count: number): number[][] {
  const groups: number[][] = [];
  for (const raw of input.split(/[,;]+/)) {
    const part = raw.trim();
    if (!part) continue;
    const m = part.match(/^(\d+)?\s*(?:-|to)\s*(\d+)?$/i) ?? part.match(/^(\d+)$/);
    if (!m) throw new Error(tr('errRange', { part }));
    const a = m[2] === undefined && !part.includes('-') ? parseInt(m[1]) : parseInt(m[1] ?? '1');
    const b = part.includes('-') || /to/i.test(part) ? parseInt(m[2] ?? String(count)) : a;
    if (a < 1 || b < 1 || a > count || b > count) throw new Error(tr('errNoPage', { p: Math.max(a, b), n: count }));
    const [lo, hi] = a <= b ? [a, b] : [b, a];
    groups.push(Array.from({ length: hi - lo + 1 }, (_, i) => lo - 1 + i));
  }
  if (!groups.length) throw new Error(tr('errNoRange'));
  return groups;
}
