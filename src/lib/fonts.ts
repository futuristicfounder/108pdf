/* Loads Google Fonts on demand for canvas drawing (handwriting, signatures). */

const loaded = new Set<string>();

export async function loadFonts(families: string[], sample = 'Aa') {
  const need = families.filter((f) => !loaded.has(f));
  if (need.length) {
    const q = need.map((f) => `family=${encodeURIComponent(f).replace(/%20/g, '+')}`).join('&');
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = `https://fonts.googleapis.com/css2?${q}&display=swap`;
    document.head.append(link);
    await new Promise((res) => {
      link.onload = res;
      link.onerror = res;
    });
    need.forEach((f) => loaded.add(f));
  }
  await Promise.all(families.map((f) => document.fonts.load(`32px "${f}"`, sample).catch(() => [])));
}
