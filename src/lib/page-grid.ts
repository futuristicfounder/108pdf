import { tr } from './i18n-client';

/*
 * Selectable page thumbnails for the PDF dashboard. Tick pages on the left, act on them with
 * the options on the right. Selection is a Set of 0-based page indexes.
 */

export interface PageGrid {
  selected: Set<number>;
  count: number;
  /** Replaces the selection and repaints. */
  select(pages: Iterable<number>): void;
  /** Optional per-page badge, e.g. "Part 2" for split ranges. */
  setBadges(badge: (i: number) => string): void;
  destroy(): void;
}

/** "1-3, 5, 8-9" from 0-based indexes. */
export function toRanges(pages: Iterable<number>): string {
  const s = [...new Set(pages)].sort((a, b) => a - b);
  const out: string[] = [];
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    out.push(j > i ? `${s[i] + 1}-${s[j] + 1}` : `${s[i] + 1}`);
    i = j;
  }
  return out.join(', ');
}

export async function mountPageGrid(workspace: HTMLElement, file: File, initial: Iterable<number>, onChange: (sel: Set<number>) => void): Promise<PageGrid> {
  const { openPdf, renderPage, closePdf } = await import('./pdfjs');
  const doc = await openPdf(await file.arrayBuffer());
  const count = doc.numPages;
  const selected = new Set([...initial].filter((i) => i >= 0 && i < count));
  let badge: (i: number) => string = () => '';
  let alive = true;

  const root = document.createElement('div');
  root.className = 'grid gap-3';
  root.innerHTML = `<div class="sticky top-16 z-10 flex flex-wrap items-center gap-1.5 rounded-xl bg-canvas/95 p-1.5 shadow-sm backdrop-blur">
      <span data-sum class="mr-auto px-2 text-[13px] text-muted"></span>
      ${(['All', 'None', 'Odd', 'Even'] as const).map((k) => `<button type="button" data-pick="${k.toLowerCase()}" class="chip px-3 py-1.5 text-[13px]">${tr(`select${k}`)}</button>`).join('')}
    </div>
    <ul data-grid class="grid grid-cols-2 gap-3 xs:grid-cols-3 sm:grid-cols-4 xl:grid-cols-5"></ul>`;
  workspace.append(root);
  const grid = root.querySelector<HTMLElement>('[data-grid]')!;
  const sum = root.querySelector<HTMLElement>('[data-sum]')!;

  grid.innerHTML = Array.from(
    { length: count },
    (_, i) => `<li data-i="${i}">
      <button type="button" aria-pressed="false" class="group relative grid aspect-[3/4] w-full place-items-center overflow-hidden rounded-lg border-2 border-transparent bg-canvas p-1.5 ring-1 ring-hairline transition aria-pressed:border-primary aria-pressed:ring-primary" aria-label="${tr('pageN', { n: i + 1 })}">
        <span data-ph class="size-full animate-pulse rounded bg-parchment"></span>
        <span class="absolute top-1.5 left-1.5 grid size-6 place-items-center rounded-md border-2 border-hairline-strong bg-canvas text-white group-aria-pressed:border-primary group-aria-pressed:bg-primary"><svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg></span>
        <span data-badge class="absolute right-1.5 bottom-1.5 rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-white empty:hidden"></span>
      </button>
      <span class="mt-1 block text-center text-[12px] text-muted">${i + 1}</span>
    </li>`,
  ).join('');

  const paint = () => {
    sum.textContent = tr('pagesSelected', { k: selected.size, n: count });
    grid.querySelectorAll<HTMLElement>('[data-i]').forEach((li) => {
      const i = Number(li.dataset.i);
      li.firstElementChild!.setAttribute('aria-pressed', String(selected.has(i)));
      li.querySelector('[data-badge]')!.textContent = selected.has(i) ? badge(i) : '';
    });
  };

  let anchor = -1;
  grid.addEventListener('click', (e) => {
    const li = (e.target as HTMLElement).closest<HTMLElement>('[data-i]');
    if (!li) return;
    const i = Number(li.dataset.i);
    const on = !selected.has(i);
    // Shift-click ticks or unticks everything since the last click.
    const [a, b] = e.shiftKey && anchor >= 0 ? [Math.min(anchor, i), Math.max(anchor, i)] : [i, i];
    for (let k = a; k <= b; k++) on ? selected.add(k) : selected.delete(k);
    anchor = i;
    paint();
    onChange(selected);
  });
  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-pick]');
    if (!b) return;
    selected.clear();
    const k = b.dataset.pick;
    for (let i = 0; i < count; i++) if (k === 'all' || (k === 'odd' && i % 2 === 0) || (k === 'even' && i % 2 === 1)) selected.add(i);
    paint();
    onChange(selected);
  });
  paint();

  // Thumbnails load lazily as they scroll into view.
  const io = new IntersectionObserver(
    (entries) =>
      entries.forEach(async (en) => {
        if (!en.isIntersecting || !alive) return;
        io.unobserve(en.target);
        const i = Number((en.target as HTMLElement).dataset.i);
        const c = await renderPage(doc, i + 1, 0.35);
        if (!alive) return;
        const ph = en.target.querySelector('[data-ph]');
        ph?.insertAdjacentHTML('afterend', `<img src="${c.toDataURL('image/jpeg', 0.72)}" alt="" class="max-h-full max-w-full shadow-sm">`);
        ph?.remove();
      }),
    { rootMargin: '400px' },
  );
  grid.querySelectorAll('[data-i]').forEach((li) => io.observe(li));

  return {
    selected,
    count,
    select(pages) {
      selected.clear();
      for (const i of pages) if (i >= 0 && i < count) selected.add(i);
      paint();
    },
    setBadges(fn) {
      badge = fn;
      paint();
    },
    destroy() {
      alive = false;
      io.disconnect();
      root.remove();
      void closePdf(doc);
    },
  };
}
