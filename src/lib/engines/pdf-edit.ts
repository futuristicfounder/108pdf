import { PDFDocument, PDFPage, rgb, StandardFonts, BlendMode, LineCapStyle, type PDFFont } from 'pdf-lib';
import { openPdf, renderPage, type PDFDocumentProxy } from '../pdfjs';
import { loadPdf, pdfName, savePdf } from '../pdf';
import { canvas, ctx2d, dims, loadImage, toBlob } from '../image';
import { num, str, type Ctx, type Engine } from './types';
import { tr, trn } from '../i18n-client';

/*
 * Edit PDF / Annotate PDF / Add text to PDF.
 * Pages are shown as images with an overlay; items live in page fractions (0..1) so they
 * survive zoom and resize. Saving draws them into the original PDF with pdf-lib, so the
 * existing text and vectors are untouched.
 */

export type Tool = 'select' | 'text' | 'draw' | 'highlight' | 'rect' | 'whiteout' | 'image';
export interface Item {
  id: number;
  page: number;
  type: Exclude<Tool, 'select'>;
  x: number;
  y: number;
  w: number;
  h: number;
  text?: string;
  size?: number;
  color?: string;
  font?: string;
  pts?: [number, number][];
  src?: string;
  bytes?: ArrayBuffer;
  mime?: string;
}

const TOOLS: Record<string, Tool[]> = {
  text: ['select', 'text'],
  annotate: ['select', 'text', 'draw', 'highlight', 'rect'],
  edit: ['select', 'text', 'draw', 'highlight', 'rect', 'whiteout', 'image'],
};
const ICON: Record<Tool, string> = {
  select: '<path d="M4 3l14 7-6 2-2 6z"/>',
  text: '<path d="M5 5h14M12 5v14"/>',
  draw: '<path d="M4 17c3-6 5-8 7-6s1 5 3 5 3-3 6-7"/>',
  highlight: '<rect x="3" y="9" width="18" height="7" rx="1.5"/>',
  rect: '<rect x="4" y="6" width="16" height="12" rx="1"/>',
  whiteout: '<path d="M5 19h14M7 15l8-8 3 3-8 8H7z"/>',
  image: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 16l5-5 4 4 3-3 6 6"/>',
};

