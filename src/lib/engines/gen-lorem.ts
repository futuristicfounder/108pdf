import { bool, num, str, type Engine } from './types';
import { tr } from '../i18n-client';

/* Lorem ipsum generator. Live preview in the workspace; Run saves it as a text file. */

const WORDS =
  'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum curabitur pretium tincidunt lacus nulla gravida orci a odio nullam varius turpis et commodo pharetra est eros bibendum elit nec luctus magna felis sollicitudin mauris integer in mauris eu nibh euismod gravida praesent ultrices massa quis fringilla vestibulum aliquam'.split(' ');
const CLASSIC = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit';

/** Small seeded PRNG so the preview and the download match. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

function sentence(r: () => number) {
  const n = 6 + Math.floor(r() * 10);
  const w = Array.from({ length: n }, () => WORDS[Math.floor(r() * WORDS.length)]);
  if (n > 8) w[Math.floor(n / 2)] += ',';
  const s = w.join(' ');
  return s[0].toUpperCase() + s.slice(1) + '.';
}

function paragraph(r: () => number) {
  return Array.from({ length: 4 + Math.floor(r() * 4) }, () => sentence(r)).join(' ');
}

export function lorem(opts: Record<string, unknown>, seed = 108) {
  const r = rng(seed);
  const count = Math.max(1, Math.min(500, Math.round(num(opts.count, 5))));
  const unit = str(opts.unit, 'paragraphs');
  const classic = opts.classic === undefined ? true : bool(opts.classic);
  let parts: string[];
  if (unit === 'words') {
    const w = Array.from({ length: count }, () => WORDS[Math.floor(r() * WORDS.length)]);
    if (classic) w.splice(0, Math.min(count, 5), ...'lorem ipsum dolor sit amet'.split(' ').slice(0, Math.min(count, 5)));
    w[0] = w[0][0].toUpperCase() + w[0].slice(1);
    parts = [w.join(' ') + '.'];
  } else if (unit === 'sentences') {
    const s = Array.from({ length: count }, () => sentence(r));
    if (classic) s[0] = CLASSIC + '.';
    parts = [s.join(' ')];
  } else {
    parts = Array.from({ length: count }, () => paragraph(r));
    if (classic) parts[0] = `${CLASSIC}, ${parts[0][0].toLowerCase()}${parts[0].slice(1)}`;
  }
  const as = str(opts.as, 'text');
  if (as === 'html') return parts.map((p) => `<p>${p}</p>`).join('\n');
  return parts.join('\n\n');
}

const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

function render(ctx: Parameters<NonNullable<Engine['prepare']>>[0]) {
  const text = lorem(ctx.opts);
  const words = text.replace(/<[^>]+>/g, ' ').trim().split(/\s+/).length;
  ctx.workspace.innerHTML = `<div class="grid gap-3">
    <div class="flex items-center justify-between gap-2">
      <span class="text-[13px] text-muted">${esc(tr('wordCount', { n: words, c: text.length }))}</span>
      <button type="button" class="btn btn-quiet px-3 py-1.5 text-[13px]" data-copy>${esc(tr('copy'))}</button>
    </div>
    <textarea readonly rows="14" class="field-input text-[15px] leading-relaxed">${esc(text)}</textarea>
  </div>`;
  ctx.workspace.querySelector<HTMLButtonElement>('[data-copy]')!.onclick = async (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    await navigator.clipboard?.writeText(text).catch(() => {});
    b.textContent = tr('copied');
    setTimeout(() => (b.textContent = tr('copy')), 1200);
  };
}

const engine: Engine = {
  prepare: render,
  update: render,
  async run({ opts }) {
    const text = lorem(opts);
    const as = str(opts.as, 'text');
    const ext = as === 'html' ? 'html' : as === 'md' ? 'md' : 'txt';
    return [{ name: `lorem-ipsum.${ext}`, blob: new Blob([text + '\n'], { type: as === 'html' ? 'text/html' : 'text/plain' }), check: { ok: true, label: tr('wordCount', { n: text.split(/\s+/).length, c: text.length }) } }];
  },
};
export default engine;
