import { formatBytes } from './image';
import { tr, trn } from './i18n-client';

/*
 * Default left-hand preview of the editing dashboard. Engines that mount their own
 * workspace (cropper, page grid, editor) skip this; everything else shows the files here:
 * PDFs as page thumbnails, images as a large preview (or a grid for batches).
 */

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Pages rendered per PDF before a "+N more" note, to keep big files responsive. */
const MAX_PAGES = 48;

export interface FilePreview {
  /** Rotates every thumbnail by CSS, for live previews like Rotate PDF / Rotate image. */
  setTransform(css: string): void;
  destroy(): void;
}

export async function mountFilePreview(workspace: HTMLElement, files: File[], thumbs: Map<File, string>): Promise<FilePreview> {
  const root = document.createElement('div');
  root.className = 'grid gap-5';
  root.dataset.filePreview = '';
  workspace.append(root);
  let alive = true;
  let transform = '';
  const apply = () => root.querySelectorAll<HTMLElement>('[data-thumb]').forEach((t) => (t.style.transform = transform));

  const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
  const pdfs = files.filter(isPdf);
  const images = files.filter((f) => !isPdf(f) && thumbs.has(f));

  if (images.length === 1 && pdfs.length === 0) {
    const f = images[0];
    root.innerHTML = `<figure class="preview-box grid place-items-center overflow-hidden rounded-xl p-3">
        <img data-thumb src="${thumbs.get(f)}" alt="${esc(f.name)}" class="block h-auto max-h-[62vh] max-w-full rounded-md shadow-sm transition-transform duration-300">
      </figure>
      <figcaption class="-mt-2 text-center text-[13px] text-muted" data-dims>${esc(f.name)} · ${formatBytes(f.size)}</figcaption>`;
    const img = root.querySelector('img')!;
    img.addEventListener('load', () => {
      const cap = root.querySelector('[data-dims]');
      if (cap) cap.textContent = `${f.name} · ${img.naturalWidth} x ${img.naturalHeight} px · ${formatBytes(f.size)}`;
    });
  } else if (images.length) {
    root.innerHTML = `<ul class="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">${images
      .map(
        (f) => `<li class="grid gap-1.5">
          <span class="preview-box grid aspect-square place-items-center overflow-hidden rounded-xl p-1.5"><img data-thumb src="${thumbs.get(f)}" alt="" class="max-h-full max-w-full rounded shadow-sm transition-transform duration-300" loading="lazy"></span>
          <span class="truncate text-center text-[12px] text-muted">${esc(f.name)}</span>
        </li>`,
      )
      .join('')}</ul>`;
  }

  // Anything else (Word, Excel, PowerPoint, CSV...): a document tile with its type and size.
  const others = files.filter((f) => !isPdf(f) && !thumbs.has(f));
  if (others.length) {
    const tint = (ext: string) =>
      /^(docx?|odt|rtf|txt)$/.test(ext) ? '#2b579a' : /^(xlsx?|ods|csv)$/.test(ext) ? '#217346' : /^(pptx?|odp)$/.test(ext) ? '#c43e1c' : '#6e6e73';
    root.insertAdjacentHTML(
      'beforeend',
      `<ul class="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">${others
        .map((f) => {
          const ext = (f.name.split('.').pop() ?? '').toLowerCase();
          return `<li class="grid gap-1.5">
          <span class="preview-box grid aspect-[3/4] place-items-center rounded-xl p-3"><span class="grid aspect-[3/4] w-3/5 place-items-center rounded-lg text-[15px] font-bold uppercase tracking-wide text-white shadow-sm" style="background:${tint(ext)}">${esc(ext.slice(0, 4) || '?')}</span></span>
          <span class="truncate text-center text-[12px] text-muted">${esc(f.name)} · ${formatBytes(f.size)}</span>
        </li>`;
        })
        .join('')}</ul>`,
    );
  }

  if (pdfs.length) {
    const { openPdf, renderPage, closePdf } = await import('./pdfjs');
    for (const f of pdfs) {
      if (!alive) break;
      const sec = document.createElement('section');
      sec.className = 'grid gap-3';
      sec.innerHTML = `<h3 class="flex items-baseline justify-between gap-3 text-[14px]"><span class="truncate font-semibold text-ink">${esc(f.name)}</span><span class="shrink-0 text-muted" data-meta>${tr('loadingPages')}</span></h3>
        <ul class="grid grid-cols-3 gap-3 sm:grid-cols-4 xl:grid-cols-5"></ul>`;
      root.append(sec);
      const ul = sec.querySelector('ul')!;
      let doc;
      try {
        doc = await openPdf(await f.arrayBuffer());
      } catch (e: any) {
        sec.querySelector('[data-meta]')!.textContent = e?.message ?? tr('errPdfRead');
        continue;
      }
      const n = doc.numPages;
      sec.querySelector('[data-meta]')!.textContent = `${trn('pages', n)} · ${formatBytes(f.size)}`;
      for (let i = 1; i <= Math.min(n, MAX_PAGES) && alive; i++) {
        const c = await renderPage(doc, i, 0.3);
        const li = document.createElement('li');
        li.className = 'grid gap-1';
        li.innerHTML = `<span class="grid aspect-[3/4] place-items-center overflow-hidden rounded-lg border border-hairline bg-canvas p-1.5"><img data-thumb src="${c.toDataURL('image/jpeg', 0.7)}" alt="${esc(tr('pageN', { n: i }))}" class="max-h-full max-w-full shadow-sm transition-transform duration-300" style="transform:${transform}"></span><span class="text-center text-[12px] text-muted">${i}</span>`;
        ul.append(li);
      }
      if (n > MAX_PAGES) ul.insertAdjacentHTML('beforeend', `<li class="grid aspect-[3/4] place-items-center rounded-lg bg-canvas text-[13px] text-muted">+${n - MAX_PAGES}</li>`);
      await closePdf(doc);
    }
  }
  apply();

  return {
    setTransform(css) {
      transform = css;
      apply();
    },
    destroy() {
      alive = false;
      root.remove();
    },
  };
}
