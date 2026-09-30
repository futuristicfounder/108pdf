import type { WorkerBrowserConverter } from '@matbee/libreoffice-converter/browser';
import { tr } from './i18n-client';
import { formatBytes } from './image';

/*
 * LibreOffice compiled to WebAssembly (@matbee/libreoffice-converter), for Word/Excel/PowerPoint
 * to PDF with desktop-grade layout. Everything runs in a worker on the visitor's device.
 *
 * The engine is ~250 MB raw (~57 MB with brotli), far over Cloudflare Pages' 25 MB file limit
 * and jsDelivr's 150 MB package limit, so it is served from our own bucket (Cloudflare R2) set
 * in PUBLIC_LO_BASE; in dev a Vite middleware serves it from node_modules at /lo/.
 * Files are downloaded once into Cache Storage and handed to the worker as blob: URLs, so later
 * visits start without any network.
 *
 * LibreOffice uses threads (SharedArrayBuffer), which browsers only allow on cross-origin
 * isolated pages: the Office-to-PDF pages are served with COOP/COEP headers (public/_headers).
 */

const BASE = (import.meta.env.PUBLIC_LO_BASE as string | undefined) || '/lo/';
/** Package version plus our patch revision (scripts/office-assets.mjs); bump either to refresh caches. */
const VERSION = '2.7.2-p1';
const CACHE = `108pdf-lo-${VERSION}`;

/** Raw sizes, for progress when the server sends compressed bodies (content-length is then the compressed size). */
const FILES = {
  worker: { name: 'browser.worker.global.js', size: 110_190 },
  js: { name: 'soffice.js', size: 444_153 },
  pthread: { name: 'soffice.worker.js', size: 3_221 },
  wasm: { name: 'soffice.wasm', size: 147_416_331 },
  data: { name: 'soffice.data', size: 99_735_918 },
} as const;
/** Start-up counts as stuck after this long without progress (a healthy step takes well under a second). */
const STALL_MS = 8_000;
const TOTAL = Object.values(FILES).reduce((a, f) => a + f.size, 0);

type Progress = (fraction: number, label: string) => void;

/** Fetches one file through Cache Storage, reporting bytes as they arrive, and returns a blob: URL. */
async function cachedUrl(file: { name: string; size: number }, onBytes: (n: number) => void): Promise<string> {
  const url = `${BASE}${file.name}?v=${VERSION}`;
  let cache: Cache | null = null;
  try {
    cache = await caches.open(CACHE);
    const hit = await cache.match(url);
    if (hit) {
      onBytes(file.size);
      return URL.createObjectURL(await hit.blob());
    }
  } catch {
    cache = null; // private mode or blocked storage: download every time
  }
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(tr('errOfficeDownload'));
  const type = res.headers.get('content-type') || (file.name.endsWith('.wasm') ? 'application/wasm' : file.name.endsWith('.js') ? 'text/javascript' : 'application/octet-stream');
  // Stream once: count bytes for the progress bar while collecting parts into a Blob (disk-backed in most browsers).
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    onBytes(value.length);
  }
  const blob = new Blob(parts as BlobPart[], { type });
  try {
    await cache?.put(url, new Response(blob, { headers: { 'content-type': type } }));
  } catch {
    /* quota full: it just downloads again next time */
  }
  return URL.createObjectURL(blob);
}

let conv: Promise<WorkerBrowserConverter> | null = null;
let listener: Progress = () => {};

export function officeReady(onProgress: Progress): Promise<WorkerBrowserConverter> {
  listener = onProgress;
  if (!self.crossOriginIsolated || typeof SharedArrayBuffer === 'undefined') return Promise.reject(new Error(tr('errOfficeIsolation')));
  conv ??= (async () => {
    // Drop engines cached by older releases; each is ~250 MB.
    try {
      for (const k of await caches.keys()) if (k.startsWith('108pdf-lo-') && k !== CACHE) await caches.delete(k);
    } catch {
      /* storage blocked */
    }
    let got = 0;
    const bump = (n: number) => {
      got += n;
      listener(Math.min(0.6, (got / TOTAL) * 0.6), tr('officeDownload', { got: formatBytes(Math.min(got, TOTAL)), total: formatBytes(TOTAL) }));
    };
    const [worker, js, pthread, wasm, data] = await Promise.all([FILES.worker, FILES.js, FILES.pthread, FILES.wasm, FILES.data].map((f) => cachedUrl(f, bump)));
    const { WorkerBrowserConverter } = await import('@matbee/libreoffice-converter/browser');
    // LibreOffice's start-up sometimes deadlocks between its threads (about one boot in two in
    // Chrome); a fresh worker then boots in a second or two. So: if start-up stalls after the
    // module is compiled, kill the worker and boot again.
    for (let attempt = 1; ; attempt++) {
      let last = Date.now();
      let pct = 0;
      const c = new WorkerBrowserConverter({
        browserWorkerJs: worker,
        sofficeJs: js,
        sofficeWorkerJs: pthread,
        sofficeWasm: wasm,
        sofficeData: data,
        onProgress: (p) => {
          last = Date.now();
          pct = p.percent;
          listener(0.6 + Math.min(1, p.percent / 100) * 0.35, tr('officeStart'));
        },
      });
      let timer = 0;
      const stalled = new Promise<'stalled'>((res) => {
        // Slow phones and busy machines can take longer per step, so allow more time on each retry.
        const limit = STALL_MS * attempt;
        timer = window.setInterval(() => pct >= 55 && Date.now() - last > limit && res('stalled'), 1000);
      });
      try {
        const r = await Promise.race([c.initialize().then(() => 'ok' as const), stalled]);
        if (r === 'ok') return c;
      } finally {
        clearInterval(timer);
      }
      (c as any).worker?.terminate();
      if (attempt >= 5) throw new Error(tr('errOfficeStart'));
    }
  })();
  conv.catch(() => (conv = null));
  // Once ready, stop init progress from overwriting the conversion labels.
  return conv.then((c) => {
    listener = () => {};
    return c;
  });
}
