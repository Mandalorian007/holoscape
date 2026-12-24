import type { Atlas } from '../atlas/types.ts';
import { domainOf } from './grid.ts';
import { itemBoxes, labelBox, nameBoxes, overlaps } from './labels.ts';
import type { Lock } from './lock.ts';
import type { Point, Scene } from './types.ts';
import { ITEM, NAME, nameWidth } from './world.ts';

/** The rules every layout must keep, checked on the finished scene. Each function lists what is broken. */

type Area = { x: number; z: number; w: number; d: number };
const HAIR = 1e-6;
const meet = (a: Area, b: Area) =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 - HAIR && Math.abs(a.z - b.z) < (a.d + b.d) / 2 - HAIR;

const pairs = <T>(all: T[]): [T, T][] => all.flatMap((a, i) => all.slice(i + 1).map((b): [T, T] => [a, b]));
const runs = (points: Point[]): [Point, Point][] => points.slice(1).map((b, i) => [points[i]!, b]);
const under = ([a, b]: [Point, Point]): Area => ({
  x: (a[0] + b[0]) / 2,
  z: (a[2] + b[2]) / 2,
  w: Math.abs(a[0] - b[0]) + 0.038,
  d: Math.abs(a[2] - b[2]) + 0.038,
});

export function broken(atlas: Atlas, scene: Scene): string[] {
  const { islands, items, bridges } = scene;
  const wrong: string[] = [];
  const links = new Map(atlas.links.map((l) => [l.key, l]));
  const blocks = items.map((i) => ({ ...i, w: ITEM.w, d: ITEM.d }));
  const island = new Map(islands.map((i) => [i.id, i]));

  const expected = [...atlas.domains.flatMap((d) => d.items), ...atlas.outside].map((i) => i.key);
  if (expected.sort().join() !== items.map((i) => i.key).sort().join()) wrong.push('items do not match the atlas');
  if (bridges.length !== links.size) wrong.push(`${links.size - bridges.length} bridges missing`);

  for (const [a, b] of pairs(islands)) if (meet(a, b)) wrong.push(`${a.id} overlaps ${b.id}`);
  for (const [a, b] of pairs(blocks)) if (meet(a, b)) wrong.push(`${a.key} overlaps ${b.key}`);
  for (const b of blocks) {
    const home = island.get(b.island)!;
    const inside = Math.abs(b.x - home.x) + b.w / 2 < home.w / 2 && Math.abs(b.z - home.z) + b.d / 2 < home.d / 2;
    if (!inside || Math.abs(b.y - home.y) > HAIR) wrong.push(`${b.key} is not on ${b.island}`);
  }

  for (const { key, points } of bridges) {
    const { from, to } = links.get(key)!;
    const homes = [from, to].map((k) => items.find((i) => i.key === k)!.island);
    for (const run of runs(points)) {
      const area = under(run);
      if ([0, 1, 2].filter((k) => Math.abs(run[0][k]! - run[1][k]!) > HAIR).length !== 1) wrong.push(`${key} has a slanted run`);
      for (const i of islands) if (!homes.includes(i.id) && meet(area, i)) wrong.push(`${key} runs over ${i.id}`);
      for (const b of blocks) if (b.key !== from && b.key !== to && meet(area, b)) wrong.push(`${key} runs through ${b.key}`);
      for (const i of islands) {
        const width = nameWidth(i.id, i.w);
        const name = { x: i.x + i.w / 2 - NAME.inset - width / 2, z: i.z + i.d / 2, w: width, d: 0.02 };
        if (width && meet(area, name)) wrong.push(`${key} covers the name of ${i.id}`);
      }
    }
  }
  for (const i of islands) {
    const inFront = items.filter((b) => b.z > i.z + i.d / 2).flatMap(itemBoxes);
    if (nameBoxes(i).some((n) => inFront.some((b) => overlaps(n, b)))) wrong.push(`something tall hides the name of ${i.id}`);
  }
  return wrong;
}

/** Labels that cover a name, an item or each other. */
export function covered(atlas: Atlas, { islands, items, bridges }: Scene): string[] {
  const text = new Map(atlas.links.map((l) => [l.key, l.label]));
  const labels = bridges.filter((b) => b.label).map((b) => ({ key: b.key, box: labelBox(text.get(b.key)!, b.label!) }));
  const fixed = [...islands.flatMap(nameBoxes), ...items.flatMap(itemBoxes)];
  return [
    ...labels.filter((l) => fixed.some((f) => overlaps(l.box, f))).map((l) => l.key),
    ...pairs(labels).filter(([a, b]) => overlaps(a.box, b.box)).map(([a, b]) => `${a.key} and ${b.key}`),
  ];
}

/** Whatever is in both atlases but not where it was. */
export function moved(before: Lock, after: Lock, atlas: Atlas): string[] {
  const wrong: string[] = [];
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const domains = new Set([...atlas.domains.map((d) => d.id), ...atlas.outside.map((o) => o.key)]);
  const inUse = new Set(Object.values(after.items).map((i) => i.plot));
  for (const [id, plot] of Object.entries(before.plots)) {
    const needed = id.includes('#') ? inUse.has(id) : domains.has(domainOf(id));
    if (needed && !same(plot, after.plots[id])) wrong.push(`island ${id}`);
  }
  for (const [id, row] of Object.entries(before.rows)) if (!same(row, after.rows[id])) wrong.push(`row ${id}`);
  for (const { key } of atlas.domains.flatMap((d) => d.items)) {
    if (Object.hasOwn(before.items, key) && !same(before.items[key], after.items[key])) wrong.push(`item ${key}`);
  }
  for (const { key } of atlas.links) {
    if (Object.hasOwn(before.routes, key) && !same(before.routes[key]!.points, after.routes[key]?.points)) wrong.push(`bridge ${key}`);
  }
  return wrong;
}
