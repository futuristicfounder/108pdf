export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export async function zipBlobs(items: { name: string; blob: Blob }[]): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const used = new Map<string, number>();
  for (const it of items) {
    let name = it.name;
    const n = used.get(name) ?? 0;
    if (n) name = name.replace(/(\.[^.]+)?$/, `-${n + 1}$1`);
    used.set(it.name, n + 1);
    zip.file(name, it.blob);
  }
  return zip.generateAsync({ type: 'blob', compression: 'STORE' });
}
