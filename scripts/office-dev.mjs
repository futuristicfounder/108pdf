import fs from 'node:fs';
import path from 'node:path';
import { FILES, PKG, TYPES, patched } from './office-assets.mjs';

/*
 * Dev-only Vite plugin for the Office-to-PDF tools:
 *  - serves the LibreOffice WASM files from node_modules at /lo/ (production uses R2, see PUBLIC_LO_BASE)
 *  - sends the cross-origin isolation headers those pages need for SharedArrayBuffer
 * Keep OFFICE_PAGES in sync with public/_headers.
 */

export const OFFICE_PAGES = ['word-to-pdf', 'excel-to-pdf', 'ppt-to-pdf'];

const cache = new Map();

export function officeDev() {
  const page = new RegExp(`^(/[a-z]{2})?/(${OFFICE_PAGES.join('|')})(\\.html)?/?(\\?.*)?$`);
  return {
    name: '108pdf-office-dev',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url ?? '';
        // Test helper: the browser can POST a tool's output here to inspect it on disk (.samples/out/).
        if (req.method === 'POST' && url.startsWith('/__save?')) {
          const name = path.basename(new URLSearchParams(url.slice(7)).get('name') ?? 'out.bin');
          const dir = path.resolve('.samples/out');
          fs.mkdirSync(dir, { recursive: true });
          req.pipe(fs.createWriteStream(path.join(dir, name))).on('finish', () => res.end('ok'));
          return;
        }
        // Test helper: GET /__sample/<name> serves a file from .samples/ so a test page can load it.
        if (req.method === 'GET' && url.startsWith('/__sample/')) {
          const name = decodeURIComponent(url.slice(10).split('?')[0]);
          const dir = path.resolve('.samples');
          const file = path.resolve(dir, name);
          if (!file.startsWith(dir + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return next();
          res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
          const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript' };
          if (types[path.extname(file)]) res.setHeader('Content-Type', types[path.extname(file)]);
          res.setHeader('Content-Length', fs.statSync(file).size);
          fs.createReadStream(file).pipe(res);
          return;
        }
        if (url.startsWith('/lo/')) {
          const name = url.slice(4).split('?')[0];
          const rel = FILES[name];
          if (!rel) return next();
          res.setHeader('Content-Type', TYPES[path.extname(name)] ?? 'application/octet-stream');
          res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
          if (!cache.has(name)) cache.set(name, patched(name));
          const text = cache.get(name);
          if (text !== null) return res.end(text);
          const file = path.join(PKG, rel);
          res.setHeader('Content-Length', fs.statSync(file).size);
          fs.createReadStream(file).pipe(res);
          return;
        }
        if (page.test(url)) {
          res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
          res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
        }
        next();
      });
    },
  };
}
