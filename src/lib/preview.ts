import { canvas, ctx2d, dims, drawTo, loadImage, type Drawable } from './image';

/** Longest side of the live preview. Filters run on this small copy while options change. */
export const PREVIEW_SIDE = 720;

export interface Preview {
  /** The first file, scaled down for previewing. */
  base: HTMLCanvasElement;
  /** Preview pixels per original pixel, for scaling pixel options like blur radius. */
  scale: number;
  show(c: HTMLCanvasElement): void;
  destroy(): void;
}

/** Loads `file`, mounts a checkerboard preview box in `workspace` and returns helpers to redraw it. */
export async function mountPreview(workspace: HTMLElement, file: File): Promise<Preview> {
  const img: Drawable = await loadImage(file);
  const { w, h } = dims(img);
  const s = Math.min(1, PREVIEW_SIDE / Math.max(w, h));
  const base = drawTo(img, w * s, h * s);
  const wrap = document.createElement('div');
  wrap.className = 'preview-box grid place-items-center overflow-hidden rounded-xl p-2';
  const out = canvas(1, 1);
  out.className = 'block h-auto max-h-[56vh] max-w-full rounded-md shadow-sm';
  wrap.append(out);
  workspace.append(wrap);
  return {
    base,
    scale: s,
    show(c) {
      out.width = c.width;
      out.height = c.height;
      ctx2d(out).drawImage(c, 0, 0);
    },
    destroy() {
      wrap.remove();
    },
  };
}