const hex2rgb = (h: string) => {
  const n = parseInt(h.replace('#', ''), 16) || 0;
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};
const WINANSI = /^[\x20-\x7e\xa0-\xff\n\r\t€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]*$/;
const CSS_FONT: Record<string, string> = { Helvetica: 'Helvetica, Arial, sans-serif', TimesRoman: '"Times New Roman", Times, serif', Courier: '"Courier New", Courier, monospace' };

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, html = '') {
  const e = document.createElement(tag);
  e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

export class Editor {
  items: Item[] = [];
  tool: Tool = 'select';
  sel: Item | null = null;
  private seq = 1;
  private layers: HTMLDivElement[] = [];
  private sizes: { w: number; h: number }[] = [];
  root: HTMLDivElement;
  private buttons = new Map<Tool, HTMLButtonElement>();
  private io: IntersectionObserver;

  constructor(
    private ctx: Ctx,
    private doc: PDFDocumentProxy,
    tools: Tool[],
  ) {
    this.root = el('div', 'grid gap-3');
    const bar = el('div', 'sticky top-16 z-10 flex flex-wrap items-center gap-1 rounded-xl bg-canvas/95 p-1.5 shadow-sm backdrop-blur');
    for (const t of tools) {
      const b = el('button', 'press grid size-10 place-items-center rounded-lg text-ink hover:bg-parchment aria-pressed:bg-primary aria-pressed:text-white', `<svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON[t]}</svg>`) as HTMLButtonElement;
      b.type = 'button';
      b.title = tr(`tool.${t}`);
      b.setAttribute('aria-label', tr(`tool.${t}`));
      b.onclick = () => (t === 'image' ? this.pickImage() : this.setTool(t));
      this.buttons.set(t, b);
      bar.append(b);
    }
    const del = el('button', 'btn btn-quiet ml-auto px-3 py-1.5 text-[13px]', tr('deleteSel')) as HTMLButtonElement;
    del.type = 'button';
    del.onclick = () => this.remove();
    bar.append(del);
    this.root.append(bar);
    this.io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && this.paint(Number((e.target as HTMLElement).dataset.page))), { rootMargin: '600px' });
    this.setTool(tools.includes('text') && tools.length === 2 ? 'text' : 'select');
    document.addEventListener('keydown', this.onKey);
  }

  async mount() {
    const pages = el('div', 'grid gap-4');
    for (let p = 1; p <= this.doc.numPages; p++) {
      const page = await this.doc.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      this.sizes[p] = { w: vp.width, h: vp.height };
      const wrap = el('div', 'relative mx-auto w-full max-w-[880px] overflow-hidden rounded-md bg-white shadow-md') as HTMLDivElement;
      wrap.style.aspectRatio = `${vp.width} / ${vp.height}`;
      wrap.dataset.page = String(p);
      const layer = el('div', 'absolute inset-0') as HTMLDivElement;
      layer.dataset.layer = String(p);
      layer.innerHTML = `<svg class="pointer-events-none absolute inset-0 size-full" viewBox="0 0 1000 ${Math.round((1000 * vp.height) / vp.width)}" preserveAspectRatio="none"></svg>`;
      this.layers[p] = layer;
      wrap.append(layer);
      pages.append(wrap);
      this.io.observe(wrap);
      this.bindLayer(layer, p);
    }
    this.setTool(this.tool);
    this.root.append(pages);
    this.ctx.workspace.append(this.root);
  }

  private async paint(p: number) {
    const wrap = this.layers[p].parentElement!;
    if (wrap.dataset.painted) return;
    wrap.dataset.painted = '1';
    const c = await renderPage(this.doc, p, Math.min(2, (880 * (window.devicePixelRatio || 1)) / this.sizes[p].w));
    c.className = 'block size-full';
    wrap.prepend(c);
  }

  setTool(t: Tool) {
    this.tool = t;
    for (const [k, b] of this.buttons) b.setAttribute('aria-pressed', String(k === t));
    this.layers.forEach((l) => {
      if (!l) return;
      l.style.cursor = t === 'select' ? 'default' : t === 'text' ? 'text' : 'crosshair';
      // Let the page scroll on touch screens unless the user is drawing.
      l.style.touchAction = t === 'select' || t === 'text' ? 'auto' : 'none';
    });
  }

  /** Current option values for new items. */
  private style() {
    const o = this.ctx.opts;
    return { size: num(o.fontSize, 16), color: str(o.color, '#1d1d1f'), font: str(o.font, 'Helvetica') };
  }

  applyStyle() {
    const s = this.sel;
    if (!s || s.type !== 'text') return;
    Object.assign(s, this.style());
    this.draw(s.page);
  }

  private frac(e: PointerEvent, layer: HTMLElement): [number, number] {
    const r = layer.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
  }

  private bindLayer(layer: HTMLDivElement, p: number) {
    let start: [number, number] | null = null;
    let live: Item | null = null;
    let moving: { it: Item; dx: number; dy: number; resize: boolean } | null = null;
    layer.addEventListener('pointerdown', (e) => {
      const t = e.target as HTMLElement;
      if (t.isContentEditable) return;
      const hit = t.closest<HTMLElement>('[data-id]');
      const [x, y] = this.frac(e, layer);
      if (hit && (this.tool === 'select' || t.dataset.handle)) {
        const it = this.items.find((i) => i.id === Number(hit.dataset.id))!;
        this.select(it);
        moving = { it, dx: x - it.x, dy: y - it.y, resize: !!t.dataset.handle };
        layer.setPointerCapture(e.pointerId);
        e.preventDefault();
        return;
      }
      if (this.tool === 'select') return this.select(null);
      if (this.tool === 'text') {
        const it = this.add({ page: p, type: 'text', x, y: y - 0.008, w: 0, h: 0, text: '', ...this.style() });
        requestAnimationFrame(() => (layer.querySelector(`[data-id="${it.id}"] [contenteditable]`) as HTMLElement)?.focus());
        e.preventDefault();
        return;
      }
      if (this.tool === 'image') return;
      layer.setPointerCapture(e.pointerId);
      start = [x, y];
      const s = this.style();
      live = this.add({ page: p, type: this.tool as Item['type'], x, y, w: 0, h: 0, color: s.color, size: s.size, pts: this.tool === 'draw' ? [[x, y]] : undefined });
      e.preventDefault();
    });
    layer.addEventListener('pointermove', (e) => {
      const [x, y] = this.frac(e, layer);
      if (moving) {
        const it = moving.it;
        if (moving.resize) {
          // Images (signatures, logos) keep their proportions while resizing.
          const ratio = it.type === 'image' ? it.h / it.w : 0;
          it.w = Math.max(0.01, x - it.x);
          it.h = ratio ? it.w * ratio : Math.max(0.01, y - it.y);
        } else {
          const nx = x - moving.dx;
          const ny = y - moving.dy;
          if (it.pts) it.pts = it.pts.map(([px, py]) => [px + nx - it.x, py + ny - it.y]);
          it.x = nx;
          it.y = ny;
        }
        this.draw(p);
        return;
      }
      if (!live || !start) return;
      if (live.type === 'draw') {
        live.pts!.push([x, y]);
        const xs = live.pts!.map((q) => q[0]);
        const ys = live.pts!.map((q) => q[1]);
        live.x = Math.min(...xs);
        live.y = Math.min(...ys);
        live.w = Math.max(...xs) - live.x;
        live.h = Math.max(...ys) - live.y;
      } else {
        live.x = Math.min(start[0], x);
        live.y = Math.min(start[1], y);
        live.w = Math.abs(x - start[0]);
        live.h = Math.abs(y - start[1]);
      }
      this.draw(p);
    });
    const end = () => {
      if (live && live.type !== 'draw' && (live.w < 0.004 || live.h < 0.004)) this.items = this.items.filter((i) => i !== live);
      else if (live && live.type === 'draw' && live.pts!.length < 2) live.pts!.push([live.pts![0][0] + 0.001, live.pts![0][1]]);
      live = null;
      start = null;
      moving = null;
      this.draw(p);
    };
    layer.addEventListener('pointerup', end);
    layer.addEventListener('pointercancel', end);
  }

  private add(it: Omit<Item, 'id'>) {
    const item = { ...it, id: this.seq++ } as Item;
    this.items.push(item);
    this.sel = item;
    this.draw(it.page);
    return item;
  }

  select(it: Item | null) {
    const prev = this.sel;
    this.sel = it;
    if (prev) this.draw(prev.page);
    if (it && it !== prev) this.draw(it.page);
  }

  remove() {
    if (!this.sel) return;
    const p = this.sel.page;
    this.items = this.items.filter((i) => i !== this.sel);
    this.sel = null;
    this.draw(p);
  }

  private onKey = (e: KeyboardEvent) => {
    if ((e.key === 'Delete' || e.key === 'Backspace') && this.sel && !(e.target as HTMLElement).isContentEditable && !(e.target as HTMLElement).closest('input,textarea,select')) {
      e.preventDefault();
      this.remove();
    }
  };

  /** Adds a PNG on page `p`, `w` wide as a fraction of the page width, centred unless placed. */
  async addImage(p: number, png: Blob, w: number, at?: { x: number; y: number }) {
    const bmp = await createImageBitmap(png);
    const s = this.sizes[p];
    const h = (w * s.w * bmp.height) / bmp.width / s.h;
    bmp.close();
    this.add({ page: p, type: 'image', x: at?.x ?? 0.5 - w / 2, y: at?.y ?? 0.5 - h / 2, w, h, src: URL.createObjectURL(png), bytes: await png.arrayBuffer(), mime: 'image/png' });
    this.setTool('select');
    this.layers[p]?.parentElement?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  get pageCount() {
    return this.doc.numPages;
  }

  private async pickImage() {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*,.heic,.heif,.tif,.tiff,.svg';
    inp.onchange = async () => {
      const f = inp.files?.[0];
      if (!f) return;
      // Normalise to PNG so any image (HEIC, TIFF, SVG, WebP...) can be embedded.
      const bmp = await loadImage(f);
      const { w: bw, h: bh } = dims(bmp);
      const c = canvas(bw, bh);
      ctx2d(c).drawImage(bmp, 0, 0);
      const blob = await toBlob(c, 'image/png');
      const p = this.visiblePage();
      const s = this.sizes[p];
      const w = 0.3;
      const h = (w * s.w * bh) / bw / s.h;
      this.add({ page: p, type: 'image', x: 0.35, y: 0.35, w, h, src: URL.createObjectURL(blob), bytes: await blob.arrayBuffer(), mime: 'image/png' });
      this.setTool('select');
    };
    inp.click();
  }

  visiblePage() {
    let best = 1;
    let bestD = Infinity;
    this.layers.forEach((l, p) => {
      if (!l) return;
      const d = Math.abs(l.getBoundingClientRect().top - 120);
      if (d < bestD) [best, bestD] = [p, d];
    });
    return best;
  }

  draw(p: number) {
    const layer = this.layers[p];
    if (!layer) return;
    const svg = layer.querySelector('svg')!;
    const H = Number(svg.getAttribute('viewBox')!.split(' ')[3]);
    const pxPerPt = layer.clientWidth / this.sizes[p].w;
    svg.innerHTML = '';
    layer.querySelectorAll('[data-id]').forEach((n) => {
      if (!this.items.some((i) => i.id === Number((n as HTMLElement).dataset.id) && i.type === 'text')) n.remove();
    });
    for (const it of this.items.filter((i) => i.page === p)) {
      const selected = it === this.sel;
      if (it.type === 'draw') {
        const d = it.pts!.map(([x, y], i) => `${i ? 'L' : 'M'}${(x * 1000).toFixed(1)} ${(y * H).toFixed(1)}`).join('');
        svg.insertAdjacentHTML('beforeend', `<path d="${d}" fill="none" stroke="${it.color}" stroke-width="${(it.size! / 8) * (1000 / this.sizes[p].w) * 1.5}" stroke-linecap="round" stroke-linejoin="round"/>`);
      }
      if (it.type === 'text') {
        let box = layer.querySelector<HTMLElement>(`[data-id="${it.id}"]`);
        if (!box) {
          box = el('div', 'absolute cursor-move rounded-sm p-0.5');
          box.dataset.id = String(it.id);
          const ed = el('div', 'min-w-[2ch] cursor-text whitespace-pre outline-none');
          ed.contentEditable = 'true';
          ed.textContent = it.text ?? '';
          ed.addEventListener('input', () => (it.text = ed.innerText.replace(/\n$/, '')));
          ed.addEventListener('focus', () => this.select(it));
          ed.addEventListener('blur', () => {
            if (!ed.innerText.trim()) {
              this.items = this.items.filter((i) => i !== it);
              box!.remove();
            }
          });
          box.append(ed);
          layer.append(box);
        }
        const ed = box.firstElementChild as HTMLElement;
        Object.assign(box.style, { left: `${it.x * 100}%`, top: `${it.y * 100}%` });
        box.style.outline = selected ? '1.5px dashed #0071e3' : 'none';
        Object.assign(ed.style, { fontSize: `${it.size! * pxPerPt}px`, lineHeight: '1.2', color: it.color!, fontFamily: CSS_FONT[it.font!] ?? CSS_FONT.Helvetica });
        continue;
      }
      if (it.type === 'draw') {
        if (selected) svg.insertAdjacentHTML('beforeend', `<rect x="${it.x * 1000}" y="${it.y * H}" width="${it.w * 1000}" height="${it.h * H}" fill="none" stroke="#0071e3" stroke-dasharray="6 4"/>`);
        const hit = el('div', 'absolute cursor-move');
        hit.dataset.id = String(it.id);
        Object.assign(hit.style, { left: `${it.x * 100}%`, top: `${it.y * 100}%`, width: `${Math.max(it.w, 0.01) * 100}%`, height: `${Math.max(it.h, 0.01) * 100}%` });
        layer.append(hit);
        continue;
      }
      const box = el('div', 'absolute cursor-move');
      box.dataset.id = String(it.id);
      Object.assign(box.style, { left: `${it.x * 100}%`, top: `${it.y * 100}%`, width: `${it.w * 100}%`, height: `${it.h * 100}%` });
      if (it.type === 'highlight') Object.assign(box.style, { background: it.color === '#1d1d1f' ? '#ffe600' : it.color, opacity: '0.35', mixBlendMode: 'multiply' });
      if (it.type === 'rect') Object.assign(box.style, { border: `${Math.max(1, (it.size! / 8) * pxPerPt)}px solid ${it.color}` });
      if (it.type === 'whiteout') Object.assign(box.style, { background: '#ffffff', boxShadow: '0 0 0 1px #0001' });
      if (it.type === 'image') box.innerHTML = `<img src="${it.src}" alt="" draggable="false" class="pointer-events-none size-full select-none">`;
      if (selected) {
        box.style.outline = '1.5px dashed #0071e3';
        box.insertAdjacentHTML('beforeend', '<span data-handle="1" class="absolute -right-2 -bottom-2 size-4 cursor-se-resize rounded-full border-2 border-white bg-[#0071e3]"></span>');
      }
      layer.append(box);
    }
  }

  destroy() {
    this.io.disconnect();
    document.removeEventListener('keydown', this.onKey);
    this.root.remove();
  }
}

