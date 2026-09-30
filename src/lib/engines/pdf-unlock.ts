import { qpdf, lockState } from '../qpdf';
import { mountFilePreview, type FilePreview } from '../file-preview';
import { pdfName } from '../pdf';
import { str, type Ctx, type Engine } from './types';
import { tr } from '../i18n-client';

/*
 * Unlock PDF: removes the password (and permission limits) from a PDF whose password the
 * user knows. The pages appear on the left as soon as the typed password is correct.
 */

async function decrypt(bytes: ArrayBuffer, pw: string) {
  const r = await qpdf(bytes, (inp, out) => [...(pw ? [`--password=${pw}`] : []), '--decrypt', inp, out]);
  if (r.out) return r.out;
  if (/password/i.test(r.log)) throw new Error(tr(pw ? 'errWrongPassword' : 'errNoPassword'));
  throw new Error(tr('errQpdf', { msg: r.log.split('\n').pop() ?? '' }));
}

function status(ctx: Ctx, kind: 'lock' | 'ok' | 'bad' | 'info', text: string) {
  const el: HTMLElement = ctx.state.status;
  const cls = { lock: 'bg-canvas text-ink-2', ok: 'bg-success-soft text-success', bad: 'bg-danger-soft text-danger', info: 'bg-primary-soft text-primary' }[kind];
  el.className = `rounded-pearl p-3 text-[14px] ${cls}`;
  el.textContent = text;
}

async function tryPassword(ctx: Ctx) {
  const st = ctx.state;
  const pw = str(ctx.opts.password);
  const seq = ++st.seq;
  if (st.lock !== 'open') return;
  if (!pw) return status(ctx, 'lock', tr('lockedEnter'));
  let out: Uint8Array;
  try {
    out = await decrypt(st.bytes, pw);
  } catch {
    if (seq === st.seq) status(ctx, 'bad', tr('errWrongPassword'));
    return;
  }
  if (seq !== st.seq) return;
  st.unlocked = { pw, out };
  status(ctx, 'ok', tr('pwCorrect'));
  st.preview?.destroy();
  st.preview = await mountFilePreview(ctx.workspace, [new File([out as BlobPart], ctx.files[0].name, { type: 'application/pdf' })], new Map());
}

const engine: Engine = {
  async prepare(ctx) {
    const st = ctx.state;
    st.seq = 0;
    st.bytes = await ctx.files[0].arrayBuffer();
    st.lock = await lockState(st.bytes);
    st.status = document.createElement('p');
    ctx.workspace.append(st.status);
    ctx.state.cropper = { destroy: () => (st.preview as FilePreview | undefined)?.destroy() };
    if (st.lock === 'open') {
      status(ctx, 'lock', tr('lockedEnter'));
      if (str(ctx.opts.password)) await tryPassword(ctx);
    } else {
      status(ctx, 'info', tr(st.lock === 'owner' ? 'ownerOnly' : 'notLocked'));
      st.preview = await mountFilePreview(ctx.workspace, ctx.files, new Map());
    }
  },
  update(ctx) {
    clearTimeout(ctx.state.t);
    ctx.state.t = setTimeout(() => void tryPassword(ctx), 350);
  },
  async run({ files, opts, state, progress }) {
    const pw = str(opts.password);
    if (state.lock === 'open' && !pw) throw new Error(tr('errNoPassword'));
    progress(0.3, tr('decrypting'));
    const out = state.unlocked?.pw === pw ? state.unlocked.out : await decrypt(state.bytes ?? (await files[0].arrayBuffer()), pw);
    const blob = new Blob([out as BlobPart], { type: 'application/pdf' });
    const ok = (await lockState(await blob.arrayBuffer())) === 'none';
    return [{ name: pdfName(files[0].name, 'unlocked'), blob, check: { ok, label: ok ? tr('pwRemoved') : tr('error') } }];
  },
};
export default engine;
