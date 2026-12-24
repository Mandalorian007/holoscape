import type { Atlas } from '../atlas/types.ts';
import { domainOf, range } from './grid.ts';
import { look } from './labels.ts';
import { open, type Lock } from './lock.ts';
import { Streets, eachLane, corners } from './routing.ts';
import { LANE, SLAB, islandsOf } from './world.ts';

export interface Metrics {
  /** Places where two bridges cross. */
  crossings: number;
  bends: number;
  /** Bridges that run on another bridge's lane somewhere. */
  shared: number;
  /** Total bridge length ÷ the shortest it could be without obstacles. */
  lengthRatio: number;
  /** Share of links between islands that point up the terraces. */
  upward: number;
  /** Width ÷ height of the whole picture. */
  aspect: number;
  /** Share of plots in use inside the map's bounds. */
  plotsUsed: number;
}

/** Measures a finished layout. Time is left to the caller, because this is pure. */
export function metrics(atlas: Atlas, lock: Lock): Metrics {
  const state = open(lock);
  const streets = new Streets(state);
  const lanes = new Map<number, { on: [number, number]; bend: boolean }>();
  const paths = atlas.links.flatMap((link) => {
    const route = state.routes.get(link.key);
    const path = route && streets.trace(link, route);
    return path ? [path] : [];
  });
  let [bends, length, straight] = [0, 0, 0];
  for (const path of paths) {
    const turns = new Set(corners(path, streets.width).slice(1, -1));
    bends += turns.size;
    length += path.length - 1;
    const [a, b] = [path[0]!, path.at(-1)!];
    straight += Math.max(1, Math.abs(streets.x(a) - streets.x(b)) + Math.abs(streets.y(a) - streets.y(b)));
    eachLane(path, streets.width, (cell, axis) => {
      const lane = lanes.get(cell) ?? { on: [0, 0], bend: false };
      lane.on[axis]++;
      lane.bend ||= turns.has(cell);
      lanes.set(cell, lane);
    });
  }
  const shares = (path: number[]) => {
    let shared = false;
    eachLane(path, streets.width, (cell, axis) => (shared ||= lanes.get(cell)!.on[axis] > 1));
    return shared;
  };

  const rowOf = (key: string) => state.plots.get(domainOf(key))?.row ?? 0;
  const between = atlas.links.filter((l) => domainOf(l.from) !== domainOf(l.to));
  const points = islandsOf(state, streets.rows).flatMap(({ x, y, z, w, d }) =>
    [-1, 1].flatMap((side) => [look([x + (side * w) / 2, y - SLAB, z + d / 2]), look([x + (side * w) / 2, y, z - d / 2])]),
  );
  const span = (of: number[]) => {
    const [low, high] = range(of);
    return of.length ? high - low : 0;
  };
  const plots = [...state.plots.values()];
  return {
    crossings: [...lanes.values()].filter(({ on, bend }) => on[0] && on[1] && !bend).length,
    bends,
    shared: paths.filter(shares).length,
    lengthRatio: straight ? length / straight : 1,
    upward: between.length ? between.filter((l) => rowOf(l.to) < rowOf(l.from)).length / between.length : 0,
    aspect: Math.max(LANE, span(points.map((p) => p[0]))) / Math.max(LANE, span(points.map((p) => p[1]))),
    plotsUsed: plots.length / ((span(plots.map((p) => p.row)) + 1) * (span(plots.map((p) => p.col)) + 1)),
  };
}
