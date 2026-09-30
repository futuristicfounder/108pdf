import wasmUrl from '@neslinesli93/qpdf-wasm/dist/qpdf.wasm?url';

/*
 * QPDF compiled to WebAssembly (about 1.3 MB), for real AES-256 encryption and decryption.
 * Each call gets a fresh module because Emscripten's main() is meant to run once; the
 * browser caches the compiled wasm, so later calls are quick.
 */

export interface QpdfResult {
  code: number;
  out: Uint8Array | null;
  log: string;
}

export async function qpdf(input: ArrayBuffer, args: (inp: string, out: string) => string[]): Promise<QpdfResult> {
  const { default: createModule } = await import('@neslinesli93/qpdf-wasm');
  const lines: string[] = [];
  // This build binds its output to console.log/error when the module is created and ignores
  // print/printErr, so capture the console while it runs.
  const { log, error } = console;
  console.log = (...a: unknown[]) => void lines.push(a.join(' '));
  console.error = console.log;
  let mod: any;
  let code = 0;
  try {
    mod = await (createModule as any)({ locateFile: () => wasmUrl, noInitialRun: true });
    mod.FS.writeFile('/in.pdf', new Uint8Array(input));
    code = mod.callMain(args('/in.pdf', '/out.pdf'));
  } catch (e: any) {
    // Emscripten reports exit() as an ExitStatus throw.
    code = typeof e?.status === 'number' ? e.status : 2;
    if (typeof e?.status !== 'number') lines.push(String(e?.message ?? e));
  } finally {
    console.log = log;
    console.error = error;
  }
  let out: Uint8Array | null = null;
  try {
    out = mod?.FS.readFile('/out.pdf') ?? null;
  } catch {
    out = null;
  }
  // Exit code 3 means "succeeded with warnings", which is fine for damaged-but-readable files.
  return { code, out: code === 0 || code === 3 ? out : null, log: lines.join('\n') };
}

/**
 * 'open': a password is needed to open it. 'owner': encrypted with permission limits only.
 * 'none': not encrypted.
 */
export async function lockState(bytes: ArrayBuffer): Promise<'open' | 'owner' | 'none'> {
  const r = await qpdf(bytes, (inp) => ['--show-encryption', inp]);
  if (/invalid password/i.test(r.log)) return 'open';
  return /not encrypted/i.test(r.log) ? 'none' : r.code === 0 || r.code === 3 ? 'owner' : 'none';
}
