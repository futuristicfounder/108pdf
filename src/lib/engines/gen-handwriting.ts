import { PDFDocument } from 'pdf-lib';
import { canvas, ctx2d, drawTo, toBlob } from '../image';
import { savePdf } from '../pdf';
import { loadFonts } from '../fonts';
import { HANDWRITING_FONTS } from '../../data/fields';
import { num, str, type Ctx, type Engine, type Opts, type Output } from './types';
import { tr, trn } from '../i18n-client';

/*
 * Text to handwriting. Typed text is laid out on A4 notebook pages in a handwriting font.
 * Each word gets a small random lift, tilt and spacing change so the page does not look
 * printed. Words are drawn whole (never letter by letter) so Hindi and other scripts shape correctly.
 */

const PW = 1240; // A4 at 150 DPI
const PH = 1754;
const LEFT = 150;
const RIGHT = 70;
const TOP = 150;

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296 - 0.5;
  };
}

function paper(x: CanvasRenderingContext2D, kind: string, lh: number) {
  x.fillStyle = '#fffdf6';
  x.fillRect(0, 0, PW, PH);
  if (kind === 'lined') {
    x.strokeStyle = 'rgba(80,130,200,0.35)';
    x.lineWidth = 1.5;
    // Baselines sit just above each ruled line.
    for (let y = ((TOP + 6) % lh) + lh; y < PH - 40; y += lh) {
      x.beginPath();
      x.moveTo(0, y);
      x.lineTo(PW, y);
      x.stroke();
    }
    x.strokeStyle = 'rgba(220,60,60,0.55)';
    x.lineWidth = 2;
    x.beginPath();
    x.moveTo(LEFT - 24, 0);
    x.lineTo(LEFT - 24, PH);
    x.stroke();
  } else if (kind === 'grid') {
    x.strokeStyle = 'rgba(80,130,200,0.2)';
    x.lineWidth = 1;
    const g = lh / 2;
    for (let y = 0; y < PH; y += g) {
      x.beginPath();
      x.moveTo(0, y);
      x.lineTo(PW, y);
      x.stroke();
    }
    for (let X = 0; X < PW; X += g) {
      x.beginPath();
      x.moveTo(X, 0);
      x.lineTo(X, PH);
      x.stroke();
    }
  }
}

export function pages(text: string, o: Opts, limit = Infinity): HTMLCanvasElement[] {
  const size = num(o.size, 28) * (PW / 800);
  const lh = size * 1.55;
  const font = str(o.font, HANDWRITING_FONTS[0]);
  const ink = str(o.ink, '#1a3d8f');
  const j = num(o.jitter, 40) / 100;
  const r = rng(7);
  const out: HTMLCanvasElement[] = [];
  let c: HTMLCanvasElement | null = null;
  let x: CanvasRenderingContext2D | null = null;
  let y = 0;
  const newPage = () => {
    c = canvas(PW, PH);
    x = ctx2d(c);
    paper(x, str(o.paper, 'lined'), lh);
    x.font = `${size}px "${font}", "Kalam", cursive`;
    x.fillStyle = ink;
    x.textBaseline = 'alphabetic';
    out.push(c);
    y = TOP;
  };
  newPage();
  const space = () => x!.measureText(' ').width;
  for (const para of text.replace(/\r/g, '').split('\n')) {
    let X = LEFT;
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      y += lh;
      if (y > PH - 80) {
        if (out.length >= limit) return out;
        newPage();
      }
      continue;
    }
    for (const w of words) {
      const ww = x!.measureText(w).width;
      if (X + ww > PW - RIGHT && X > LEFT) {
        X = LEFT + r() * 6 * j;
        y += lh;
        if (y > PH - 80) {
          if (out.length >= limit) return out;
          newPage();
        }
      }
      x!.save();
      x!.translate(X, y + r() * size * 0.12 * j);
      x!.rotate(r() * 0.05 * j);
      x!.globalAlpha = 0.86 + r() * 0.2 * j;
      x!.fillText(w, 0, 0);
      x!.restore();
      X += ww + space() * (1 + r() * 0.5 * j);
    }
    y += lh;
    if (y > PH - 80) {
      if (out.length >= limit) return out;
      newPage();
    }
  }
  // Drop a trailing empty page.
  if (out.length > 1 && y === TOP) out.pop();
  return out;
}

async function preview(ctx: Ctx) {
  const text = str(ctx.opts.text).trim() || tr('hwSample');
  await loadFonts([str(ctx.opts.font, HANDWRITING_FONTS[0]), 'Kalam'], text.slice(0, 40));
  const first = pages(text, ctx.opts, 1)[0];
  const v = drawTo(first, PW / 2, PH / 2);
  v.className = 'mx-auto block h-auto max-h-[70vh] w-auto max-w-full rounded-md shadow-md';
  ctx.workspace.replaceChildren(v);
}

const engine: Engine = {
  prepare: preview,
  update(ctx) {
    clearTimeout(ctx.state.t);
    ctx.state.t = setTimeout(() => preview(ctx), 120);
  },
  async run({ opts, progress }) {
    const text = str(opts.text).trim();
    if (!text) throw new Error(tr('errNoText'));
    await loadFonts([str(opts.font, HANDWRITING_FONTS[0]), 'Kalam'], text.slice(0, 40));
    const ps = pages(text, opts);
    const fmt = str(opts.out, 'pdf');
    if (fmt === 'pdf') {
      const doc = await PDFDocument.create();
      for (let i = 0; i < ps.length; i++) {
        progress(i / ps.length, tr('addingPage', { i: i + 1, n: ps.length }));
        const jpg = await doc.embedJpg(await (await toBlob(ps[i], 'image/jpeg', 0.9)).arrayBuffer());
        doc.addPage([595.28, 841.89]).drawImage(jpg, { x: 0, y: 0, width: 595.28, height: 841.89 });
      }
      return [{ name: 'handwriting.pdf', blob: await savePdf(doc), check: { ok: true, label: trn('pages', ps.length) } }];
    }
    const out: Output[] = [];
    const type = fmt === 'png' ? 'image/png' : 'image/jpeg';
    for (let i = 0; i < ps.length; i++) {
      progress(i / ps.length, tr('encoding'));
      out.push({ name: `handwriting-${i + 1}.${fmt === 'png' ? 'png' : 'jpg'}`, blob: await toBlob(ps[i], type, 0.92), width: PW, height: PH, check: { ok: true, label: `${PW} x ${PH} px` } });
    }
    return out;
  },
};
export default engine;
