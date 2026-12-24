import { expect, test } from 'vitest';
import { parseAtlas } from '../atlas/parse.ts';
import type { PlacedIsland, Scene } from '../layout/types.ts';
import { displayName } from '../atlas/names.ts';
import { Stage, connectedTo } from './stage.ts';
import { film } from './theme.ts';

const FRAME = 1 / 60;

const island = (id: string, x: number, more: Partial<PlacedIsland> = {}): PlacedIsland => {
  const [domain, part] = id.split('#') as [string, string?];
  return { id, domain, part: Number(part ?? 1), x, y: 0, z: 0, w: 3, d: 1.3, color: 0, ...more };
};

/** `shop` and `bank`, joined by one bridge. */
const text = 'shop\n  api cart\n  db stock\nbank\n  api pay\n\nshop.cart -> bank.pay "total"\n';
const scene: Scene = {
  islands: [island('shop', 0), island('bank', 5)],
  items: [
    { key: 'shop.cart', island: 'shop', x: -1, y: 0, z: 0 },
    { key: 'shop.stock', island: 'shop', x: 0, y: 0, z: 0 },
    { key: 'bank.pay', island: 'bank', x: 5, y: 0, z: 0 },
  ],
  bridges: [{ key: 'shop.cart->bank.pay', points: [[-1, 0, 0.3], [-1, 0, 1], [5, 0, 1], [5, 0, 0.3]] }],
  causeways: [],
};
const { atlas } = parseAtlas(text);
const bridgeKey = atlas.links[0]!.key;
scene.bridges[0]!.key = bridgeKey;

function settledStage(): Stage {
  const stage = new Stage();
  stage.set(atlas, scene, film.motion);
  stage.finish(film);
  return stage;
}

function run(stage: Stage, each: () => void = () => {}): void {
  for (let i = 0; stage.step(FRAME, film); i++) {
    each();
    if (i > 3000) throw new Error('never settles');
  }
}

test('islands arrive first, then items, then bridges', () => {
  const stage = new Stage();
  stage.set(atlas, scene, film.motion);
  run(stage, () => {
    const p = (key: string) => stage.items.get(key)!.p;
    if (p('shop.cart') > 0) expect(stage.islands.get('shop')!.p).toBe(1);
    if (stage.bridges.get(bridgeKey)!.p > 0) expect([p('shop.cart'), p('bank.pay')]).toEqual([1, 1]);
  });
  expect(stage.bridges.get(bridgeKey)!.p).toBe(1);
});

test('the same scene again moves nothing', () => {
  const stage = settledStage();
  stage.set(atlas, structuredClone(scene), film.motion);
  expect(stage.step(FRAME, film)).toBe(false);
});

test('a removed domain leaves in reverse: bridge, item, island', () => {
  const stage = settledStage();
  stage.set(parseAtlas('shop\n  api cart\n  db stock\n').atlas, {
    ...scene,
    islands: scene.islands.slice(0, 1),
    items: scene.items.slice(0, 2),
    bridges: [],
  }, film.motion);
  run(stage, () => {
    if (stage.bridges.has(bridgeKey)) expect(stage.items.get('bank.pay')!.p).toBe(1);
    if (stage.items.has('bank.pay')) expect(stage.islands.get('bank')!.p).toBe(1);
  });
  expect([...stage.islands.keys()]).toEqual(['shop']);
  expect(stage.items.size).toBe(2);
});

test('bringing a leaving item back continues from where it was', () => {
  const stage = settledStage();
  stage.set(atlas, { ...scene, items: scene.items.filter((i) => i.key !== 'shop.stock') }, film.motion);
  for (let i = 0; i < 5; i++) stage.step(FRAME, film);
  const half = stage.items.get('shop.stock')!.p;
  expect(half).toBeGreaterThan(0);
  expect(half).toBeLessThan(1);
  stage.set(atlas, scene, film.motion);
  expect(stage.items.get('shop.stock')!.p).toBe(half);
  stage.step(FRAME, film);
  expect(stage.items.get('shop.stock')!.p).toBeGreaterThan(half);
});

test('an item changes kind only while it is out of sight', () => {
  const stage = settledStage();
  const item = stage.items.get('shop.stock')!;
  stage.set(parseAtlas(text.replace('db stock', 'job stock')).atlas, scene, film.motion);
  let changedAt: number | null = null;
  run(stage, () => {
    if (item.kind === 'job') changedAt ??= item.p;
  });
  expect(changedAt).toBe(0);
  expect(item.p).toBe(1);
});

test('a bridge is gone before its item moves, and returns on the new route', () => {
  const stage = settledStage();
  const next = structuredClone(scene);
  next.items[0]!.x = 1;
  next.bridges[0]!.points = [[1, 0, 0.3], [1, 0, 1], [5, 0, 1], [5, 0, 0.3]];
  stage.set(atlas, next, film.motion);
  const [item, bridge] = [stage.items.get('shop.cart')!, stage.bridges.get(bridgeKey)!];
  run(stage, () => {
    if (bridge.p > 0) expect([-1, 1]).toContain(item.at[0]);
  });
  expect(item.at[0]).toBe(1);
  expect(bridge.route.points).toEqual(next.bridges[0]!.points);
  expect(bridge.p).toBe(1);
});

test('an island that grows backward keeps its front edge and its items still', () => {
  const stage = settledStage();
  const next = structuredClone(scene);
  Object.assign(next.islands[0]!, { z: -0.55, d: 2.4 });
  stage.set(atlas, next, film.motion);
  const shop = stage.islands.get('shop')!;
  let between = 0;
  run(stage, () => {
    expect(shop.at[2]! + shop.at[4]! / 2).toBeCloseTo(0.65, 2);
    expect(stage.items.get('shop.stock')!.at).toEqual([0, 0, 0]);
    if (shop.at[4]! > 1.4 && shop.at[4]! < 2.3) between++;
  });
  expect(shop.at[4]).toBe(2.4);
  expect(between).toBeGreaterThan(5);
});

