import type { View } from '../../view/index.ts';

/** Where the choice to show or hide the legend is kept, for both the replay and Live. */
const STORE = 'holoscape.legend';

const find = <T extends Element>(selector: string) => document.querySelector(selector) as T;

/**
 * The bar beside the map, with the legend and room for more, and what it takes to keep the whole map clear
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
    remember(legend.hidden ? 'closed' : 'open');
  };
  open((remembered() ?? (innerWidth >= 760 && innerHeight >= 600 ? 'open' : 'closed')) === 'open');

  const free = find<HTMLElement>('#free');
  const picture = find<HTMLElement>('#picture');
  const cover = () => view.cover({ top, right: picture.clientWidth - free.offsetWidth, bottom: picture.clientHeight - free.offsetHeight });
  const covering = new ResizeObserver(cover);
  for (const part of [picture, free]) covering.observe(part);
  cover();
}

// A browser can refuse to store anything. The legend then starts the same way every time.
function remembered(): string | null {
  try {
    return localStorage.getItem(STORE);
  } catch {
    return null;
  }
}

function remember(choice: string): void {
  try {
    localStorage.setItem(STORE, choice);
  } catch {}
}
