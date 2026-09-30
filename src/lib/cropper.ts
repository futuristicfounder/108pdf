import { tr } from './i18n-client';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const HANDLES = {
  nw: '-top-1 -left-1 cursor-nw-resize',
  ne: '-top-1 -right-1 cursor-ne-resize',
  sw: '-bottom-1 -left-1 cursor-sw-resize',
  se: '-bottom-1 -right-1 cursor-se-resize',
};

/**
 * Lightweight crop box over an image. Coordinates are kept in the image's natural pixels.
 * Drag the box to move it, drag a corner to resize, arrow keys nudge it.
 */
export class Cropper {
  readonly el: HTMLDivElement;
  private img: HTMLImageElement;
  private box: HTMLDivElement;
  private nat = { w: 1, h: 1 };
  private rect: Rect = { x: 0, y: 0, w: 1, h: 1 };
  private aspect: number | null;
  private ro: ResizeObserver;

  constructor(parent: HTMLElement, src: string, opts: { aspect?: number | null; circle?: boolean; initial?: Rect } = {}) {
    this.aspect = opts.aspect ?? null;
    this.el = document.createElement('div');
    this.el.className = 'relative mx-auto w-fit max-w-full touch-none select-none overflow-hidden rounded-xl bg-parchment';
    this.img = document.createElement('img');
    this.img.alt = tr('cropImg');
    this.img.draggable = false;
    this.img.className = 'block max-h-[58vh] max-w-full';
    this.img.src = src;
    this.box = document.createElement('div');
    this.box.tabIndex = 0;
    this.box.setAttribute('role', 'slider');
    this.box.setAttribute('aria-label', tr('cropArea'));
    this.box.className =
      'absolute cursor-move outline-2 outline-white shadow-[0_0_0_9999px_rgb(0_0_0/0.5)] focus-visible:outline-(--primary-hover)' +
      (opts.circle ? ' rounded-full' : '');
    this.box.innerHTML =
      '<div class="pointer-events-none absolute inset-0 [background:linear-gradient(to_right,transparent_33.2%,rgb(255_255_255/.45)_33.3%,transparent_33.5%,transparent_66.5%,rgb(255_255_255/.45)_66.6%,transparent_66.8%),linear-gradient(to_bottom,transparent_33.2%,rgb(255_255_255/.45)_33.3%,transparent_33.5%,transparent_66.5%,rgb(255_255_255/.45)_66.6%,transparent_66.8%)]"></div>' +
      Object.entries(HANDLES)
        .map(
          ([c, cls]) =>
            `<span data-h="${c}" class="absolute grid size-7 place-items-center ${cls}"><span class="size-3.5 rounded-full border-2 border-white bg-(--primary)"></span></span>`,
        )
        .join('');
    this.el.append(this.img, this.box);
    parent.append(this.el);

    this.img.addEventListener('load', () => {
      this.nat = { w: this.img.naturalWidth, h: this.img.naturalHeight };
      this.reset();
      if (opts.initial) this.setFraction(opts.initial);
    });
    this.ro = new ResizeObserver(() => this.paint());
    this.ro.observe(this.img);
    this.bind();
  }

  private scale() {
    return this.img.clientWidth / this.nat.w || 1;
  }

  reset() {
    const { w, h } = this.nat;
    if (!this.aspect) {
      this.rect = { x: 0, y: 0, w, h };
    } else {
      let cw = w;
      let ch = cw / this.aspect;
      if (ch > h) {
        ch = h;
        cw = ch * this.aspect;
      }
      this.rect = { x: (w - cw) / 2, y: (h - ch) / 2, w: cw, h: ch };
    }
    this.paint();
  }

  setAspect(a: number | null) {
    if (a === this.aspect) return;
    this.aspect = a && isFinite(a) && a > 0 ? a : null;
    this.reset();
  }

  /** Crop box as fractions of the image (0..1), independent of pixel size. */
  getFraction(): Rect {
    const r = this.rect;
    return { x: r.x / this.nat.w, y: r.y / this.nat.h, w: r.w / this.nat.w, h: r.h / this.nat.h };
  }

  setFraction(f: Rect) {
    this.rect = { x: f.x * this.nat.w, y: f.y * this.nat.h, w: f.w * this.nat.w, h: f.h * this.nat.h };
    this.clamp();
    this.paint();
  }

  getRect(): Rect {
    const r = this.rect;
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.max(1, Math.round(r.w)), h: Math.max(1, Math.round(r.h)) };
  }

  private paint() {
    const s = this.scale();
    const r = this.rect;
    Object.assign(this.box.style, { left: `${r.x * s}px`, top: `${r.y * s}px`, width: `${r.w * s}px`, height: `${r.h * s}px` });
  }

  private clamp() {
    const r = this.rect;
    r.w = Math.min(r.w, this.nat.w);
    r.h = Math.min(r.h, this.nat.h);
    r.x = Math.min(Math.max(0, r.x), this.nat.w - r.w);
    r.y = Math.min(Math.max(0, r.y), this.nat.h - r.h);
  }

  private bind() {
    let mode: string | null = null;
    let start = { px: 0, py: 0, r: { ...this.rect } };

    this.box.addEventListener('pointerdown', (e) => {
      const h = (e.target as HTMLElement).closest<HTMLElement>('[data-h]')?.dataset.h;
      mode = h ?? 'move';
      start = { px: e.clientX, py: e.clientY, r: { ...this.rect } };
      this.box.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    this.box.addEventListener('pointermove', (e) => {
      if (!mode) return;
      const s = this.scale();
      const dx = (e.clientX - start.px) / s;
      const dy = (e.clientY - start.py) / s;
      const o = start.r;
      if (mode === 'move') {
        this.rect = { ...o, x: o.x + dx, y: o.y + dy };
        this.clamp();
      } else {
        // anchor the opposite corner
        const ax = mode.includes('w') ? o.x + o.w : o.x;
        const ay = mode.includes('n') ? o.y + o.h : o.y;
        let w = Math.max(16, mode.includes('w') ? o.w - dx : o.w + dx);
        let h = Math.max(16, mode.includes('n') ? o.h - dy : o.h + dy);
        if (this.aspect) {
          if (w / h > this.aspect) h = w / this.aspect;
          else w = h * this.aspect;
        }
        const maxW = mode.includes('w') ? ax : this.nat.w - ax;
        const maxH = mode.includes('n') ? ay : this.nat.h - ay;
        if (w > maxW) {
          w = maxW;
          if (this.aspect) h = w / this.aspect;
        }
        if (h > maxH) {
          h = maxH;
          if (this.aspect) w = h * this.aspect;
        }
        this.rect = { x: mode.includes('w') ? ax - w : ax, y: mode.includes('n') ? ay - h : ay, w, h };
      }
      this.paint();
    });
    const end = () => (mode = null);
    this.box.addEventListener('pointerup', end);
    this.box.addEventListener('pointercancel', end);
    this.box.addEventListener('keydown', (e) => {
      const step = (e.shiftKey ? 10 : 2) / this.scale();
      const m: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (!m[e.key]) return;
      e.preventDefault();
      this.rect.x += m[e.key][0];
      this.rect.y += m[e.key][1];
      this.clamp();
      this.paint();
    });
  }

  destroy() {
    this.ro.disconnect();
    this.el.remove();
  }
}
