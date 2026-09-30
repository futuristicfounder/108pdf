import { PDFDocument, degrees } from 'pdf-lib';
import { loadPdf, pdfName, savePdf } from '../pdf';
import { icon } from '../icons';
import { str, type Ctx, type Engine } from './types';
import { tr, trn } from '../i18n-client';

interface Item {
  index: number;
  rot: number;
  deleted: boolean;
  thumb: string;
}

const ICONS = {
  get left() { return icon('arrow-left'); },
  get right() { return icon('arrow-right'); },
  get rotate() { return icon('arrow-clockwise'); },
  get trash() { return icon('trash'); },
};

function render(ctx: Ctx) {
  const items: Item[] = ctx.state.items;
  const deleteMode = str(ctx.opts.organizeMode ?? ctx.preset.organizeMode, 'organize') === 'delete';
  const grid = ctx.state.grid as HTMLElement;
  const kept = items.filter((i) => !i.deleted).length;
  ctx.state.summary.textContent = `${tr('pagesKept', { k: kept, n: items.length })} ${tr(deleteMode ? 'tapToRemove' : 'useButtons')}`;
  grid.innerHTML = items
    .map(
      (it, pos) => `
      <li class="flex flex-col items-center gap-2" data-pos="${pos}">
        <button type="button" data-act="${deleteMode ? 'del' : 'noop'}" aria-label="${tr('pageN', { n: it.index + 1 })}${it.deleted ? tr('removedSuffix') : ''}" class="relative grid aspect-[3/4] w-full place-items-center overflow-hidden rounded-lg border ${it.deleted ? 'border-danger' : 'border-hairline'} bg-canvas p-1.5 ${deleteMode ? 'cursor-pointer' : 'cursor-default'}">
          <img src="${it.thumb}" alt="" class="max-h-full max-w-full shadow-sm transition-transform ${it.deleted ? 'opacity-30' : ''}" style="transform: rotate(${it.rot}deg)">
          ${it.deleted ? `<span class="absolute inset-0 grid place-items-center bg-danger-soft text-[13px] font-semibold text-danger">${tr('removed')}</span>` : ''}
        </button>
        <span class="text-[12px] text-muted">${tr('pageN', { n: it.index + 1 })}</span>
        ${
          deleteMode
            ? ''
            : `<div class="flex gap-1">
            <button type="button" data-act="left" class="press grid size-8 place-items-center rounded-full bg-parchment text-ink disabled:opacity-30" aria-label="${tr('moveEarlier', { n: it.index + 1 })}" ${pos === 0 ? 'disabled' : ''}>${ICONS.left}</button>
            <button type="button" data-act="rot" class="press grid size-8 place-items-center rounded-full bg-parchment text-ink" aria-label="${tr('rotatePage', { n: it.index + 1 })}">${ICONS.rotate}</button>
            <button type="button" data-act="del" class="press grid size-8 place-items-center rounded-full ${it.deleted ? 'bg-danger text-white' : 'bg-parchment text-ink'}" aria-label="${tr(it.deleted ? 'restorePage' : 'removePage', { n: it.index + 1 })}">${ICONS.trash}</button>
            <button type="button" data-act="right" class="press grid size-8 place-items-center rounded-full bg-parchment text-ink disabled:opacity-30" aria-label="${tr('moveLater', { n: it.index + 1 })}" ${pos === items.length - 1 ? 'disabled' : ''}>${ICONS.right}</button>
          </div>`
        }
      </li>`,
    )
    .join('');
}

const engine: Engine = {
  async prepare(ctx) {
    const { openPdf, renderPage } = await import('../pdfjs');
    const doc = await openPdf(await ctx.files[0].arrayBuffer());
    const summary = document.createElement('p');
    summary.className = 'mb-4 text-center text-[14px] text-muted';
    summary.textContent = tr('loadingPages');
    const grid = document.createElement('ul');
    grid.className = 'grid grid-cols-2 gap-4 xs:grid-cols-3 sm:grid-cols-4 lg:grid-cols-5';
    ctx.workspace.append(summary, grid);
    ctx.state.summary = summary;
    ctx.state.grid = grid;
    const items: Item[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const c = await renderPage(doc, i, 0.35);
      items.push({ index: i - 1, rot: 0, deleted: false, thumb: c.toDataURL('image/jpeg', 0.7) });
      if (i % 6 === 0 || i === doc.numPages) {
        ctx.state.items = items;
        render(ctx);
      }
    }
    await doc.loadingTask.destroy();
    grid.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-act]');
      const li = btn?.closest<HTMLElement>('[data-pos]');
      if (!btn || !li) return;
      const pos = Number(li.dataset.pos);
      const arr: Item[] = ctx.state.items;
      const act = btn.dataset.act;
      if (act === 'del') arr[pos].deleted = !arr[pos].deleted;
      if (act === 'rot') arr[pos].rot = (arr[pos].rot + 90) % 360;
      if (act === 'left' && pos > 0) [arr[pos - 1], arr[pos]] = [arr[pos], arr[pos - 1]];
      if (act === 'right' && pos < arr.length - 1) [arr[pos + 1], arr[pos]] = [arr[pos], arr[pos + 1]];
      if (act === 'noop') return;
      render(ctx);
      grid.querySelector<HTMLElement>(`[data-pos="${act === 'left' ? pos - 1 : act === 'right' ? pos + 1 : pos}"] [data-act="${act}"]`)?.focus();
    });
  },
  async run({ files, state, opts, preset }) {
    const items: Item[] = state.items ?? [];
    const keep = items.filter((i) => !i.deleted);
    if (!keep.length) throw new Error(tr('errKeepOne'));
    const deleteMode = str(opts.organizeMode ?? preset.organizeMode, 'organize') === 'delete';
    if (deleteMode && keep.length === items.length) throw new Error(tr('errPickDelete'));
    const src = await loadPdf(files[0]);
    const out = await PDFDocument.create();
    const pages = await out.copyPages(src, keep.map((k) => k.index));
    pages.forEach((p, i) => {
      if (keep[i].rot) p.setRotation(degrees((p.getRotation().angle + keep[i].rot) % 360));
      out.addPage(p);
    });
    return [{ name: pdfName(files[0].name, deleteMode ? 'pages-removed' : 'organized'), blob: await savePdf(out), check: { ok: true, label: trn('pages', keep.length) } }];
  },
};
export default engine;