/** Page fraction (top-left origin) to PDF user space, honouring the crop box and rotation. */
function mapper(page: PDFPage) {
  const b = page.getCropBox();
  const rot = ((page.getRotation().angle % 360) + 360) % 360;
  return (u: number, v: number): [number, number] => {
    if (rot === 90) return [b.x + v * b.width, b.y + u * b.height];
    if (rot === 180) return [b.x + (1 - u) * b.width, b.y + v * b.height];
    if (rot === 270) return [b.x + (1 - v) * b.width, b.y + (1 - u) * b.height];
    return [b.x + u * b.width, b.y + (1 - v) * b.height];
  };
}

/** Text that the standard fonts cannot encode (Hindi, Chinese...) is drawn as an image. */
async function textImage(it: Item) {
  const k = 4;
  const lines = (it.text ?? '').split('\n');
  const probe = ctx2d(canvas(1, 1));
  const font = `${it.size! * k}px ${CSS_FONT[it.font!] ?? 'sans-serif'}, "Noto Sans", "Nirmala UI", "Mangal", sans-serif`;
  probe.font = font;
  const w = Math.max(...lines.map((l) => probe.measureText(l).width), 1);
  const lh = it.size! * k * 1.2;
  const c = canvas(w + 4, lh * lines.length + 4);
  const x = ctx2d(c);
  x.font = font;
  x.fillStyle = it.color!;
  x.textBaseline = 'top';
  lines.forEach((l, i) => x.fillText(l, 2, 2 + i * lh + it.size! * k * 0.1));
  return { png: await (await toBlob(c, 'image/png')).arrayBuffer(), w: c.width / k, h: c.height / k };
}

