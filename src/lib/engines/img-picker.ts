import { baseName, canvas, ctx2d, dims, drawTo, loadImage, toBlob } from '../image';
import { num, type Engine } from './types';
import { tr } from '../i18n-client';

/*
 * Colour picker: click the photo to read the exact colour under the pointer (sampled from
 * the full-size image), and see the main colours of the picture. Run exports the palette.
 */

const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase();

function hsl(r: number, g: number, b: number) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  return `hsl(${Math.round(h)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`;
}

/** Dominant colours with k-means on a small copy. Deterministic: seeds are spread over sorted pixels. */
export function palette(src: HTMLCanvasElement, k = 8): [number, number, number][] {
  const s = Math.min(1, 96 / Math.max(src.width, src.height));
  const c = drawTo(src, src.width * s, src.height * s);
  const d = ctx2d(c).getImageData(0, 0, c.width, c.height).data;
  const px: number[][] = [];
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 127) px.push([d[i], d[i + 1], d[i + 2]]);
  if (!px.length) return [];
  px.sort((a, b) => a[0] * 0.299 + a[1] * 0.587 + a[2] * 0.114 - (b[0] * 0.299 + b[1] * 0.587 + b[2] * 0.114));
  // Farthest-point seeding: each new seed is the pixel least like the seeds so far, so
  // distinct colours are found even when one colour fills most of the picture.
  const dist = (a: number[], b: number[]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  let cents: number[][] = [[...px[px.length >> 1]]];
  const near = px.map((p) => dist(p, cents[0]));
  while (cents.length < Math.min(k, px.length)) {
    let bi = 0;
    for (let i = 1; i < px.length; i++) if (near[i] > near[bi]) bi = i;
    if (near[bi] < 100) break; // everything left is within 10 levels of a seed
    cents.push([...px[bi]]);
    px.forEach((p, i) => (near[i] = Math.min(near[i], dist(p, px[bi]))));
  }
  const assign = new Int32Array(px.length);
  for (let it = 0; it < 10; it++) {
    const sums = cents.map(() => [0, 0, 0, 0]);
    px.forEach((p, i) => {
      let best = 0;
      let bd = Infinity;
      cents.forEach((cc, j) => {
        const dd = (p[0] - cc[0]) ** 2 + (p[1] - cc[1]) ** 2 + (p[2] - cc[2]) ** 2;
        if (dd < bd) {
          bd = dd;
          best = j;
        }
      });
      assign[i] = best;
      sums[best][0] += p[0];
      sums[best][1] += p[1];
      sums[best][2] += p[2];
      sums[best][3]++;
    });
    cents = sums.map((sm, j) => (sm[3] ? [sm[0] / sm[3], sm[1] / sm[3], sm[2] / sm[3]] : cents[j]));
  }
  const counts = cents.map((_, j) => assign.filter((a) => a === j).length);
  const ranked = cents
    .map((cc, j) => ({ cc, n: counts[j] }))
    .filter((e) => e.n > 0)
    .sort((a, b) => b.n - a.n);
  // Merge colours a person could not tell apart (anti-aliased edges, JPEG noise).
  const kept: typeof ranked = [];
  for (const e of ranked) {
    const twin = kept.find((q) => dist(q.cc, e.cc) < 24 * 24);
    if (twin) twin.n += e.n;
    else kept.push(e);
  }
  return kept.map((e) => e.cc.map(Math.round) as [number, number, number]);
}

function swatch(r: number, g: number, b: number) {
  const h = hex(r, g, b);
  return `<button type="button" data-copy="${h}" class="press flex items-center gap-3 rounded-xl bg-canvas p-2 pr-3 text-left" title="${tr('copy')}">
    <span class="size-9 shrink-0 rounded-lg border border-hairline" style="background:${h}"></span>
    <span class="min-w-0 text-[13px] leading-tight"><span class="block font-semibold text-ink">${h}</span><span class="block text-muted">rgb(${r}, ${g}, ${b})</span></span>
  </button>`;
}

