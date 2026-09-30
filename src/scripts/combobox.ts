import { loadIndex, rank, renderResult } from './search';
import { localHref } from '../lib/i18n-client';

export type ComboState = 'idle' | 'results' | 'empty';

/** Wires a text input to a listbox of tool results with keyboard navigation. */
export function bindCombobox(input: HTMLInputElement, list: HTMLElement, onState?: (s: ComboState) => void) {
  let active = 0;

  const items = () => Array.from(list.querySelectorAll<HTMLLIElement>('[role=option]'));
  const setActive = (i: number) => {
    const all = items();
    if (!all.length) return;
    active = (i + all.length) % all.length;
    all.forEach((li, n) => li.setAttribute('aria-selected', String(n === active)));
    all[active].scrollIntoView({ block: 'nearest' });
  };

  input.addEventListener('focus', () => void loadIndex(), { once: true });
  input.addEventListener('input', async () => {
    const q = input.value.trim();
    if (!q) {
      list.innerHTML = '';
      onState?.('idle');
      return;
    }
    const index = await loadIndex();
    if (input.value.trim() !== q) return;
    const res = rank(index, q);
    active = 0;
    list.innerHTML = res.map((e, i) => renderResult(e, i === 0)).join('');
    onState?.(res.length ? 'results' : 'empty');
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive(active + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive(active - 1);
    } else if (e.key === 'Enter') {
      const li = items()[active];
      if (li) {
        e.preventDefault();
        location.href = localHref(`/${li.dataset.slug}`);
      }
    }
  });
}
