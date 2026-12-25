import { describe, expect, test } from 'vitest';
import type { Atlas } from '../atlas/types.ts';
import { broken, covered, moved } from './checks.ts';
import { formatLock, layout, metrics, parseLock, tidyBridges, type Lock, type Metrics } from './index.ts';
import { Dice, EMPTY, NAMES, edit, link, load, randomAtlas, without } from './testing.ts';

const text = (atlas: Atlas, lock?: Lock) => formatLock(layout(atlas, lock).lock);

describe.each(NAMES)('%s', (name) => {
  const atlas = load(name);
  const fresh = layout(atlas);

  test('keeps every rule', () => {
    expect(broken(atlas, fresh.scene)).toEqual([]);
    expect(covered(atlas, fresh.scene)).toEqual([]);
  });

  test('gives the same bytes every time, and changes nothing when nothing changed', () => {
    expect(text(atlas)).toBe(formatLock(fresh.lock));
    expect(text(atlas, fresh.lock)).toBe(formatLock(fresh.lock));
    expect(layout(atlas, parseLock(formatLock(fresh.lock))).scene).toEqual(fresh.scene);
  });

  test('puts each thing back where it was', () => {
    const everything = [...atlas.domains.flatMap((d) => [d.id, ...d.items.map((i) => i.key)]), ...atlas.outside.map((o) => o.key), ...atlas.links.map((l) => l.key)];
    for (const key of everything) {
      const less = layout(without(atlas, (k) => k === key || k.startsWith(`${key}.`)), fresh.lock);
      expect(moved(fresh.lock, layout(atlas, less.lock).lock, atlas), key).toEqual([]);
    }
  });

  test('tidying the bridges moves no island or item', () => {
    const { lock, scene } = tidyBridges(atlas, fresh.lock);
    expect([lock.plots, lock.items, lock.rows]).toEqual([fresh.lock.plots, fresh.lock.items, fresh.lock.rows]);
    expect(broken(atlas, scene)).toEqual([]);
  });
});

test('the food app reads from the browser down to outside services', () => {
  const { lock } = layout(load('food-delivery'));
  const row = (id: string) => lock.plots[id]!.row;
  expect(row('web')).toBeLessThan(row('gateway'));
  for (const id of ['places', 'orders', 'delivery', 'payments']) {
    expect(row(id)).toBeGreaterThan(row('gateway'));
    expect(row(id)).toBeLessThan(row('outside.stripe'));
  }
});

describe('long runs of random edits', () => {
  const starts: [string, () => Atlas, number][] = [
    ...NAMES.map((name, i): [string, () => Atlas, number] => [name, () => load(name), i + 1]),
    ...[11, 12, 13, 14, 15, 16].map((seed): [string, () => Atlas, number] => [`random system ${seed}`, () => randomAtlas(new Dice(seed), 40), seed]),
    ['nothing at all', () => EMPTY, 99],
  ];
  test.each(starts)('%s', { timeout: 120_000 }, (_, start, seed) => {
    const dice = new Dice(seed);
    let atlas = start();
    let { lock, scene } = layout(atlas);
    expect(broken(atlas, scene)).toEqual([]);
    for (let step = 0; step < 150; step++) {
      const next = edit(atlas, dice);
      const after = layout(next, lock);
      const at = `step ${step}`;
      expect(moved(lock, after.lock, next), at).toEqual([]);
      expect(broken(next, after.scene), at).toEqual([]);
      expect(covered(next, after.scene), at).toEqual([]);
      const saved = formatLock(after.lock);
      expect(text(next, lock), at).toBe(saved);
      expect(text(next, parseLock(saved)), at).toBe(saved);
      // Undoing the step puts back whatever it removed.
      expect(moved(lock, layout(atlas, after.lock).lock, atlas), at).toEqual([]);
      [atlas, lock] = [next, after.lock];
    }
  });
});

test.each([[2.2, 1.6, 3], [0.8, 0.6, 1.1]])('a big map made for a screen of shape %d fits it', (shape, least, most) => {
  const atlas = load('business-system');
  const { aspect } = metrics(atlas, layout(atlas, undefined, shape).lock);
  expect(aspect).toBeGreaterThan(least);
  expect(aspect).toBeLessThan(most);
});

describe.each([[2.2, 1.3, 3.4], [0.8, 0.5, 1.3]])('domains without links on a screen of shape %d', (shape, least, most) => {
  const domains = Array.from({ length: 13 }, (_, i) => {
    const id = `d${i}`;
    return { id, items: Array.from({ length: 1 + (i % 4) * 2 }, (_, n) => ({ key: `${id}.p${n}`, domain: id, id: `p${n}`, kind: 'rules' as const, paths: [] })) };
  });
  const atlas = (n: number): Atlas => ({ domains: domains.slice(0, n), outside: [], links: [] });

  test('fill it, laid out at once', () => {
    const { aspect } = metrics(atlas(13), layout(atlas(13), undefined, shape).lock);
    expect(aspect).toBeGreaterThan(least);
    expect(aspect).toBeLessThan(most);
  });

  test('fill it, added one by one', () => {
    let lock: Lock | undefined;
    for (let n = 1; n <= 13; n++) ({ lock } = layout(atlas(n), lock, shape));
    const { aspect } = metrics(atlas(13), lock!);
    expect(aspect).toBeGreaterThan(least);
    expect(aspect).toBeLessThan(most);
  });
});