export async function write(file: File, items: Item[], progress: Ctx['progress']) {
  const doc: PDFDocument = await loadPdf(file);
  const pages = doc.getPages();
  const fonts = new Map<string, PDFFont>();
  const font = async (n: string) => {
    if (!fonts.has(n)) fonts.set(n, await doc.embedFont((StandardFonts as any)[n] ?? StandardFonts.Helvetica));
    return fonts.get(n)!;
  };
  let i = 0;
  for (const it of items) {
    progress(i++ / items.length, tr('saving'));
    const page = pages[it.page - 1];
    const m = mapper(page);
    const [x0, y0] = m(it.x, it.y);
    const [x1, y1] = m(it.x + it.w, it.y + it.h);
    const rect = { x: Math.min(x0, x1), y: Math.min(y0, y1), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0) };
    const color = hex2rgb(it.color ?? '#000000');
    if (it.type === 'text') {
      const text = (it.text ?? '').replace(/\r/g, '');
      if (!text.trim()) continue;
      if (WINANSI.test(text)) {
        const f = await font(it.font ?? 'Helvetica');
        const lines = text.split('\n');
        const asc = f.heightAtSize(it.size!, { descender: false });
        lines.forEach((ln, k) => page.drawText(ln, { x: x0 + 1, y: y0 - asc - k * it.size! * 1.2 - 1, size: it.size!, font: f, color }));
      } else {
        const t = await textImage(it);
        const img = await doc.embedPng(t.png);
        page.drawImage(img, { x: x0, y: y0 - t.h, width: t.w, height: t.h });
      }
    } else if (it.type === 'highlight') {
      page.drawRectangle({ ...rect, color: hex2rgb(it.color === '#1d1d1f' ? '#ffe600' : it.color!), opacity: 0.35, blendMode: BlendMode.Multiply });
    } else if (it.type === 'rect') {
      page.drawRectangle({ ...rect, borderColor: color, borderWidth: it.size! / 8 });
    } else if (it.type === 'whiteout') {
      page.drawRectangle({ ...rect, color: rgb(1, 1, 1) });
    } else if (it.type === 'image' && it.bytes) {
      const img = await doc.embedPng(it.bytes);
      page.drawImage(img, rect);
    } else if (it.type === 'draw' && it.pts) {
      const pts = it.pts.map(([u, v]) => m(u, v));
      const d = pts.map(([x, y], k) => `${k ? 'L' : 'M'}${x.toFixed(2)} ${(-y).toFixed(2)}`).join(' ');
      // drawSvgPath flips y, so feed it negated coordinates from the origin.
      page.drawSvgPath(d, { x: 0, y: 0, borderColor: color, borderWidth: (it.size! / 8) * 1.5, borderLineCap: LineCapStyle.Round });
    }
  }
  return savePdf(doc);
}

const engine: Engine = {
  async prepare(ctx) {
    ctx.state.editor?.destroy();
    const doc = await openPdf(await ctx.files[0].arrayBuffer());
    const ed = new Editor(ctx, doc, TOOLS[str(ctx.opts.op, 'edit')] ?? TOOLS.edit);
    ctx.state.editor = ed;
    ctx.state.cropper = { destroy: () => ed.destroy() };
    await ed.mount();
  },
  update(ctx) {
    ctx.state.editor?.applyStyle();
  },
  async run({ files, state, progress }) {
    const ed: Editor = state.editor;
    const items = ed.items.filter((i) => i.type !== 'text' || (i.text ?? '').trim());
    if (!items.length) throw new Error(tr('errNoEdits'));
    const blob = await write(files[0], items, progress);
    return [{ name: pdfName(files[0].name, 'edited'), blob, check: { ok: true, label: trn('edits', items.length) } }];
  },
};
export default engine;
