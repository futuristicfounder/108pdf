import { localHref, tr } from '../lib/i18n-client';

export interface Entry {
  s: string; // slug
  n: string; // name
  d: string; // short description
  c: string; // category label
  k: string; // category key
  p: 0 | 1; // pro
  w: string; // search words
}

let cache: Promise<Entry[]> | null = null;

export function loadIndex(): Promise<Entry[]> {
  cache ??= fetch(localHref('/search.json'))
    .then((r) => r.json() as Promise<Entry[]>)
    .catch(() => {
      cache = null;
      return [];
    });
  return cache;
}

const SYNONYMS: Record<string, string> = {
  reduce: 'compress',
  shrink: 'compress',
  smaller: 'compress',
  combine: 'merge',
  join: 'merge',
  jpeg: 'jpg',
  photo: 'image',
  picture: 'image',
  pic: 'image',
  sign: 'signature',
  cut: 'crop',
  kb: 'kb',
};

function normalise(q: string) {
  return q
    .toLowerCase()
    .normalize('NFC')
    .replace(/(\d+)\s*(kb|mb)/g, '$1$2')
    // Split on anything that is not a letter, mark or digit, and between Latin and non-Latin runs ("pdf結合" -> "pdf", "結合").
    .replace(/([a-z0-9.])(?=[^\x00-\x7f])|([^\x00-\x7f])(?=[a-z0-9])/g, '$1$2 ')
    .split(/[^\p{L}\p{M}\p{N}.]+/u)
    .filter(Boolean)
    .map((w) => SYNONYMS[w] ?? w);
}

export function rank(index: Entry[], query: string, limit = 8): Entry[] {
  const words = normalise(query);
  if (!words.length) return [];
  const scored: Array<[number, Entry]> = [];
  for (const e of index) {
    const hay = `${e.s.replace(/-/g, ' ')} ${e.w}`;
    let score = 0;
    let all = true;
    for (const w of words) {
      if (hay.includes(w)) score += w.length > 2 ? 3 : 1;
      else if (w === 'image' && hay.includes('jpg')) score += 1;
      else all = false;
    }
    if (!score) continue;
    if (all) score += 10;
    if (e.n.toLowerCase().startsWith(words[0])) score += 4;
    if (e.p) score -= 3;
    score -= e.s.length / 100;
    scored.push([score, e]);
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, limit).map((x) => x[1]);
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function renderResult(e: Entry, active = false) {
  return `<li role="option" class="group" aria-selected="${active}" data-slug="${e.s}">
    <a href="${localHref(`/${e.s}`)}" class="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-parchment group-aria-selected:bg-parchment">
      <span class="min-w-0 flex-1">
        <span class="flex items-center gap-2 text-[15px] font-semibold text-ink">${escapeHtml(e.n)}${e.p ? `<span class="badge-soon">${escapeHtml(tr('badgeSoon'))}</span>` : ''}</span>
        <span class="block truncate text-[13px] text-muted">${escapeHtml(e.d)}</span>
      </span>
      <span class="cat-text cat-${e.k} shrink-0 text-[12px] font-semibold">${escapeHtml(e.c)}</span>
    </a>
  </li>`;
}
