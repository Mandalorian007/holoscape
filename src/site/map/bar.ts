import type { View } from '../../view/index.ts';
import { remember, remembered } from './store.ts';

const find = <T extends Element>(selector: string) => document.querySelector(selector) as T;

/**
 * The legend in the bar beside the map, and what it takes to keep the whole map clear
 * of it. The page gives the bar, the details and the video panel room of their own. What remains is `#free`,
 * and the camera fits the map into that. `top` is how many pixels of it are kept for the names of edited files.
 */
export function mapBar(view: View, top: number): void {
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key !== '0' && e.key.toLowerCase() !== 'f') return;
    if ((e.target as Element).closest?.('input, textarea, select, [contenteditable]')) return;
    view.showAll();
  });

  const legend = find<HTMLElement>('#legend');
  const key = find<HTMLElement>('#key');
  const open = (on: boolean) => {
    legend.hidden = !on;
    key.setAttribute('aria-expanded', String(on));
  };
  key.onclick = () => {
    open(Boolean(legend.hidden));
    remember('legend', legend.hidden ? 'closed' : 'open');
  };
  open((remembered('legend') ?? (innerWidth >= 760 && innerHeight >= 600 ? 'open' : 'closed')) === 'open');

  const free = find<HTMLElement>('#free');
  const picture = find<HTMLElement>('#picture');
  const cover = () => view.cover({ top, right: picture.clientWidth - free.offsetWidth, bottom: picture.clientHeight - free.offsetHeight });
  const covering = new ResizeObserver(cover);
  for (const part of [picture, free]) covering.observe(part);
  cover();
}
