/* Self-hosted, dependency-free. Add once with type="module". */
const base = new URL('./assets/', import.meta.url);
const asset = name => new URL(name, base).href;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let timer, sequence = 0, replay = 0;
let icon = document.querySelector('link[data-brand-icon]');
if (!icon) {
  icon = document.createElement('link');
  icon.rel = 'icon';
  icon.dataset.brandIcon = '';
  document.head.append(icon);
}
function restore() {
  clearTimeout(timer);
  sequence++;
  icon.type = 'image/svg+xml';
  icon.href = asset('favicon.svg');
}
// PNG frames improve compatibility; browser tab repainting remains best-effort.
const frames = Array.from({length: 13}, (_, i) => asset(`frames/roo-${String(i).padStart(2, '0')}.png`));
// Frames load only when an animation is first requested, not on every page view.
let readyP = null;
const ready = () => readyP ??= reduced.matches ? Promise.resolve(false) : Promise.all(frames.map(src => new Promise(resolve => {
  const img = new Image(); img.onload = () => resolve(true); img.onerror = () => resolve(false); img.src = src;
}))).then(results => results.every(Boolean));
export async function animateLogo() {
  restore();
  if (reduced.matches || document.hidden) return;
  const current = sequence;
  document.querySelectorAll('img[data-brand-logo]').forEach(img => {
    img.src = asset(`logo-animated.svg?replay=${++replay}`);
  });
  if (!(await ready()) || current !== sequence || reduced.matches || document.hidden) return;
  let index = 0;
  const step = () => {
    if (current !== sequence) return;
    if (index === frames.length || document.hidden || reduced.matches) { restore(); return; }
    icon.type = 'image/png'; icon.href = frames[index++];
    timer = setTimeout(step, 80);
  };
  step();
}
document.addEventListener('click', event => {
  if (event.target instanceof Element && event.target.closest('[data-brand-trigger]')) animateLogo();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) restore(); });
reduced.addEventListener('change', () => {
  restore();
  document.querySelectorAll('img[data-brand-logo]').forEach(img => { img.src = asset('logo.svg'); });
});
window.addEventListener('pagehide', restore);
restore();
