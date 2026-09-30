import { tr } from './i18n-client';
import { formatBytes } from './image';

import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';

/*
 * Shared ONNX Runtime Web loader for the AI image tools (Remove Background, Upscale).
 * The 14 MB runtime WASM ships with the site. Models are served from our own origin
 * (public/models/, written by `node scripts/models.mjs`, or PUBLIC_MODEL_BASE such as an R2
 * bucket), with Hugging Face as a fallback: some networks block huggingface.co outright.
 * Big models are split into parts under Cloudflare's 25 MiB per-file limit and joined here.
 * Everything downloads once, on first use, then loads from Cache Storage. Images are still
 * processed on the device; nothing is uploaded.
 */

export interface ModelSpec {
  /** File name under the model base, e.g. "ormbg-quantized.onnx". */
  name: string;
  /** Number of parts it is split into on our origin (name.0, name.1, ...); 1 = not split. */
  parts: number;
  /** Fallback URL (Hugging Face). */
  remote: string;
}

const MODEL_BASE = (import.meta.env.PUBLIC_MODEL_BASE as string | undefined) || '/models/';

type Ort = typeof import('onnxruntime-web/wasm');
export type Session = import('onnxruntime-web/wasm').InferenceSession;

const CACHE = '108pdf-models-v1';

let ortP: Promise<Ort> | null = null;
export function loadOrt(): Promise<Ort> {
  return (ortP ??= import('onnxruntime-web/wasm').then((ort) => {
    ort.env.wasm.wasmPaths = { wasm: new URL(ortWasm, location.href).href };
    // Threads need cross-origin isolation; without it ORT quietly uses one thread.
    ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
    // Run inference in ORT's own worker so the page (and its progress bar) stays responsive.
    ort.env.wasm.proxy = true;
    return ort;
  }));
}

/** Downloads one URL with progress into `chunks`, returning the bytes read. */
async function download(url: string, chunks: Uint8Array[], onBytes: (got: number, total: number) => void): Promise<void> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`${res.status} ${url}`);
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader();
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    onBytes(got, total);
  }
}

/** Downloads a model with progress (our origin first, then the fallback), keeping a copy in Cache Storage. */
async function fetchModel(spec: ModelSpec, onProgress: (f: number, label: string) => void): Promise<ArrayBuffer> {
  const key = `${location.origin}/__model/${spec.name}`;
  let cache: Cache | null = null;
  try {
    cache = await caches.open(CACHE);
    const hit = (await cache.match(key)) ?? (await cache.match(spec.remote));
    if (hit) return await hit.arrayBuffer();
  } catch {
    cache = null; // private mode or blocked storage: just download
  }
  const local = spec.parts > 1 ? Array.from({ length: spec.parts }, (_, i) => `${MODEL_BASE}${spec.name}.${i}`) : [`${MODEL_BASE}${spec.name}`];
  const sources = [local, [spec.remote]];
  let chunks: Uint8Array[] = [];
  let lastErr: unknown = null;
  for (const urls of sources) {
    chunks = [];
    let before = 0;
    try {
      for (let i = 0; i < urls.length; i++) {
        const start = before;
        await download(urls[i], chunks, (got, total) => {
          before = start + got;
          // Parts are about the same size, so estimate the whole from the current one.
          const whole = total ? total * urls.length : 0;
          onProgress(whole ? before / whole : 0, tr('modelDownload', { got: formatBytes(before), total: whole ? formatBytes(whole) : '?' }));
        });
      }
      lastErr = null;
      break;
    } catch (e) {
      lastErr = e;
    }
  }
  if (lastErr) throw new Error(tr('errModel'));
  const got = chunks.reduce((a, c) => a + c.length, 0);
  const buf = new Uint8Array(got);
  let o = 0;
  for (const c of chunks) {
    buf.set(c, o);
    o += c.length;
  }
  try {
    await cache?.put(key, new Response(buf, { headers: { 'content-type': 'application/octet-stream' } }));
  } catch {
    /* quota full: fine, it just downloads again next time */
  }
  return buf.buffer;
}

const sessions = new Map<string, Promise<Session>>();

export function getSession(spec: ModelSpec, onProgress: (f: number, label: string) => void = () => {}): Promise<Session> {
  let s = sessions.get(spec.name);
  if (!s) {
    s = (async () => {
      const ort = await loadOrt();
      const bytes = await fetchModel(spec, onProgress);
      onProgress(1, tr('modelStart'));
      return ort.InferenceSession.create(new Uint8Array(bytes), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    })();
    s.catch(() => sessions.delete(spec.name));
    sessions.set(spec.name, s);
  }
  return s;
}

/** Lets the page repaint between heavy steps so progress stays visible. */
export const yieldFrame = () => new Promise<void>((r) => setTimeout(r, 0));
