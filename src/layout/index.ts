import type { Atlas } from '../atlas/types.ts';
import { placeLabels } from './labels.ts';
import { close, open, type Lock, type State } from './lock.ts';
import { forget, place } from './placement.ts';
import { route } from './routing.ts';
import type { LayoutResult, Point } from './types.ts';
import { bridgePoints, causewaysOf, islandsOf, itemsOf, placeOnMap } from './world.ts';

export { formatLock, parseLock, type Lock } from './lock.ts';
export { metrics, type Metrics } from './metrics.ts';

/**
 * Keeps every valid place in the lock and adds what is missing. Laying out without a lock is a full tidy,
 * which aims for `shape`, the width ÷ height of the screen it is for.
 */
export const layout = (atlas: Atlas, previous?: Lock, shape?: number): LayoutResult<Lock> => {
  const state = open(previous);
  place(state, atlas, shape);
  return finish(state, atlas);
};

/** Lays every bridge again and moves nothing else. */
export function tidyBridges(atlas: Atlas, lock: Lock): LayoutResult<Lock> {
  const state = open(lock);
  place(state, atlas);
  state.routes.clear();
  state.gone.routes.clear();
  return finish(state, atlas);
}

function finish(state: State, atlas: Atlas): LayoutResult<Lock> {
  const streets = route(state, atlas);
  forget(state);
  const { rows } = streets;
  const islands = islandsOf(state, rows);
  const items = itemsOf(state, rows, atlas);
  const at = new Map(items.map((i) => [i.key, i]));
  const bridges = atlas.links.flatMap((link) => {
    const found = state.routes.get(link.key);
    if (!found) return [];
    return [{ key: link.key, points: bridgePoints(rows, found.points, at.get(link.from)!, at.get(link.to)!) }];
  });
  placeLabels(state, atlas, rows, islands, items, bridges);
  const label = (key: string): { label?: Point } => {
    const cell = state.routes.get(key)!.label;
    return cell ? { label: placeOnMap(rows, cell) } : {};
  };
  return {
    scene: { islands, items, bridges: bridges.map((b) => ({ ...b, ...label(b.key) })), causeways: causewaysOf(state, streets, islands) },
    lock: close(state),
  };
}