test('a causeway waits for its annex, and the annex waits for it when leaving', () => {
  const stage = settledStage();
  const wide: Scene = {
    ...scene,
    islands: [...scene.islands, island('shop#2', -5, { part: 2 })],
    causeways: [{ key: 'shop#2', points: [[-1.5, 0, 0], [-3.5, 0, 0]] }],
  };
  stage.set(atlas, wide, film.motion);
  run(stage, () => {
    if (stage.causeways.get('shop#2')!.p > 0) expect(stage.islands.get('shop#2')!.p).toBe(1);
  });
  expect(stage.causeways.get('shop#2')!.p).toBe(1);
  stage.set(atlas, scene, film.motion);
  run(stage, () => {
    if (stage.causeways.has('shop#2')) expect(stage.islands.get('shop#2')!.p).toBe(1);
  });
  expect(stage.islands.has('shop#2')).toBe(false);
});

test('bridges between islands step back in a crowd, unless in focus', () => {
  const pairs = Array.from({ length: 70 }, (_, i) => i);
  const crowd = parseAtlas(
    `shop\n${pairs.map((i) => `  api a${i}\n`).join('')}bank\n${pairs.map((i) => `  api b${i}\n`).join('')}\n${pairs
      .map((i) => `shop.a${i} -> bank.b${i}\n`)
      .join('')}`,
  ).atlas;
  const stage = new Stage();
  stage.set(crowd, {
    ...scene,
    items: pairs.flatMap((i) => [
      { key: `shop.a${i}`, island: 'shop', x: i, y: 0, z: 0 },
      { key: `bank.b${i}`, island: 'bank', x: i, y: 0, z: 5 },
    ]),
    bridges: crowd.links.map((l) => ({ key: l.key, points: scene.bridges[0]!.points })),
  }, film.motion);
  stage.finish(film);
  const lights = () => crowd.links.slice(0, 2).map((l) => +stage.bridges.get(l.key)!.light.toFixed(6));
  expect(lights()).toEqual([film.bridge.crowded, film.bridge.crowded]);
  stage.focus(new Set([crowd.links[0]!.key]));
  stage.finish(film);
  expect(lights()).toEqual([1, film.dim]);
});

test('focus reaches direct connections only, and any part of a domain means all of it', () => {
  const annexed: Scene = {
    ...scene,
    islands: [...scene.islands, island('shop#2', -5)],
    items: scene.items.map((i) => (i.key === 'shop.cart' ? { ...i, island: 'shop#2' } : i)),
  };
  expect(connectedTo(atlas, scene, 'shop.stock')).toEqual(new Set(['shop.stock', 'shop']));
  expect(connectedTo(atlas, annexed, 'shop#2')).toEqual(connectedTo(atlas, annexed, 'shop'));
  expect(connectedTo(atlas, annexed, 'shop')).toEqual(
    new Set(['shop', 'shop#2', 'shop.cart', 'shop.stock', bridgeKey, 'bank.pay', 'bank']),
  );
});

test('work makes an item glow, and nothing moves or is rebuilt', () => {
  const stage = settledStage();
  const { version } = stage;
  const heat = () => +stage.items.get('shop.cart')!.heat.toFixed(3);
  const places = () => [...stage.items.values()].map(({ at, p }) => [...at, p]);
  const before = places();
  stage.set(atlas, scene, film.motion, new Map([['shop.cart', 0.8]]));
  stage.step(FRAME, film);
  expect(heat()).toBeGreaterThan(0);
  expect(heat()).toBeLessThan(0.8);
  run(stage);
  expect(heat()).toBe(0.8);
  expect(stage.items.get('shop.stock')!.heat).toBe(0);
  stage.set(atlas, scene, film.motion);
  run(stage);
  expect(heat()).toBe(0);
  expect(places()).toEqual(before);
  expect(stage.version).toBe(version);
});

test('a higher speed only shortens the way there', () => {
  const frames = (speed: number) => {
    const stage = new Stage();
    stage.set(atlas, scene, film.motion);
    let count = 0;
    for (; stage.bridges.get(bridgeKey)!.p < 1; count++) stage.step(FRAME, film, speed);
    return count;
  };
  expect(frames(4)).toBeLessThan(frames(1) / 3);
});

test('names come from ids', () => {
  expect(['item-name', 'a_b', 'web'].map(displayName)).toEqual(['Item name', 'A b', 'Web']);
});

test('an edit hops and rings out, and then all is still', () => {
  const stage = settledStage();
  const cart = stage.items.get('shop.cart')!;
  const rest = cart.tall;
  stage.pulse(['shop.cart', 'not.there']);
  let highest = 0;
  let frames = 0;
  while (stage.running) {
    stage.step(FRAME, film);
    highest = Math.max(highest, cart.tall);
    if (frames++ > 300) throw new Error('never settles');
  }
  expect(highest).toBeGreaterThan(rest + 0.1);
  expect(cart.tall).toBe(rest);
});

test('machinery runs while someone works, and stops after', () => {
  const stage = settledStage();
  const set = (working: string[]) => stage.set(atlas, scene, film.motion, undefined, undefined, undefined, new Set(working));
  set(['shop.cart']);
  for (let i = 0; i < 600; i++) stage.step(FRAME, film);
  expect([stage.running, stage.items.get('shop.cart')!.run, stage.items.get('bank.pay')!.run]).toEqual([true, 1, 0]);
  set([]);
  for (let i = 0; i < 600; i++) stage.step(FRAME, film);
  expect(stage.running).toBe(false);
});
