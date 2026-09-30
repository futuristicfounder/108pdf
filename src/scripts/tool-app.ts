import type { EngineId, Preset } from '../data/types';
import { engines } from '../lib/engines';
import type { Ctx, Engine, Opts, Output } from '../lib/engines/types';
import { formatBytes } from '../lib/image';
import { icon } from '../lib/icons';
import { downloadBlob, zipBlobs } from '../lib/download';
import { takeHandoff } from '../lib/handoff';
import { pushRecent } from './favorites';
import { tr, trn } from '../lib/i18n-client';
import { mountFilePreview, type FilePreview } from '../lib/file-preview';
import { isImageKind, normalizeImage, sniff } from '../lib/decode';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function acceptTest(accept: string) {
  const rules = accept.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!rules.length || rules.includes('*')) return () => true;
  return (f: File) => {
    const name = f.name.toLowerCase();
    const type = (f.type || '').toLowerCase();
    return rules.some((r) => (r.startsWith('.') ? name.endsWith(r) : r.endsWith('/*') ? type.startsWith(r.slice(0, -1)) : type === r));
  };
}

export function mountToolApp(root: HTMLElement) {
  const $ = <T extends Element = HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const engineId = root.dataset.engine as EngineId;
  const slug = root.dataset.slug!;
  const multiple = root.dataset.multiple === 'true';
  const preset: Preset = JSON.parse(root.dataset.preset || '{}');
  const accepts = acceptTest(root.dataset.accept || '');
  const isPdf = (root.dataset.accept || '').includes('pdf');
  const isImg = (root.dataset.accept || '').includes('image/');
  const noInput = root.dataset.input === 'none';
  const minFiles = Number(root.dataset.minFiles || 1);

  const stages = {
    empty: $('[data-stage=empty]'),
    work: $('[data-stage=work]'),
    done: $('[data-stage=done]'),
  };
  const input = $<HTMLInputElement>('[data-input]');
  const drop = $('[data-drop]');
  const fileList = $('[data-files]');
  const workspace = $('[data-workspace]');
  const panel = $('[data-panel]');
  const filesBox = $<HTMLDetailsElement>('[data-files-box]');
  const form = document.getElementById('tool-options') as HTMLFormElement;
  const runBtn = $<HTMLButtonElement>('[data-run]');
  const progressBox = $('[data-progress]');
  const bar = $('[data-bar]');
  const progressLabel = $('[data-progress-label]');
  const results = $('[data-results]');
  const compare = $('[data-compare]');
  const zipBtn = $<HTMLButtonElement>('[data-zip]');
  const errorBox = $('[data-error]');
  const live = $('[data-live]');

  let files: File[] = [];
  let outputs: Output[] = [];
  let engine: Engine | null = null;
  let enginePromise: Promise<Engine> | null = null;
  const thumbs = new Map<File, string>();
  let preview: FilePreview | null = null;
  let prepareSeq = 0;
  const outUrls: string[] = [];
  const ctx: Ctx = {
    addFiles: (fs) => addFiles(fs),
    files,
    opts: {},
    preset,
    workspace,
    panel,
    state: {},
    progress: (f, label) => {
      bar.style.width = `${Math.round(Math.min(1, Math.max(0, f)) * 100)}%`;
      if (label) progressLabel.textContent = label;
    },
  };

  const loadEngine = () => (enginePromise ??= engines[engineId]().then((m) => (engine = m.default)));

  /* ---------- helpers ---------- */
  function show(stage: keyof typeof stages) {
    for (const [k, el] of Object.entries(stages)) el.hidden = k !== stage;
    // The sidebar folds away while a file is open so the dashboard gets the full width.
    document.dispatchEvent(new CustomEvent('tool:stage', { detail: stage }));
  }
  function setError(msg: string | null) {
    errorBox.hidden = !msg;
    $('[data-error-text]').textContent = msg ?? '';
    if (msg) live.textContent = msg;
  }

  function readOpts(): Opts {
    const o: Opts = {};
    for (const el of Array.from(form.elements) as HTMLInputElement[]) {
      if (!el.name) continue;
      if (el.type === 'checkbox') o[el.name] = el.checked;
      else if (el.type === 'radio') {
        if (el.checked) o[el.name] = el.value;
      } else if (el.value === 'true' || el.value === 'false') o[el.name] = el.value === 'true';
      else if (el.value !== '') o[el.name] = el.type === 'number' || el.type === 'range' ? Number(el.value) : el.value;
    }
    return o;
  }

  function applyShowIf() {
    const o = readOpts();
    form.querySelectorAll<HTMLElement>('[data-show]').forEach((el) => {
      const rule = el.dataset.show!;
      const neg = rule.includes('!=');
      const [k, v] = rule.split(neg ? '!=' : '=');
      const val = String(o[k] ?? '');
      const hit = v.split('|').includes(val);
      el.hidden = neg ? hit : !hit;
    });
    form.querySelectorAll<HTMLOutputElement>('[data-out]').forEach((out) => {
      const inp = form.querySelector<HTMLInputElement>(`[name="${out.dataset.out}"]`);
      if (inp) out.textContent = `${inp.value}${inp.dataset.suffix ?? ''}`;
    });
    form.querySelectorAll<HTMLButtonElement>('[data-set]').forEach((b) => {
      b.setAttribute('aria-pressed', String(String(o[b.dataset.set!]) === b.dataset.value));
    });
  }

  function renderFiles() {
    const n = files.length;
    $('[data-count]').textContent = trn('file', n);
    fileList.innerHTML = files
      .map((f, i) => {
        const url = f.type.startsWith('image/') ? thumbs.get(f) : null;
        const fileIcon = /pdf/i.test(f.type) ? 'file-pdf' : isImg ? 'image' : 'file';
        return `<li class="flex items-center gap-3 rounded-xl bg-canvas p-2.5 pr-2">
          <span class="grid size-11 shrink-0 place-items-center overflow-hidden rounded-lg bg-parchment text-muted">
            ${url ? `<img src="${url}" alt="" class="size-full object-cover" loading="lazy">` : icon(fileIcon)}
          </span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-[15px] font-semibold text-ink">${esc(f.name)}</span>
            <span class="block text-[13px] text-muted">${formatBytes(f.size)}</span>
          </span>
          ${
            multiple && n > 1
              ? `<button type="button" data-move="${i}" data-dir="-1" class="press grid size-9 place-items-center rounded-full text-ink hover:bg-parchment disabled:opacity-30" aria-label="${esc(tr('moveUp', { name: f.name }))}" ${i === 0 ? 'disabled' : ''}>${icon('arrow-up')}</button>
                 <button type="button" data-move="${i}" data-dir="1" class="press grid size-9 place-items-center rounded-full text-ink hover:bg-parchment disabled:opacity-30" aria-label="${esc(tr('moveDown', { name: f.name }))}" ${i === n - 1 ? 'disabled' : ''}>${icon('arrow-down')}</button>`
              : ''
          }
          <button type="button" data-remove="${i}" class="press grid size-9 place-items-center rounded-full text-muted hover:bg-parchment hover:text-ink" aria-label="${esc(tr('remove', { name: f.name }))}">${icon('x')}</button>
        </li>`;
      })
      .join('');
  }

  /** The latest prepare call; Run waits for it so engines never see half-built state. */
  let preparing: Promise<void> = Promise.resolve();
  const runPrepare = () => (preparing = prepare());

  async function prepare() {
    ctx.files = files;
    ctx.opts = readOpts();
    const seq = ++prepareSeq;
    preview?.destroy();
    preview = null;
    workspace.innerHTML = '';
    panel.innerHTML = '';
    ctx.state.cropper?.destroy?.();
    ctx.state = {};
    setError(null);
    if (!files.length && !noInput) return;
    try {
      const e = await loadEngine();
      await e.prepare?.(ctx);
      // Dashboard: when the engine has no editor of its own, show the files on the left.
      if (seq === prepareSeq && !noInput && !workspace.childElementCount) {
        preview = await mountFilePreview(workspace, files, thumbs);
        if (e.previewTransform) preview.setTransform(e.previewTransform(ctx.opts));
      }
      // The live preview is the main view; the plain file list folds away for single files.
      filesBox.open = files.length > 1 || !workspace.childElementCount;
    } catch (err: any) {
      setError(err?.message ?? String(err));
    }
  }

  /** Engines that need the untouched original bytes (EXIF viewer, Base64, HEIC and SVG converters). */
  const RAW_ENGINES = new Set(['img-heic', 'img-svg', 'img-base64', 'img-meta']);

  /**
   * Accepts a file by its real content, not only its name: a photo saved without an extension
   * or with the wrong one still works. Image tools get HEIC, TIFF and SVG converted up front
   * so every preview, cropper and engine can draw them.
   */
  async function admit(f: File): Promise<File | null> {
    if (!isImg && !isPdf) return accepts(f) ? f : null;
    const kind = await sniff(f).catch(() => null);
    if (isPdf && kind === 'pdf') return f.type === 'application/pdf' ? f : new File([f], f.name, { type: 'application/pdf', lastModified: f.lastModified });
    if (isImg && isImageKind(kind)) return RAW_ENGINES.has(engineId) ? f : normalizeImage(f);
    return kind === null && accepts(f) ? f : null;
  }

  let adding = Promise.resolve();
  function addFiles(list: FileList | File[]) {
    const incoming = Array.from(list);
    // Queue so two quick drops keep their order.
    adding = adding.then(async () => {
      drop.setAttribute('aria-busy', 'true');
      drop.style.opacity = '0.6';
      const ok: File[] = [];
      let failed: string | null = null;
      for (const f of incoming) {
        try {
          const a = await admit(f);
          if (a) ok.push(a);
        } catch (e: any) {
          failed = e?.message ?? tr('errNotImage');
        }
      }
      drop.removeAttribute('aria-busy');
      drop.style.opacity = '';
      const rejected = incoming.length - ok.length;
      if (!ok.length) {
        setError(failed ?? (rejected ? tr(isPdf && !isImg ? 'badTypePdf' : isImg ? 'badTypeImg' : 'badType') : null));
        return;
      }
      for (const f of ok) if (f.type.startsWith('image/') && !/hei[cf]|tiff/i.test(f.type) && f.size < 40 * 1024 * 1024) thumbs.set(f, URL.createObjectURL(f));
      files = multiple ? [...files, ...ok] : [ok[0]];
      renderFiles();
      show('work');
      void runPrepare().then(() => rejected && setError(failed ?? trn('skipped', rejected)));
      live.textContent = trn('ready', files.length);
    });
  }

  function reset() {
    ctx.state.cropper?.destroy?.();
    thumbs.forEach((u) => URL.revokeObjectURL(u));
    thumbs.clear();
    outUrls.splice(0).forEach((u) => URL.revokeObjectURL(u));
    files = [];
    outputs = [];
    input.value = '';
    preview?.destroy();
    preview = null;
    workspace.innerHTML = '';
    panel.innerHTML = '';
    setError(null);
    if (noInput) {
      show('work');
      void runPrepare();
    } else show('empty');
  }

  async function run() {
    if (!files.length && !noInput) return;
    setError(null);
    if (!noInput && files.length < minFiles) return setError(tr('needFiles', { n: minFiles }));
    runBtn.disabled = true;
    progressBox.hidden = false;
    ctx.progress(0.02, tr('starting'));
    try {
      await preparing;
      const e = await loadEngine();
      ctx.files = files;
      ctx.opts = readOpts();
      const t0 = performance.now();
      outputs = await e.run(ctx);
      // Dev-only hook so browser tests can inspect the real output blobs.
      if (import.meta.env.DEV) (window as any).__outputs = outputs;
      ctx.progress(1, tr('done'));
      renderResults((performance.now() - t0) / 1000);
      show('done');
      showRating();
      pushRecent(slug);
      stages.done.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (err: any) {
      console.error(err);
      setError(err?.message || tr('error'));
    } finally {
      runBtn.disabled = false;
      progressBox.hidden = true;
    }
  }

  /* ---------- rating: one vote per tool per browser ---------- */
  const rateBox = $('[data-rate]');
  const stars = [...rateBox.querySelectorAll<HTMLButtonElement>('[data-star]')];
  const rateKey = `108pdf:rated:${slug}`;
  const paint = (n: number) => stars.forEach((s, i) => (s.style.color = i < n ? '#f5a524' : ''));
  function showRating() {
    let rated = 0;
    try {
      rated = Number(localStorage.getItem(rateKey)) || 0;
    } catch {}
    rateBox.hidden = rated > 0;
  }
  stars.forEach((s, i) => {
    s.addEventListener('mouseenter', () => paint(i + 1));
    s.addEventListener('focus', () => paint(i + 1));
    s.addEventListener('click', () => {
      const n = i + 1;
      paint(n);
      stars.forEach((x) => {
        x.disabled = true;
        x.setAttribute('aria-checked', String(x === s));
      });
      rateBox.onmouseleave = null;
      $('[data-rate-thanks]').hidden = false;
      try {
        localStorage.setItem(rateKey, String(n));
      } catch {}
      void fetch('/api/rate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slug, stars: n }), keepalive: true }).catch(() => {});
    });
  });
  rateBox.onmouseleave = () => paint(0);

  function renderResults(secs: number) {
    outUrls.splice(0).forEach((u) => URL.revokeObjectURL(u));
    const total = outputs.reduce((a, o) => a + o.blob.size, 0);
    $('[data-done-title]').textContent = outputs.length === 1 ? tr('doneOne') : tr('doneMany', { n: outputs.length });
    $('[data-done-sub]').textContent = tr('doneSub', { size: formatBytes(total), time: secs < 1 ? tr('underSecond') : tr('seconds', { n: secs.toFixed(1) }) });
    zipBtn.hidden = outputs.length < 2;
    renderCompare();
    results.innerHTML = outputs
      .map((o, i) => {
        const isImg = o.blob.type.startsWith('image/') && o.blob.type !== 'image/x-icon' && o.blob.type !== 'image/x-eps';
        const t = o.blob.type;
        let preview = icon(t === 'application/pdf' ? 'file-pdf' : t === 'application/zip' ? 'file-zip' : t === 'text/csv' ? 'file-csv' : t.startsWith('text/') || t.includes('json') || t.includes('xml') ? 'file-text' : isImg ? 'image' : 'file');
        if (isImg) {
          const u = URL.createObjectURL(o.blob);
          outUrls.push(u);
          preview = `<img src="${u}" alt="" class="size-full object-contain" loading="lazy">`;
        }
        const check = o.check
          ? `<span class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold ${o.check.ok ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'}">${icon(o.check.ok ? 'check-circle' : 'warning-circle')}${esc(o.check.label)}</span>`
          : '';
        return `<li class="flex flex-wrap items-center gap-3 rounded-xl bg-canvas p-3 sm:flex-nowrap">
          <span class="grid size-16 shrink-0 place-items-center overflow-hidden rounded-lg bg-parchment text-muted [&_svg]:size-6">${preview}</span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-[15px] font-semibold text-ink">${esc(o.name)}</span>
            <span class="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-muted"><strong class="font-semibold text-ink">${formatBytes(o.blob.size)}</strong>${check}</span>
            ${o.note ? `<span class="mt-1 block text-[13px] text-muted">${esc(o.note)}</span>` : ''}
          </span>
          <button type="button" data-dl="${i}" class="btn btn-primary w-full sm:w-auto">${icon('download-simple')} ${esc(tr('download'))}</button>
          ${
            o.text !== undefined
              ? `<div class="grid w-full gap-2">
            <textarea readonly rows="12" class="field-input min-h-40 resize-y text-[14px] leading-relaxed" aria-label="${esc(o.name)}">${esc(o.text)}</textarea>
            <button type="button" data-copy="${i}" class="btn btn-ghost w-fit">${icon('copy')} <span>${esc(tr('copy'))}</span></button>
          </div>`
              : ''
          }
        </li>`;
      })
      .join('');
  }

  /** Before/after slider for a single image result with the same framing as the input. */
  function renderCompare() {
    compare.innerHTML = '';
    compare.hidden = true;
    const o = outputs[0];
    const src = files[0];
    if (outputs.length !== 1 || !o.blob.type.startsWith('image/') || !src?.type.startsWith('image/') || !thumbs.get(src)) return;
    if (!['img-compress', 'img-convert'].includes(engineId)) return;
    const after = URL.createObjectURL(o.blob);
    outUrls.push(after);
    compare.hidden = false;
    compare.innerHTML = `
      <div class="relative mx-auto w-fit max-w-full overflow-hidden rounded-xl bg-canvas select-none" style="--pos:50%">
        <img src="${thumbs.get(src)}" alt="Original" class="block max-h-[52vh] max-w-full">
        <img src="${after}" alt="Result" class="absolute inset-0 size-full object-contain" style="clip-path: inset(0 0 0 var(--pos))">
        <span class="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.15)]" style="left: var(--pos)"></span>
        <span class="pointer-events-none absolute top-3 left-3 rounded-full bg-black/60 px-2.5 py-1 text-[12px] font-semibold text-white">Original ${formatBytes(src.size)}</span>
        <span class="pointer-events-none absolute top-3 right-3 rounded-full bg-primary px-2.5 py-1 text-[12px] font-semibold text-white">Result ${formatBytes(o.blob.size)}</span>
        <input type="range" min="0" max="100" value="50" aria-label="Compare original and result" class="absolute inset-0 size-full cursor-ew-resize opacity-0">
      </div>`;
    const wrap = compare.firstElementChild as HTMLElement;
    compare.querySelector('input')!.addEventListener('input', (e) => wrap.style.setProperty('--pos', `${(e.target as HTMLInputElement).value}%`));
  }

  /* ---------- events ---------- */
  input.addEventListener('change', () => input.files?.length && addFiles(input.files));
  const camera = root.querySelector<HTMLInputElement>('[data-camera]');
  camera?.addEventListener('change', () => {
    if (camera.files?.length) addFiles(camera.files);
    camera.value = '';
  });
  root.querySelector('[data-add]')?.addEventListener('click', () => input.click());
  root.querySelectorAll('[data-reset]').forEach((b) => b.addEventListener('click', reset));
  $('[data-back]').addEventListener('click', () => {
    show('work');
    setError(null);
  });
  runBtn.addEventListener('click', run);

  ['dragenter', 'dragover'].forEach((t) =>
    root.addEventListener(t, (e) => {
      e.preventDefault();
      drop.dataset.over = 'true';
    }),
  );
  ['dragleave', 'drop'].forEach((t) =>
    root.addEventListener(t, (e) => {
      e.preventDefault();
      if (t === 'dragleave' && root.contains((e as DragEvent).relatedTarget as Node)) return;
      drop.dataset.over = 'false';
    }),
  );
  root.addEventListener('drop', (e) => {
    const dt = (e as DragEvent).dataTransfer;
    if (dt?.files?.length) addFiles(dt.files);
  });
  document.addEventListener('paste', (e) => {
    const target = e.target as HTMLElement;
    if (target.closest('input, textarea')) return;
    const list = e.clipboardData?.files;
    if (list?.length) addFiles(list);
  });

  fileList.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const rm = t.closest<HTMLElement>('[data-remove]');
    const mv = t.closest<HTMLElement>('[data-move]');
    if (rm) {
      const f = files[Number(rm.dataset.remove)];
      const u = thumbs.get(f);
      if (u) URL.revokeObjectURL(u);
      thumbs.delete(f);
      files = files.filter((_, i) => i !== Number(rm.dataset.remove));
      if (!files.length) return reset();
      renderFiles();
      void runPrepare();
    } else if (mv) {
      const i = Number(mv.dataset.move);
      const j = i + Number(mv.dataset.dir);
      if (j < 0 || j >= files.length) return;
      [files[i], files[j]] = [files[j], files[i]];
      renderFiles();
      fileList.querySelector<HTMLElement>(`[data-move="${j}"][data-dir="${mv.dataset.dir}"]`)?.focus();
    }
  });

  form.addEventListener('input', () => {
    applyShowIf();
    ctx.opts = readOpts();
    if (engine && (files.length || noInput)) engine.update?.(ctx);
    if (engine?.previewTransform && preview) preview.setTransform(engine.previewTransform(ctx.opts));
  });
  form.addEventListener('change', () => form.dispatchEvent(new Event('input')));
  form.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-set]');
    if (!b) return;
    const inp = form.querySelector<HTMLInputElement>(`[name="${b.dataset.set}"]`);
    if (inp) {
      inp.value = b.dataset.value!;
      form.dispatchEvent(new Event('input'));
    }
  });

  results.addEventListener('click', (e) => {
    const cp = (e.target as HTMLElement).closest<HTMLElement>('[data-copy]');
    if (cp) {
      void navigator.clipboard.writeText(outputs[Number(cp.dataset.copy)].text ?? '').then(() => {
        cp.querySelector('span')!.textContent = tr('copied');
        setTimeout(() => (cp.querySelector('span')!.textContent = tr('copy')), 1500);
      });
      return;
    }
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-dl]');
    if (!b) return;
    const o = outputs[Number(b.dataset.dl)];
    downloadBlob(o.blob, o.name);
  });
  zipBtn.addEventListener('click', async () => {
    zipBtn.disabled = true;
    try {
      downloadBlob(await zipBlobs(outputs), `108pdf-${slug}.zip`);
    } finally {
      zipBtn.disabled = false;
    }
  });

  // Warm up the engine when the user shows intent, so the first run feels instant.
  drop.addEventListener('pointerenter', () => void loadEngine(), { once: true });
  drop.addEventListener('focusin', () => void loadEngine(), { once: true });

  applyShowIf();
  if (noInput) void runPrepare();

  // Files handed over from the home page drop zone.
  if (new URLSearchParams(location.search).has('handoff')) {
    takeHandoff().then((fs) => {
      if (fs.length) addFiles(fs);
      history.replaceState(null, '', location.pathname);
    });
  }
}
