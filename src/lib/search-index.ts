import { getCatalog, toolBySlug as enTools } from '../data/tools';
import type { Lang } from '../i18n/config';

/** JSON index for client search. Words include English names and keywords, so English queries work on every language. */
export function searchIndexResponse(lang: Lang) {
  const { tools, categories } = getCatalog(lang);
  const index = tools.map((t) => ({
    s: t.slug,
    n: t.name,
    d: t.short,
    c: categories[t.category].name,
    k: t.category,
    p: t.tier === 'soon' ? 1 : 0,
    w: [...new Set([t.name, enTools.get(t.slug)?.name ?? '', ...t.keywords])].join(' ').toLowerCase(),
  }));
  return new Response(JSON.stringify(index), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
