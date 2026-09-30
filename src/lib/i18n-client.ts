/* Translations for browser scripts. The layout inlines the current language's `rt.*` strings as JSON. */

let dict: Record<string, string> | null = null;

function strings() {
  if (!dict) {
    try {
      dict = JSON.parse(document.getElementById('rt-i18n')?.textContent || '{}');
    } catch {
      dict = {};
    }
  }
  return dict!;
}

export function tr(key: string, vars?: Record<string, string | number>) {
  const s = strings()[key] ?? key;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s;
}

/** Picks `<key>.one` or `<key>.other` and fills {n}. */
export function trn(key: string, n: number, vars?: Record<string, string | number>) {
  return tr(`${key}.${n === 1 ? 'one' : 'other'}`, { n, ...vars });
}

/** Current page language code, e.g. "en" or "hi". */
export const pageLang = () => document.documentElement.dataset.lang || 'en';

/** Site path in the current language: "/merge-pdf" -> "/hi/merge-pdf". */
export function localHref(path: string) {
  const l = pageLang();
  return l === 'en' ? path : `/${l}${path === '/' ? '' : path}`;
}
