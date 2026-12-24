import { expect, test } from 'vitest';
import type { Commit, FileChange } from '../history/history.ts';
import { stateAt, renamesBetween } from '../replay/index.ts';
import { bridge } from './links.ts';
import { carry, filmGrown } from './film.ts';
import { grow, sameParts, type Named } from './grow.ts';
import { settle, type Ground } from './settle.ts';

const blobs = new Map<string, string>();
/** One commit. A file is `path`, `path: text`, `-path` or `old > new`. */
const commit = (minute: number, ...files: string[]): Commit => ({
  hash: `${minute}`.padStart(8, '0'),
  date: new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString(),
  subject: `At ${minute}`,
  files: files.map((entry): FileChange => {
    const [, gone, from, path = '', text = 'x'] = /^(-)?(?:(\S+) > )?([^:]+)(?:: (.*))?$/.exec(entry)!;
    const blob = `${minute}${path}`;
    blobs.set(blob, text);
    return { status: gone ? 'D' : from ? 'R' : 'A', path, ...(from && { from }), blob, binary: false, added: gone || from ? 0 : 10, removed: gone ? 10 : 0 } as FileChange;
  }),
});
const keys = (map: Ground[]) => map.flatMap((d) => d.parts.map((p) => `${d.id}.${p.id}`));

test('new folders start domains, and later ones join what surrounds them', () => {
  const map: Ground[] = [];
  settle(map, ['src/shop/cart/a.ts', 'src/shop/orders/b.ts', 'src/pay/c.ts', 'index.ts'], new Map());
  expect(keys(map)).toEqual(['pay.core', 'shop.cart', 'shop.orders']);
  const mapped = new Map([['src/shop/cart/a.ts', 'shop.cart'], ['src/shop/orders/b.ts', 'shop.orders'], ['src/pay/c.ts', 'pay.core']]);
  settle(map, ['src/shop/gifts/d.ts', 'src/mail/e.ts'], mapped);
  expect(keys(map)).toEqual(['pay.core', 'shop.cart', 'shop.orders', 'shop.gifts', 'mail.core']);
});

test('a crowded folder is told apart, without a line lost', async () => {
  const names = ['report-a', 'reports', 'pty-relay', 'pty-bridge', 'one', 'two', 'three', 'four', 'five'];
  const early = names.map((n) => `src/server/${n}.ts`);
  const { map, steps, moments } = await grow([commit(0, ...early), commit(1, 'src/server/six.ts'), commit(2, 'src/server/report-b.ts')], blobs);
  expect(keys(map)).toEqual(['server.core', 'server.pty', 'server.report']);
  expect(moments.map((m) => m.from)).toEqual([0, 1]);
  const lines = new Map<string, number>();
  for (const [key, , added, removed] of steps.flatMap((s) => s.changes)) lines.set(key, (lines.get(key) ?? 0) + added - removed);
  expect(Object.fromEntries(lines)).toEqual({ 'server.core': 60, 'server.report': 30, 'server.pty': 20 });
  // Whoever names the map does this better.
  expect(keys((await grow([commit(0, ...early, 'src/server/six.ts')], blobs, { name: async () => 'later' })).map)).toEqual(['server.core']);
});

test('a folder that moves takes its part along', async () => {
  const { map, code } = await grow([commit(0, 'packages/engine/src/net/a.ts', 'packages/engine/src/net/b.ts'), commit(1, 'packages/engine/src/net/a.ts > src/net/a.ts', 'packages/engine/src/net/b.ts > src/net/b.ts')], blobs);
  expect(map).toHaveLength(1);
  expect(code).toEqual({ touches: 4, placed: 4 });
});

test('a bridge stays while the code shows it, and what was turned down stays away', () => {
  const uses = new Map([['a.x->b.y', 1], ['a.x->c.z', 9], ['c.z->b.y', 5]]);
  expect(bridge(uses, new Set(['a.x->b.y']), new Set(['c.z->b.y'])).map((l) => l.key)).toEqual(['a.x->b.y', 'a.x->c.z']);
});

test('parts are recognized by their files, also when two trade names', () => {
  const before = new Map([['1', 'a.x'], ['2', 'a.x'], ['3', 'b.y'], ['4', 'b.y']]);
  expect(sameParts(before, new Map([['1', 'c.new'], ['2', 'c.new'], ['3', 'b.y'], ['4', 'd.z']]))).toEqual({ c: 'a', b: 'b', 'c.new': 'a.x', 'b.y': 'b.y' });
});

test('putting the map in order only sees the past, and keeps places', async () => {
  const early = Array.from({ length: 14 }, (_, i) => `src/${i % 2 ? 'shop' : 'pay'}/f${i}.ts`);
  const commits = [commit(0, ...early), commit(60, 'src/mail/later.ts'), commit(61, 'src/shop/g.ts')];
  const seen: string[][] = [];
  const name = async ({ files }: { files: Map<string, unknown> }): Promise<Named> => {
    seen.push([...files.keys()]);
    return { map: [{ id: 'store', parts: [{ id: 'front', kind: 'page', paths: ['src/shop/*'] }] }, { id: 'money', parts: [{ id: 'cards', kind: 'api', paths: ['src/pay/*'] }] }], links: [] };
  };
  const grown = await grow(commits, blobs, { name });
  expect(seen).toEqual([early]);
  expect(grown.steps.map((s) => !!s.tidy)).toEqual([false, true, false, false]);

  const { replay, moves } = filmGrown(grown, 2);
  expect(moves).toEqual([{ step: 1, kept: 2, moved: 0, afresh: false }]);
  expect(renamesBetween(replay, 0, 3)).toMatchObject({ store: 'shop', 'store.front': 'shop.core' });
  const [before, after] = [stateAt(replay, 0), stateAt(replay, 3)];
  expect(before.scene.islands.map((i) => i.id).sort()).toEqual(['pay', 'shop']);
  expect(after.scene.islands.map((i) => i.id).sort()).toEqual(['mail', 'money', 'store']);
  // Seven files, and one more after the new name.
  expect([before.items.get('shop.core')!.lines, after.items.get('store.front')!.lines]).toEqual([70, 80]);
});

test('a lock with new names forgets what has none', () => {
  const lock = { version: 1 as const, rows: { 0: { cap: 2, shift: 0 as const } }, plots: { a: { row: 0, col: 0, color: 1 }, b: { row: 0, col: 1, color: 2 } }, items: { 'a.x': { plot: 'a', slot: 0 }, 'b.y': { plot: 'b', slot: 0 } }, routes: {}, gone: { plots: {}, items: {}, routes: {} } };
  const next = carry(lock, { b: 'a', 'b.z': 'a.x' });
  expect([next.plots, next.items]).toEqual([{ b: { row: 0, col: 0, color: 1 } }, { 'b.z': { plot: 'b', slot: 0 } }]);
});
