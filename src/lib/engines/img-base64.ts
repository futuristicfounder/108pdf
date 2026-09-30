import { baseName, formatBytes } from '../image';
import type { Engine } from './types';
import { tr } from '../i18n-client';

/* Image to Base64: data URI plus ready-made HTML and CSS snippets, all copyable. */

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const dataUri = (f: File) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(f);
  });

const engine: Engine = {
  async prepare(ctx) {
    const f = ctx.files[0];
    const uri = await dataUri(f);
    const raw = uri.slice(uri.indexOf(',') + 1);
    const blocks: [string, string][] = [
      [tr('b64DataUri'), uri],
      [tr('b64Raw'), raw],
      ['HTML', `<img src="${uri}" alt="">`],
      ['CSS', `background-image: url("${uri}");`],
    ];
    const big = uri.length > 400_000;
    ctx.workspace.innerHTML = `<div class="grid gap-3">
      <p class="text-[13px] text-muted">${esc(tr('b64Length', { n: uri.length.toLocaleString(), size: formatBytes(uri.length) }))}${big ? ` ${esc(tr('b64Big'))}` : ''}</p>
      ${blocks
        .map(
          ([label, text], i) => `<div class="rounded-xl bg-canvas p-3">
        <div class="mb-2 flex items-center justify-between gap-2"><span class="text-[14px] font-semibold text-ink">${esc(label)}</span>
        <button type="button" class="btn btn-quiet px-3 py-1.5 text-[13px]" data-copy="${i}">${esc(tr('copy'))}</button></div>
        <textarea readonly rows="4" class="field-input font-mono text-[12px] leading-snug" data-block="${i}">${esc(big ? text.slice(0, 2000) + '…' : text)}</textarea>
      </div>`,
        )
        .join('')}
    </div>`;
    ctx.workspace.querySelector('div')!.addEventListener('click', async (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-copy]');
      if (!b) return;
      await navigator.clipboard?.writeText(blocks[Number(b.dataset.copy)][1]).catch(() => {});
      const old = b.textContent;
      b.textContent = tr('copied');
      setTimeout(() => (b.textContent = old), 1200);
    });
  },

  async run({ files }) {
    const out = [];
    for (const f of files) {
      const uri = await dataUri(f);
      out.push({ name: `${baseName(f.name)}-base64.txt`, blob: new Blob([uri], { type: 'text/plain' }), check: { ok: true, label: tr('b64Chars', { n: uri.length.toLocaleString() }) } });
    }
    return out;
  },
};
export default engine;
