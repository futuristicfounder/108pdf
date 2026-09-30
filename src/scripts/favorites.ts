const KEY = 'fav-tools';
const RECENT = 'recent-tools';

function read(key: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
function write(key: string, v: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {}
}

export const getFavorites = () => read(KEY);
export const getRecent = () => read(RECENT);

export function pushRecent(slug: string) {
  write(RECENT, [slug, ...read(RECENT).filter((s) => s !== slug)].slice(0, 8));
}

export function toggleFavorite(slug: string): boolean {
  const favs = read(KEY);
  const on = !favs.includes(slug);
  write(KEY, on ? [slug, ...favs] : favs.filter((s) => s !== slug));
  document.dispatchEvent(new CustomEvent('favorites-change'));
  return on;
}

export function syncStars(root: ParentNode = document) {
  const favs = new Set(read(KEY));
  root.querySelectorAll<HTMLButtonElement>('[data-fav]').forEach((b) => {
    const on = favs.has(b.dataset.fav!);
    b.setAttribute('aria-pressed', String(on));
  });
}

export function initStars() {
  syncStars();
  document.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-fav]');
    if (!btn) return;
    e.preventDefault();
    toggleFavorite(btn.dataset.fav!);
    syncStars();
  });
}
