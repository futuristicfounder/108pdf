import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { tr } from './i18n-client';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export type { PDFDocumentProxy };

export async function openPdf(bytes: ArrayBuffer, password?: string): Promise<PDFDocumentProxy> {
  try {
    // pdf.js transfers the buffer to its worker, so always hand it a copy.
    return await pdfjs.getDocument({ data: new Uint8Array(bytes.slice(0)), isEvalSupported: false, password }).promise;
  } catch (e: any) {
    if (e?.name === 'PasswordException') throw new Error(tr(password ? 'errWrongPassword' : 'errPdfPassword'));
    throw new Error(tr('errPdfRead'));
  }
}

const MAX_SIDE = 5000;

/** Renders a page to a white-backed canvas. `scale` 1 = 72 DPI. */
export async function renderPage(doc: PDFDocumentProxy, pageNo: number, scale: number, rotation = 0): Promise<HTMLCanvasElement> {
  const page = await doc.getPage(pageNo);
  let viewport = page.getViewport({ scale, rotation: (page.rotate + rotation) % 360 });
  const over = Math.max(viewport.width, viewport.height) / MAX_SIDE;
  if (over > 1) viewport = page.getViewport({ scale: scale / over, rotation: (page.rotate + rotation) % 360 });
  const c = document.createElement('canvas');
  c.width = Math.floor(viewport.width);
  c.height = Math.floor(viewport.height);
  // 'print' intent skips pdf.js's requestAnimationFrame pacing, which stalls in background tabs.
  await page.render({ canvas: c, viewport, background: '#ffffff', intent: 'print' }).promise;
  page.cleanup();
  return c;
}

/** Page size in PDF points at the page's own rotation. */
export async function pageSize(doc: PDFDocumentProxy, pageNo: number) {
  const page = await doc.getPage(pageNo);
  const vp = page.getViewport({ scale: 1 });
  return { w: vp.width, h: vp.height };
}

/** Frees the worker-side document. */
export async function closePdf(doc: PDFDocumentProxy) {
  await (doc as any).loadingTask?.destroy?.();
}
