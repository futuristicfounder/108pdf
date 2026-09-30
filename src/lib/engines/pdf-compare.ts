import { closePdf, openPdf } from '../pdfjs';
import { diff, type Op } from '../diff';
import { lineText, pageLines } from './pdf-text';
import { bool, type Ctx, type Engine } from './types';
import { tr } from '../i18n-client';

/*
 * Compare PDF: text of two PDFs diffed line by line, with word-level highlights inside changed
 * lines. Shows the result in place; Run saves a self-contained HTML report.
 */

type L = { t: string; p: number };

async function linesOf(f: File, progress?: (s: string) => void): Promise<L[]> {
  const doc = await openPdf(await f.arrayBuffer());
  const out: L[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    progress?.(tr('readingPage', { i: p, n: doc.numPages }));
    for (const l of (await pageLines(doc, p)).lines) {
      const t = lineText(l).trim();
      if (t) out.push({ t, p });
    }
  }
  await closePdf(doc);
  return out;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function wordDiff(a: string, b: string) {
  const ops = diff(a.split(/(\s+)/), b.split(/(\s+)/));
  const left = ops.filter((o) => o.t !== '+').map((o) => (o.t === '-' ? `<del>${esc(o.v)}</del>` : esc(o.v))).join('');
  const right = ops.filter((o) => o.t !== '-').map((o) => (o.t === '+' ? `<ins>${esc(o.v)}</ins>` : esc(o.v))).join('');
  return [left, right];
}

interface Result {
  rows: string;
  added: number;
  removed: number;
  changed: number;
  same: number;
}

function compare(A: L[], B: L[], o: Record<string, unknown>): Result {
  const norm = (s: string) => {
    let t = bool(o.ignoreSpace) ? s.replace(/\s+/g, ' ').trim() : s;
    if (bool(o.ignoreCase)) t = t.toLowerCase();
    return t;
  };
  const ops = diff(A, B, (x, y) => norm(x.t) === norm(y.t));
  const rows: string[] = [];
  let added = 0;
  let removed = 0;
  let changed = 0;
  let same = 0;
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    if (op.t === '=') {
      same++;
      rows.push(`<tr class="s"><td>${op.v.p}</td><td>${esc(op.v.t)}</td><td>${esc(op.v.t)}</td></tr>`);
      continue;
    }
    // Pair a run of deletions with the following run of insertions as "changed" lines.
    const dels: Op<L>[] = [];
    const ins: Op<L>[] = [];
    while (i < ops.length && ops[i].t === '-') dels.push(ops[i++]);
    while (i < ops.length && ops[i].t === '+') ins.push(ops[i++]);
    i--;
    const n = Math.max(dels.length, ins.length);
    for (let k = 0; k < n; k++) {
      const d = dels[k]?.v;
      const a = ins[k]?.v;
      if (d && a) {
        changed++;
        const [l, r] = wordDiff(d.t, a.t);
        rows.push(`<tr class="c"><td>${d.p}</td><td>${l}</td><td>${r}</td></tr>`);
      } else if (d) {
        removed++;
        rows.push(`<tr class="d"><td>${d.p}</td><td><del>${esc(d.t)}</del></td><td></td></tr>`);
      } else if (a) {
        added++;
        rows.push(`<tr class="a"><td>${a.p}</td><td></td><td><ins>${esc(a.t)}</ins></td></tr>`);
      }
    }
  }
  return { rows: rows.join(''), added, removed, changed, same };
}

const RULES: [string, string][] = [
  ['table', 'width:100%;border-collapse:collapse;font:13px/1.5 system-ui,sans-serif;table-layout:fixed'],
  ['th', 'text-align:left;padding:6px 8px;border-bottom:2px solid #0002;position:sticky;top:0;background:#fff'],
  ['td', 'padding:4px 8px;vertical-align:top;border-bottom:1px solid #0001;overflow-wrap:anywhere'],
  ['th:first-child,td:first-child', 'width:44px;color:#888;text-align:right'],
  ['tr.d td:nth-child(2)', 'background:#ffebe9'],
  ['tr.a td:nth-child(3)', 'background:#e6ffec'],
  ['tr.c td', 'background:#fff8c5'],
  ['del', 'background:#ffc1bd;text-decoration:line-through'],
  ['ins', 'background:#abf2bc;text-decoration:none'],
  ['tr.s', 'color:#666'],
  ['.only tr.s', 'display:none'],
];
/** Rules scoped under `pre` (".only" attaches to the scope element itself). */
const css = (pre: string) => RULES.map(([sel, body]) => sel.split(',').map((x) => (x.startsWith('.only') ? `${pre}${x}` : `${pre} ${x}`)).join(',') + `{${body}}`).join('');

function summary(r: Result) {
  return tr('cmpSummary', { c: r.changed, a: r.added, d: r.removed, s: r.same });
}

async function show(ctx: Ctx) {
  if (ctx.files.length < 2) {
    ctx.workspace.innerHTML = `<p class="rounded-xl bg-canvas p-3 text-[14px] text-ink-2">${tr('cmpNeedTwo')}</p>`;
    return;
  }
  ctx.workspace.innerHTML = `<p class="text-[14px] text-muted">${tr('working')}</p>`;
  ctx.state.A ??= await linesOf(ctx.files[0]);
  ctx.state.B ??= await linesOf(ctx.files[1]);
  const r = compare(ctx.state.A, ctx.state.B, ctx.opts);
  ctx.state.result = r;
  ctx.workspace.innerHTML = `<style>#cmp{max-height:62vh;overflow:auto;border-radius:12px;background:#fff;color:#1d1d1f}${css('#cmp')}</style>
    <div class="mb-2 flex flex-wrap items-center gap-3 text-[13px]"><span class="font-semibold text-ink">${esc(summary(r))}</span>
    <label class="ml-auto flex items-center gap-2 text-muted"><input type="checkbox" data-only> ${tr('cmpOnlyChanges')}</label></div>
    <div id="cmp"><table><thead><tr><th>${tr('pageShort')}</th><th>${esc(ctx.files[0].name)}</th><th>${esc(ctx.files[1].name)}</th></tr></thead><tbody>${r.rows}</tbody></table></div>`;
  ctx.workspace.querySelector<HTMLInputElement>('[data-only]')!.onchange = (e) => ctx.workspace.querySelector('#cmp')!.classList.toggle('only', (e.target as HTMLInputElement).checked);
}

const engine: Engine = {
  prepare: show,
  update: (ctx) => void show(ctx),
  async run({ files, opts, state }) {
    const A = state.A ?? (await linesOf(files[0]));
    const B = state.B ?? (await linesOf(files[1]));
    const r = compare(A, B, opts);
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(files[0].name)} vs ${esc(files[1].name)}</title><style>body{margin:24px;font-family:system-ui,sans-serif}${css('body')}</style></head>
<body><h1 style="font-size:20px">${esc(files[0].name)} vs ${esc(files[1].name)}</h1><p>${esc(summary(r))}</p>
<table><thead><tr><th></th><th>${esc(files[0].name)}</th><th>${esc(files[1].name)}</th></tr></thead><tbody>${r.rows}</tbody></table>
<p style="color:#888;font-size:12px">108pdf.com</p></body></html>`;
    const total = r.added + r.removed + r.changed;
    return [{ name: 'pdf-comparison.html', blob: new Blob([html], { type: 'text/html' }), check: { ok: true, label: total ? summary(r) : tr('cmpIdentical') } }];
  },
};
export default engine;
