import type { Atlas } from '../atlas/types.ts';
import type { Rows } from './grid.ts';
import type { State } from './lock.ts';
import type { PlacedBridge, PlacedIsland, PlacedItem, Point } from './types.ts';
import { ITEM, LANE, NAME, SLAB, nameWidth, placeOnMap } from './world.ts';

/** The locked camera, as in the film. */
export const YAW = -0.2;
export const PITCH = 0.72;
/** Room for the machinery on top of an item. */
const MACHINE = 0.5;
/** A label at the size the film shows it. */
const LABEL = { perLetter: 0.08, padding: 0.14, h: 0.21 };
/** Costs more than anything else about a spot. */
const COVERED = 1000;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where a point lands in the picture, ignoring perspective. */
export function look([x, y, z]: Point): [right: number, up: number] {
  const [sin, cos] = [Math.sin(YAW), Math.cos(YAW)];
  return [x * cos - z * sin, y * Math.cos(PITCH) - Math.sin(PITCH) * (x * sin + z * cos)];
}

export const overlaps = (a: Box, b: Box) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;

/** An upright face as boxes. Sideways lines climb in the picture, so a wide face becomes several. */
function face(x: number, z: number, w: number, low: number, high: number, parts: number): Box[] {
  return Array.from({ length: parts }, (_, i) => {
    const at = x + ((i + 0.5) / parts - 0.5) * w;
    const [[right, bottom], [, up]] = [look([at, low, z]), look([at, high, z])];
    return { x: right, y: (bottom + up) / 2, w: w / parts, h: up - bottom + 0.02 };
  });
}

export function nameBoxes({ id, x, y, z, w, d }: PlacedIsland): Box[] {
  const width = nameWidth(id, w);
  if (!width) return [];
  const [center, line] = [x + w / 2 - NAME.inset - width / 2, y - SLAB / 2];
  return face(center, z + d / 2, width, line - NAME.size / 2, line + NAME.size / 2, 6);
}

export function itemBoxes({ x, y, z }: PlacedItem): Box[] {
  return [...face(x, z + ITEM.d / 2, ITEM.w, y, y + ITEM.h, 3), ...face(x, z, ITEM.w * 0.8, y + ITEM.h, y + ITEM.h + MACHINE, 2)];
}

export function labelBox(text: string, at: Point): Box {
  const [x, y] = look(at);
  return { x, y, w: text.length * LABEL.perLetter + LABEL.padding, h: LABEL.h };
}

/** Finds each label a clear spot on or beside its bridge, near the middle. A spot that is still clear is kept. */
export function placeLabels(state: State, atlas: Atlas, rows: Rows, islands: PlacedIsland[], items: PlacedItem[], bridges: PlacedBridge[]): void {
  const taken = [...islands.flatMap(nameBoxes), ...items.flatMap(itemBoxes)];
  const dots = bridges.map((b) => ({ key: b.key, at: samples(b.points).map(look) }));
  const labelled = atlas.links.filter((l) => l.label && state.routes.has(l.key));

  for (const { key } of atlas.links.filter((l) => !l.label)) delete state.routes.get(key)?.label;
  const waiting = labelled.filter(({ key, label }) => {
    const route = state.routes.get(key)!;
    if (!route.label || !state.rows.has(route.label[0])) return true;
    const box = labelBox(label!, placeOnMap(rows, route.label));
    if (taken.some((t) => overlaps(t, box))) return true;
    taken.push(box);
    return false;
  });

  for (const { key, label } of waiting) {
    const route = state.routes.get(key)!;
    const half = Math.ceil((label!.length * LABEL.perLetter + LABEL.padding) / 2 / LANE);
    const path = lanes(rows, route.points);
    let least = Infinity;
    let best: Box | undefined;
    const consider = (offsets: [number, number][]) => {
      path.forEach(([x, y], i) => {
        for (const [dx, dy] of offsets) {
          const cell = rows.cell(x + dx, y + dy);
          const at = placeOnMap(rows, cell);
          const box = labelBox(label!, at);
          const cost =
            COVERED * taken.filter((t) => overlaps(t, box)).length +
            12 * strangers(key, box) +
            (dx || dy ? 5 + Math.abs(dy) : 0) +
            (islands.some((island) => covers(island, at, box.w)) ? 10 : 0) +
            Math.abs(i - path.length / 2) * 0.5;
          if (cost < least) [least, best, route.label] = [cost, box, cell];
        }
      });
    };
    consider([[0, 0], [half + 1, 0], [-half - 1, 0], [0, 2], [0, -2]]);
    // A short bridge on a full island has nothing clear beside it, so look farther out.
    for (let far = 4; least >= COVERED && far <= 24; far += 2) consider([-half - 1, 0, half + 1].flatMap((dx) => [[dx, far], [dx, -far]]));
    if (best) taken.push(best);
  }

  function strangers(key: string, box: Box): number {
    return dots.filter((d) => d.key !== key && d.at.some(([x, y]) => overlaps(box, { x, y, w: 0.1, h: 0.1 }))).length;
  }
}

/** A label over an island, or its front face, seems to belong to that island. */
const covers = (island: PlacedIsland, [x, , z]: Point, width: number) =>
  Math.abs(x - island.x) < (island.w + width) / 2 && z > island.z - island.d / 2 && z < island.z + island.d / 2 + SLAB;

/** Every lane a route passes, as (x, y). */
function lanes(rows: Rows, points: [number, number, number][]): [number, number][] {
  const out: [number, number][] = [];
  points.forEach((p, i) => {
    const [x, y] = [p[2], rows.y(p)];
    const [px, py] = out.at(-1) ?? [x, y];
    const n = i ? Math.abs(x - px) + Math.abs(y - py) : 1;
    for (let k = i ? 1 : 0; k <= (i ? n : 0); k++) out.push([px + ((x - px) * k) / n, py + ((y - py) * k) / n]);
  });
  return out;
}

function samples(points: Point[]): Point[] {
  return points.flatMap((b, i) => {
    const a = points[i - 1];
    if (!a) return [b];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / LANE));
    return Array.from({ length: n }, (_, k) => a.map((v, axis) => v + ((b[axis]! - v) * (k + 1)) / n) as Point);
  });
}
