import { defaultLang, isLang, languages, locales, type Lang } from './config';
import { ui } from './ui';
import type { UIKey } from './ui/en';

export { defaultLang, languages, locales, type Lang };

/** Fills {name} placeholders. */
export function fmt(s: string, vars?: Record<string, string | number>) {
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s;
}

export function getLangFromUrl(url: URL): Lang {
  // With build.format "file", the home page of a language is "/hi.html".
  const [, seg] = url.pathname.replace(/\.html$/, '').split('/');
  return isLang(seg) ? seg : defaultLang;
}

export function useTranslations(lang: Lang) {
  return function t(key: UIKey, vars?: Record<string, string | number>) {
    return fmt(ui[lang][key] ?? ui[defaultLang][key], vars);
  };
}

/** Language-neutral path for the current URL: "/hi/merge-pdf.html" -> "/merge-pdf", "/hi" -> "". */
export function stripLang(pathname: string) {
  const p = pathname.replace(/\.html$/, '').replace(/\/index$/, '').replace(/\/$/, '');
  const [, seg, ...rest] = p.split('/');
  if (isLang(seg)) return rest.length ? `/${rest.join('/')}` : '';
  return p;
}

/**
 * Prefix a site path with the language. "/" and "" mean the home page.
 * Query strings and hashes are kept: ("/tools#favorites", "hi") -> "/hi/tools#favorites".
 */
export function localizePath(path: string, lang: Lang) {
  const m = path.match(/^([^?#]*)(.*)$/)!;
  const bare = m[1] === '/' ? '' : m[1];
  if (lang === defaultLang) return (bare || '/') + m[2];
  return `/${lang}${bare}${m[2]}`;
}

export function useTranslatedPath(lang: Lang) {
  return (path: string) => localizePath(path, lang);
}


/** Browser strings (keys starting with `rt.`) for one language, shipped inline on every page. */
export function runtimeStrings(lang: Lang) {
  const out: Record<string, string> = {};
  for (const k of Object.keys(ui[defaultLang]) as UIKey[]) if (k.startsWith('rt.')) out[k.slice(3)] = ui[lang][k] ?? ui[defaultLang][k];
  return out;
}
