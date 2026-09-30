import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

/*
 * LibreOffice WASM assets for the Office-to-PDF tools, shared by the dev server and the R2 upload.
 *
 * Two patches to the published package (v2.7.2):
 *  - soffice.js starts only 4 pthread workers. In a browser a worker cannot start while its parent
 *    thread is blocked waiting for it, so when LibreOffice needs a 5th thread the whole engine
 *    deadlocks (Node is fine, its workers start independently). We pre-start 12.
 *  - browser.worker.global.js turns on SAL_LOG=+ALL, which floods the console and slows startup.
 *
 * Run `node scripts/office-assets.mjs` to write brotli-compressed copies to .lo-dist/ for R2
 * (upload with Content-Encoding: br and the Content-Type printed for each file).
 */

export const PKG = path.resolve('node_modules/@matbee/libreoffice-converter');
export const FILES = {
  'browser.worker.global.js': 'dist/browser.worker.global.js',
  'soffice.js': 'wasm/soffice.js',
  'soffice.worker.js': 'wasm/soffice.worker.js',
  'soffice.wasm': 'wasm/soffice.wasm',
  'soffice.data': 'wasm/soffice.data',
};
export const TYPES = { '.js': 'text/javascript', '.wasm': 'application/wasm', '.data': 'application/octet-stream' };
export const POOL = 12;

function replaceOnce(src, from, to, file) {
  if (!src.includes(from)) throw new Error(`office-assets: patch target not found in ${file}; check the package version`);
  return src.replace(from, to);
}

/** Patched text for the two JS files; null for binaries (served as they are). */
export function patched(name) {
  const file = path.join(PKG, FILES[name]);
  if (name === 'soffice.js') return replaceOnce(fs.readFileSync(file, 'utf8'), 'var pthreadPoolSize=4;', `var pthreadPoolSize=${POOL};`, name);
  if (name === 'browser.worker.global.js') {
    let s = fs.readFileSync(file, 'utf8');
    s = replaceOnce(s, 'a.ENV.SAL_LOG="+ALL"', 'a.ENV.SAL_LOG="-WARN-INFO"', name);
    return s;
  }
  return null;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const out = path.resolve('.lo-dist');
  fs.mkdirSync(out, { recursive: true });
  for (const name of Object.keys(FILES)) {
    const text = patched(name);
    const buf = text !== null ? Buffer.from(text) : fs.readFileSync(path.join(PKG, FILES[name]));
    const br = zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length } });
    fs.writeFileSync(path.join(out, name), br);
    console.log(`${name}\t${(buf.length / 1e6).toFixed(1)} MB -> ${(br.length / 1e6).toFixed(1)} MB br\t${TYPES[path.extname(name)]}`);
  }
}