describe('damaged locks', () => {
  const atlas = load('food-delivery');
  const good = layout(atlas).lock;

  test.each([
    null, undefined, 7, 'x', [], {}, { plots: null }, { plots: [], items: 3, routes: 'x', rows: { a: 1 } },
    { ...good, rows: {} }, { ...good, plots: {} }, { ...good, items: {} }, { ...good, routes: {} }, { ...good, gone: undefined },
    { ...good, plots: { ...good.plots, web: { row: 1e9, col: NaN, color: -1 } } },
    { ...good, plots: { ...good.plots, web: good.plots.gateway } },
    { ...good, items: { ...good.items, 'web.cart': good.items['web.browse'] } },
    { ...good, items: { ...good.items, 'web.cart': { plot: 'nowhere', slot: 0 } } },
  ])('does not throw on %#', (lock) => {
    expect(broken(atlas, layout(atlas, lock as unknown as Lock).scene)).toEqual([]);
  });

  test('survives random damage to its text', { timeout: 60_000 }, () => {
    const dice = new Dice(5);
    const whole = formatLock(good);
    for (let i = 0; i < 120; i++) {
      const lines = whole.split('\n');
      for (let n = 1 + dice.below(6); n > 0; n--) {
        const at = dice.below(lines.length);
        const how = dice.below(4);
        if (how === 0) lines.splice(at, 1);
        else if (how === 1) lines.splice(at, 0, '<<<<<<< ours', lines[dice.below(lines.length)]!, '=======');
        else if (how === 2) lines[at] = lines[at]!.replace(/\d+/, String(dice.below(40) - 10));
        else lines[at] = lines[at]!.slice(0, dice.below(lines[at]!.length + 1));
      }
      const { scene, lock } = layout(atlas, parseLock(lines.join('\n')));
      expect(broken(atlas, scene), `damage ${i}`).toEqual([]);
      expect(text(atlas, lock), `damage ${i}`).toBe(formatLock(lock));
    }
  });

  test('keeps what a lost line does not touch', () => {
    const lines = formatLock(good).split('\n').filter((l) => !l.startsWith('plot delivery'));
    const { lock } = layout(atlas, parseLock(lines.join('\n')));
    const { delivery: _, ...others } = good.plots;
    expect(lock.plots).toMatchObject(others);
  });
});

test('branches that touch different domains merge line by line', () => {
  const atlas = load('food-delivery');
  const grow = (from: Atlas, domain: string): Atlas => {
    const next = structuredClone(from);
    next.domains.find((d) => d.id === domain)!.items.push({ key: `${domain}.extra`, domain, id: 'extra', kind: 'api', paths: [] });
    next.links.push(link(`${domain}.extra`, next.domains.find((d) => d.id === domain)!.items[0]!.key));
    return next;
  };
  const base = layout(atlas).lock;
  const ours = layout(grow(atlas, 'web'), base).lock;
  const theirs = layout(grow(atlas, 'payments'), base).lock;
  const union = [...new Set([...formatLock(ours).split('\n'), ...formatLock(theirs).split('\n')])].join('\n');
  const both = grow(grow(atlas, 'web'), 'payments');
  const merged = layout(both, parseLock(union));
  expect(moved(ours, merged.lock, both)).toEqual([]);
  expect(moved(theirs, merged.lock, both)).toEqual([]);
  expect(broken(both, merged.scene)).toEqual([]);
});

/** A little above what each atlas measures today. Lower them when the layout improves. */
const LIMITS: Record<(typeof NAMES)[number], Partial<Metrics> & { ms: number }> = {
  'personal-site': { crossings: 0, bends: 8, shared: 0, lengthRatio: 1.1, upward: 0, ms: 500 },
  'food-delivery': { crossings: 2, bends: 36, shared: 0, lengthRatio: 1.1, upward: 0, ms: 1000 },
  'business-system': { crossings: 80, bends: 150, shared: 0, lengthRatio: 1.1, upward: 0.06, ms: 3000 },
};

test.each(NAMES)('%s stays within its limits', (name) => {
  const atlas = load(name);
  const { ms, ...limits } = LIMITS[name];
  const start = performance.now();
  const { lock } = layout(atlas);
  expect(performance.now() - start).toBeLessThan(ms);
  const found = metrics(atlas, lock);
  for (const [key, most] of Object.entries(limits)) expect(found[key as keyof Metrics], key).toBeLessThanOrEqual(most);
  expect(found.aspect).toBeGreaterThan(0.6);
  expect(found.aspect).toBeLessThan(1.7);
});
