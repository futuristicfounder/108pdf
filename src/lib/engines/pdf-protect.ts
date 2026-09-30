import { qpdf, lockState } from '../qpdf';
import { pdfName } from '../pdf';
import { bool, str, type Ctx, type Engine } from './types';
import { tr } from '../i18n-client';

/*
 * Protect PDF: AES-256 encryption with QPDF (WebAssembly). The file never leaves the device.
 * Optional permission limits (printing, copying, editing) use a separate owner password.
 */

function strength(pw: string) {
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return pw ? Math.min(4, Math.max(1, s)) : 0;
}

function paint(ctx: Ctx) {
  const box: HTMLElement | undefined = ctx.state.meter;
  if (!box) return;
  const pw = str(ctx.opts.password);
  const s = strength(pw);
  const colours = ['bg-hairline', 'bg-danger', 'bg-[#ff9f0a]', 'bg-[#34c759]', 'bg-success'];
  box.querySelectorAll('span[data-bar]').forEach((b, i) => (b.className = `h-1.5 flex-1 rounded-full ${i < s ? colours[s] : 'bg-hairline'}`));
  box.querySelector('[data-label]')!.textContent = pw ? tr(`pwStrength${s}`) : tr('pwEmpty');
  const confirm = str(ctx.opts.confirm);
  const mis = box.querySelector<HTMLElement>('[data-mismatch]')!;
  mis.hidden = !confirm || confirm === pw;
}

const randomPw = () => Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, '0')).join('');

const engine: Engine = {
  async prepare(ctx) {
    const meter = document.createElement('div');
    meter.className = 'grid gap-1.5';
    meter.innerHTML = `<div class="flex gap-1">${'<span data-bar></span>'.repeat(4)}</div>
      <p class="text-[12px] text-muted" data-label></p>
      <p class="text-[13px] text-danger" data-mismatch hidden>${tr('pwMismatch')}</p>`;
    ctx.panel.append(meter);
    ctx.state.meter = meter;
    paint(ctx);
    const lock = await lockState(await ctx.files[0].arrayBuffer());
    if (lock !== 'none') {
      const p = document.createElement('p');
      p.className = 'rounded-pearl bg-danger-soft p-3 text-[13px] text-danger';
      p.textContent = tr('alreadyLocked');
      ctx.panel.prepend(p);
    }
  },
  update: paint,
  async run({ files, opts, progress }) {
    const pw = str(opts.password);
    if (!pw) throw new Error(tr('errNoPassword'));
    if (pw !== str(opts.confirm)) throw new Error(tr('pwMismatch'));
    const restrict = bool(opts.restrict);
    const owner = restrict ? str(opts.owner) || randomPw() : pw;
    if (restrict && owner === pw) throw new Error(tr('errOwnerSame'));
    const perms = restrict
      ? [...(bool(opts.allowPrint) ? [] : ['--print=none']), ...(bool(opts.allowCopy) ? [] : ['--extract=n']), ...(bool(opts.allowEdit) ? [] : ['--modify=none'])]
      : [];
    progress(0.2, tr('encrypting'));
    const bytes = await files[0].arrayBuffer();
    if ((await lockState(bytes)) === 'open') throw new Error(tr('alreadyLocked'));
    const r = await qpdf(bytes, (inp, out) => [inp, '--encrypt', pw, owner, '256', ...perms, '--', out]);
    if (!r.out) throw new Error(tr('errQpdf', { msg: r.log.split('\n').pop() ?? '' }));
    progress(0.9, tr('verifying'));
    const blob = new Blob([r.out as BlobPart], { type: 'application/pdf' });
    const ok = (await lockState(await blob.arrayBuffer())) === 'open';
    return [{ name: pdfName(files[0].name, 'protected'), blob, check: { ok, label: ok ? tr('aesLocked') : tr('error') } }];
  },
};
export default engine;
