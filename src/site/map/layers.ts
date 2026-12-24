import { remember, remembered } from './store.ts';

/** What the map shows: its history, with a timeline, and the work going on now. At least one is on. */
export interface Layers {
  history: boolean;
  live: boolean;
}
export type Layer = keyof Layers;

const STORE = 'layers';

/** `history,live`, `history` or `live`. Anything else is both. */
export function layersIn(words: string | null): Layers {
  const on = (words ?? '').split(',');
  const [history, live] = [on.includes('history'), on.includes('live')];
  return history || live ? { history, live } : { history: true, live: true };
}

/** Switches one layer. The map is never left empty: when the last one goes off, the other comes on. */
export function toggled(layers: Layers, which: Layer): Layers {
  const next = { ...layers, [which]: !layers[which] };
  return next.history || next.live ? next : { history: which !== 'history', live: which !== 'live' };
}

/** The choice of this browser, the same in the library and on every map. */
export const layersKept = (): Layers => layersIn(remembered(STORE));

/** Makes a button of each element with `data-layer` below this one. */
export function layerButtons(within: Element, start: Layers, onChange: (layers: Layers) => void): void {
  let layers = start;
  const buttons = [...within.querySelectorAll<HTMLElement>('[data-layer]')];
  const draw = () => {
    for (const button of buttons) button.setAttribute('aria-pressed', String(layers[button.dataset['layer'] as Layer]));
  };
  for (const button of buttons) {
    button.onclick = () => {
      layers = toggled(layers, button.dataset['layer'] as Layer);
      remember(STORE, (['history', 'live'] as const).filter((l) => layers[l]).join());
      draw();
      onChange(layers);
    };
  }
  draw();
}
