import { baseName, canvas, ctx2d, dims, loadImage } from '../image';
import { bool, str, type Engine, type Output } from './types';
import { tr } from '../i18n-client';

/*
 * Image to Text (OCR) with tesseract.js. The engine code, the WASM core and each language's
 * trained data download only when needed (English about 4 MB, Hindi about 2 MB) and are then
 * cached by the browser. Scanned PDFs work too: each page is rendered and read in turn.
 */

type TWorker = Awaited<ReturnType<(typeof import('tesseract.js'))['createWorker']>>;

let worker: TWorker | null = null;
let workerLangs = '';
let onProgress: (p: number, label: string) => void = () => {};

const LANGS: Record<string, string[]> = { eng: ['eng'], hin: ['hin'], both: ['hin', 'eng'] };

async function getWorker(lang: string) {
  const langs = LANGS[lang] ?? LANGS.eng;
  const key = langs.join('+');
  if (worker && workerLangs === key) return worker;
  await worker?.terminate();
  worker = null;
  const { createWorker } = await import('tesseract.js');
  worker = await createWorker(langs, 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') onProgress(m.progress, tr('ocrReading'));
      else if (/loading|initializ/i.test(m.status)) onProgress(m.progress, tr('ocrLoading'));
    },
  });
  workerLangs = key;
  return worker;
}

/** Small images read far better when enlarged to roughly 300 DPI text height. */
async function prepareImage(f: File): Promise<HTMLCanvasElement> {
  const img = await loadImage(f);
  const { w, h } = dims(img);
  const s = Math.max(w, h) < 1600 ? Math.min(3, 2000 / Math.max(w, h)) : Math.min(1, 5000 / Math.max(w, h));
  const c = canvas(w * s, h * s);
  const x = ctx2d(c);
  x.fillStyle = '#ffffff';
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

/** Joins wrapped lines into paragraphs, keeping blank-line breaks. */
const joinLines = (t: string) =>
  t
    .split(/\n{2,}/)
    .map((p) => p.replace(/-\n(?=\p{Ll})/gu, '').replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n');

const engine: Engine = {
  async run({ files, opts, progress }) {
    const out: Output[] = [];
    const lang = str(opts.lang, 'eng');
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const span = 1 / files.length;
      onProgress = (p, label) => progress(i * span + p * span, `${label} (${f.name})`);
      progress(i * span, tr('ocrLoading'));
      const w = await getWorker(lang);
      const images: HTMLCanvasElement[] = [];
      if (isPdf(f)) {
        const { openPdf, renderPage, closePdf } = await import('../pdfjs');
        const doc = await openPdf(await f.arrayBuffer());
        for (let p = 1; p <= doc.numPages; p++) images.push(await renderPage(doc, p, 3));
        await closePdf(doc);
      } else images.push(await prepareImage(f));
      const parts: string[] = [];
      let conf = 0;
      for (let p = 0; p < images.length; p++) {
        onProgress = (q, label) => progress(i * span + ((p + q) / images.length) * span, images.length > 1 ? `${label}: ${tr('pageN', { n: p + 1 })}` : label);
        const { data } = await w.recognize(images[p]);
        parts.push(data.text.trim());
        conf += data.confidence;
        images[p].width = images[p].height = 1;
      }
      let text = parts.join('\n\n\f\n').replace(/[ \t]+\n/g, '\n');
      if (bool(opts.join)) text = joinLines(text);
      const avg = conf / Math.max(1, images.length);
      const words = (text.match(/\S+/g) ?? []).length;
      out.push({
        name: `${baseName(f.name)}.txt`,
        blob: new Blob([text + '\n'], { type: 'text/plain;charset=utf-8' }),
        text,
        note: words && avg < 50 ? tr('ocrLow') : undefined,
        check: { ok: words > 0 && avg >= 60, label: words ? tr('ocrStats', { n: words, c: Math.round(avg) }) : tr('ocrNone') },
      });
    }
    return out;
  },
};
export default engine;