const engine: Engine = {
  async prepare(ctx) {
    const img = await loadImage(ctx.files[0]);
    const { w, h } = dims(img);
    const full = drawTo(img, w, h);
    const fx = ctx2d(full);
    ctx.state.full = full;
    const colours = palette(full, num(ctx.opts.count, 8));
    ctx.state.colours = colours;

    const s = Math.min(1, 900 / Math.max(w, h));
    const view = drawTo(full, w * s, h * s);
    view.className = 'mx-auto block h-auto max-h-[60vh] max-w-full cursor-crosshair rounded-lg';
    const picked = document.createElement('div');
    picked.className = 'grid gap-2 rounded-xl bg-canvas p-3 text-[14px]';
    picked.innerHTML = `<p class="text-muted">${tr('clickToPick')}</p>`;
    const list = document.createElement('div');
    list.className = 'grid grid-cols-2 gap-2 sm:grid-cols-4';
    list.innerHTML = colours.map((c) => swatch(...c)).join('');
    const head = document.createElement('p');
    head.className = 'mt-2 text-[13px] font-semibold text-ink';
    head.textContent = tr('mainColours');
    const wrap = document.createElement('div');
    wrap.className = 'grid gap-3';
    wrap.append(view, picked, head, list);
    ctx.workspace.append(wrap);

    const pick = (e: PointerEvent) => {
      const r = view.getBoundingClientRect();
      const X = Math.min(w - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * w)));
      const Y = Math.min(h - 1, Math.max(0, Math.floor(((e.clientY - r.top) / r.height) * h)));
      const [R, G, B] = fx.getImageData(X, Y, 1, 1).data;
      const hx = hex(R, G, B);
      picked.innerHTML = `<div class="flex items-center gap-3">
        <span class="size-14 shrink-0 rounded-xl border border-hairline" style="background:${hx}"></span>
        <div class="grid gap-0.5">
          <button type="button" data-copy="${hx}" class="text-left text-[17px] font-semibold text-ink hover:text-primary">${hx}</button>
          <button type="button" data-copy="rgb(${R}, ${G}, ${B})" class="text-left text-muted hover:text-primary">rgb(${R}, ${G}, ${B})</button>
          <button type="button" data-copy="${hsl(R, G, B)}" class="text-left text-muted hover:text-primary">${hsl(R, G, B)}</button>
        </div>
        <span class="ml-auto text-[12px] text-muted">x ${X}, y ${Y}</span>
      </div>`;
    };
    view.addEventListener('pointerdown', pick);
    view.addEventListener('pointermove', (e) => e.buttons && pick(e));
    wrap.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-copy]');
      if (!b) return;
      navigator.clipboard?.writeText(b.dataset.copy!).catch(() => {});
      b.classList.add('ring-2', 'ring-success');
      setTimeout(() => b.classList.remove('ring-2', 'ring-success'), 900);
    });
  },

  async run({ files, state }) {
    const colours: [number, number, number][] = state.colours ?? [];
    const sw = 160;
    const c = canvas(sw * colours.length, 220);
    const x = ctx2d(c);
    x.fillStyle = '#ffffff';
    x.fillRect(0, 0, c.width, c.height);
    x.font = '600 20px Arial, sans-serif';
    x.textAlign = 'center';
    colours.forEach(([r, g, b], i) => {
      x.fillStyle = hex(r, g, b);
      x.fillRect(i * sw, 0, sw, 160);
      x.fillStyle = '#1d1d1f';
      x.fillText(hex(r, g, b), i * sw + sw / 2, 196);
    });
    const blob = await toBlob(c, 'image/png');
    const css = colours.map(([r, g, b], i) => `  --color-${i + 1}: ${hex(r, g, b)};`).join('\n');
    return [
      { name: `${baseName(files[0].name)}-palette.png`, blob, width: c.width, height: c.height, check: { ok: true, label: tr('coloursFound', { n: colours.length }) } },
      { name: `${baseName(files[0].name)}-palette.css`, blob: new Blob([`:root {\n${css}\n}\n`], { type: 'text/css' }), note: colours.map((c) => hex(...c)).join(', ') },
    ];
  },
};
export default engine;
