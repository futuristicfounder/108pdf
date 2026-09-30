import { baseName } from '../image';
import { csvCell } from './data-csv';
import { bool, str, type Engine } from './types';
import { tr } from '../i18n-client';

/*
 * XML to CSV / JSON.
 * csv:  finds the repeating "record" element (or uses the one named), flattens each record to
 *       columns: attributes as @name, child elements as dotted paths.
 * json: the whole document as JSON (attributes as "@name", text as "#text", repeats as arrays),
 *       or just the list of records when a record tag is given.
 */

function parse(text: string) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error(tr('errXml'));
  return doc;
}

const kids = (el: Element) => Array.from(el.children);

/** Element name that repeats most under a single parent. */
function guessRecord(doc: Document): string {
  let best = '';
  let bestN = 1;
  const walk = (el: Element) => {
    const counts = new Map<string, number>();
    for (const k of kids(el)) counts.set(k.tagName, (counts.get(k.tagName) ?? 0) + 1);
    for (const [name, n] of counts) if (n > bestN) [best, bestN] = [name, n];
    kids(el).forEach(walk);
  };
  walk(doc.documentElement);
  return best || doc.documentElement.children[0]?.tagName || doc.documentElement.tagName;
}

function flatten(el: Element, prefix = '', row: Record<string, string> = {}) {
  for (const a of Array.from(el.attributes)) row[`${prefix}@${a.name}`] = a.value;
  const ch = kids(el);
  if (!ch.length) {
    const t = el.textContent?.trim() ?? '';
    if (t || !prefix) row[prefix ? prefix.replace(/\.$/, '') : el.tagName] = t;
    return row;
  }
  for (const k of ch) {
    const key = `${prefix}${k.tagName}`;
    if (!kids(k).length && !k.attributes.length) {
      const t = k.textContent?.trim() ?? '';
      row[key] = key in row ? `${row[key]}; ${t}` : t;
    } else flatten(k, `${key}.`, row);
  }
  return row;
}

function toJson(el: Element): unknown {
  const ch = kids(el);
  const attrs = Array.from(el.attributes);
  const text = ch.length ? '' : el.textContent?.trim() ?? '';
  if (!ch.length && !attrs.length) return text;
  const o: Record<string, unknown> = {};
  for (const a of attrs) o[`@${a.name}`] = a.value;
  for (const k of ch) {
    const v = toJson(k);
    if (k.tagName in o) {
      const cur = o[k.tagName];
      o[k.tagName] = Array.isArray(cur) ? [...cur, v] : [cur, v];
    } else o[k.tagName] = v;
  }
  if (text) o['#text'] = text;
  return o;
}

function records(doc: Document, tag: string) {
  const list = Array.from(doc.getElementsByTagName(tag));
  if (!list.length) throw new Error(tr('errXmlTag', { tag }));
  return list;
}

const engine: Engine = {
  async prepare(ctx) {
    const doc = parse(await ctx.files[0].text());
    const tag = guessRecord(doc);
    ctx.state.guess = tag;
    const n = doc.getElementsByTagName(tag).length;
    ctx.workspace.innerHTML = `<p class="rounded-xl bg-canvas p-3 text-[14px] text-ink-2">${tr('xmlInfo', { root: doc.documentElement.tagName, tag, n })}</p>`;
  },
  async run({ files, opts, state }) {
    const f = files[0];
    const doc = parse(await f.text());
    const op = str(opts.op, 'csv');
    const named = str(opts.record).trim();
    if (op === 'json') {
      const data = named ? records(doc, named).map(toJson) : { [doc.documentElement.tagName]: toJson(doc.documentElement) };
      const json = JSON.stringify(data, null, bool(opts.pretty) ? 2 : 0);
      return [{ name: `${baseName(f.name)}.json`, blob: new Blob([json + '\n'], { type: 'application/json' }), check: { ok: true, label: named ? tr('rowsN', { n: (data as unknown[]).length }) : 'JSON' } }];
    }
    const tag = named || state.guess || guessRecord(doc);
    const rows = records(doc, tag).map((r) => flatten(r));
    const cols: string[] = [];
    for (const r of rows) for (const k of Object.keys(r)) if (!cols.includes(k)) cols.push(k);
    const lines = [cols.map((c) => csvCell(c)).join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c] ?? '')).join(','))];
    return [{ name: `${baseName(f.name)}.csv`, blob: new Blob(['\uFEFF' + lines.join('\r\n') + '\r\n'], { type: 'text/csv' }), check: { ok: true, label: tr('rowsCols', { r: rows.length, c: cols.length }) } }];
  },
};
export default engine;
