import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { assemble, firstMoved } from './assemble.ts';
import { readBlobs, readHistory } from './history.ts';
import { definition, ownerOf, rulesOf } from './paths.ts';
import { parseAtlas } from '../atlas/parse.ts';
import { layout } from '../layout/index.ts';
import { activityAt, captionAt, pace, stateAt, stepAt, type Replay } from '../replay/index.ts';

const made: string[] = [];
afterEach(() => made.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));

/** A throwaway repo. Each commit writes files, or deletes them with `null`. */
function repo() {
  const dir = mkdtempSync(join(tmpdir(), 'replay-'));
  made.push(dir);
  let minute = 0;
  const git = (...args: string[]) => {
    const date = new Date(Date.UTC(2026, 0, 1, 0, minute++)).toISOString();
    const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date };
    execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { env, stdio: 'pipe' });
  };
  git('init', '-q', '-b', 'main');
  const commit = (subject: string, files: Record<string, string | null>) => {
    for (const [path, text] of Object.entries(files)) {
      const full = join(dir, path);
      if (text === null) rmSync(full);
      else {
        mkdirSync(dirname(full), { recursive: true });
        writeFileSync(full, text);
      }
    }
    git('add', '-A');
    git('commit', '-q', '--allow-empty', '-m', subject);
  };
  const build = (atlas: string, retired?: string) => {
    const commits = readHistory(dir);
    return assemble({ commits, blobs: readBlobs(dir, commits.flatMap((c) => c.files.map((f) => f.blob).filter(Boolean))), atlas, ...(retired && { retired }) });
  };
  return { dir, git, commit, build };
}

const lines = (n: number, word = 'line') => Array.from({ length: n }, (_, i) => `${word} ${i}\n`).join('');

const SHOP = `
shop
  page  cart   app/cart.ts
  api   orders api/orders.ts
shop.cart -> shop.orders
`;

describe('lives', () => {
  test('items are born, change and go', () => {
    const r = repo();
    r.commit('cart', { 'app/cart.ts': lines(3) });
    r.commit('orders and fax', { 'api/orders.ts': lines(2), 'fax/send.ts': lines(5) });
    r.commit('more cart', { 'app/cart.ts': lines(4) });
    r.commit('no more fax', { 'fax/send.ts': null });
    const { replay } = r.build(SHOP, 'fax\n  job  sender  fax/*');

    expect(replay.items).toEqual({ 'shop.cart': [[0]], 'shop.orders': [[1]], 'fax.sender': [[1, 3]] });
    expect(replay.steps.map((s) => s.changes)).toEqual([
      [['shop.cart', 'born', 3, 0, [['app/cart.ts', 3, 0]]]],
      [['shop.orders', 'born', 2, 0, [['api/orders.ts', 2, 0]]], ['fax.sender', 'born', 5, 0, [['fax/send.ts', 5, 0]]]],
      [['shop.cart', 'changed', 1, 0, [['app/cart.ts', 1, 0]]]],
      [['fax.sender', 'gone', 0, 5, [['fax/send.ts', 0, 5]]]],
    ]);
    expect(replay.steps.map((_, i) => captionAt(replay, i))).toEqual(['New domain: Shop, with Cart', 'New domain: Fax, with Sender', undefined, 'Gone: Fax']);
    expect(replay.steps.map((_, i) => activityAt(replay, i))).toEqual(['New: Cart', 'New: Orders and Sender', 'Shop, Cart +1 −0', 'Gone: Sender']);
  });

  test('a renamed file keeps its item, also under a name the atlas never had', () => {
    const r = repo();
    r.commit('old', { 'lib/basket.ts': lines(10), 'api/orders.ts': lines(2, 'order') });
    r.commit('edit', { 'lib/basket.ts': lines(11) });
    r.commit('move', { 'lib/basket.ts': null, 'app/cart.ts': lines(12) });
    const { replay } = r.build(SHOP);
    expect(replay.items['shop.cart']).toEqual([[0]]);
    expect(replay.steps[2]!.changes).toEqual([['shop.cart', 'changed', 1, 0, [['app/cart.ts', 1, 0]]]]);
    expect(stateAt(replay, 2).items.get('shop.cart')).toMatchObject({ lines: 12, touched: 3 });
  });

  test('a part that comes back lives twice, and so does its bridge', () => {
    const r = repo();
    const cart = { 'app/cart.ts': "import '../api/orders'\n" };
    r.commit('both', { ...cart, 'api/orders.ts': lines(2) });
    r.commit('drop', { 'app/cart.ts': null });
    r.commit('back', cart);
    const { replay } = r.build(SHOP);
    expect(replay.items['shop.cart']).toEqual([[0, 1], [2]]);
    expect(replay.bridges['shop.cart->shop.orders']).toEqual({ spans: [[0, 1], [2]], proof: { kind: 'import', file: 'app/cart.ts' } });
  });

  test('a domain that comes back is said to be back', () => {
    const r = repo();
    r.commit('all', { 'app/cart.ts': lines(1), 'api/orders.ts': lines(2), 'mail/send.ts': lines(3) });
    r.commit('drop', { 'mail/send.ts': null });
    r.commit('back', { 'mail/send.ts': lines(3) });
    const { replay } = r.build(`${SHOP}\nmail\n  job  sender  mail/*`);
    expect(replay.islands['mail']!.spans).toEqual([[0, 1], [2]]);
    expect(captionAt(replay, 1)).toBe('Gone: Mail');
    expect(captionAt(replay, 2)).toBe('Back: Mail');
  });

  test('a merge is one step holding what its branch did', () => {
    const r = repo();
    r.commit('cart', { 'app/cart.ts': lines(1) });
    r.git('checkout', '-q', '-b', 'side');
    r.commit('one', { 'api/orders.ts': lines(2, 'o') });
    r.commit('two', { 'api/orders.ts': lines(5, 'o') });
    r.git('checkout', '-q', 'main');
    r.commit('meanwhile', { 'app/cart.ts': lines(2) });
    r.git('merge', '-q', '--no-ff', '-m', 'merge side', 'side');
    const { replay } = r.build(SHOP);
    expect(replay.steps.map((s) => s.subject)).toEqual(['cart', 'meanwhile', 'merge side']);
    expect(replay.steps[2]!.changes).toEqual([['shop.orders', 'born', 5, 0, [['api/orders.ts', 5, 0]]]]);
  });

  test('a definition in a shared file is its own part', () => {
    const r = repo();
    const table = (name: string, ...fields: string[]) => `  ${name}: table({\n${fields.map((f) => `    ${f}: text,\n`).join('')}  }),\n`;
    r.commit('users', { 'schema.ts': `export default {\n${table('users', 'name')}};\n` });
    r.commit('orders', { 'schema.ts': `export default {\n${table('users', 'name')}${table('orders', 'sum')}};\n` });
    r.commit('email', { 'schema.ts': `export default {\n${table('users', 'name', 'email')}${table('orders', 'sum')}};\n` });
    const { replay, report } = r.build('data\n  db  people  schema.ts#users\n  db  sales  schema.ts#orders');
    expect(replay.items).toEqual({ 'data.people': [[0]], 'data.sales': [[1]] });
    expect(replay.steps[2]!.changes).toEqual([['data.people', 'changed', 1, 0, [['schema.ts', 1, 0]]]]);
    expect(report.missed).toEqual([]);
  });

  test('the retired file can give a living item its old paths', () => {
    const r = repo();
    r.commit('old cart', { 'old/cart.ts': lines(3, 'a'), 'api/orders.ts': lines(1) });
    r.commit('new cart', { 'old/cart.ts': null, 'app/cart.ts': lines(9, 'b') });
    const { replay, report } = r.build(SHOP, 'shop\n  page  cart  old/*');
    expect(replay.items['shop.cart']).toEqual([[0]]);
    expect(replay.steps[1]!.changes).toEqual([['shop.cart', 'changed', 9, 3, [['app/cart.ts', 9, 0], ['old/cart.ts', 0, 3]]]]);
    expect(report.problems).toEqual([]);
  });

  test('a lock file adds no lines to its item', () => {
    const r = repo();
    r.commit('bot', { 'bot/index.ts': lines(3), 'bot/package-lock.json': lines(900) });
    r.commit('update', { 'bot/package-lock.json': lines(950) });
    const { replay } = r.build('bot\n  live  bot  bot/*');
    expect(stateAt(replay, 1).items.get('bot.bot')).toMatchObject({ lines: 3 });
    expect(replay.steps[1]!.changes).toEqual([['bot.bot', 'changed', 0, 0, [['bot/package-lock.json', 0, 0]]]]);
  });

  test('a file no item covers is counted and listed', () => {
    const r = repo();
    r.commit('all', { 'app/cart.ts': lines(1), 'api/orders.ts': lines(1), 'notes.md': 'a\n' });
    r.commit('notes', { 'notes.md': 'b\n' });
    const { replay, report } = r.build(SHOP);
    expect(replay.steps.map((s) => s.uncovered)).toEqual([1, 1]);
    expect(report).toMatchObject({ touches: 4, covered: 2, missed: [{ path: 'notes.md', touches: 2 }] });
  });

  test('an item without code is an error, and so is a retired one that still has some', () => {
    const r = repo();
    r.commit('cart', { 'app/cart.ts': lines(1), 'fax.ts': lines(1) });
    expect(() => r.build(SHOP)).toThrow('No code is behind shop.orders');
    r.commit('orders', { 'api/orders.ts': lines(1) });
    expect(() => r.build(SHOP, 'fax\n  job  sender  fax.ts')).toThrow('fax.sender is listed as retired');
  });
});

describe('bridges', () => {
  test('appear when the code shows them, or else with both ends and marked as inferred', () => {
    const r = repo();
    r.commit('both', { 'app/cart.ts': lines(1), 'api/orders.ts': lines(1) });
    r.commit('wire', { 'app/cart.ts': "import { buy } from '../api/orders';\n" });
    const { replay } = r.build(`${SHOP}\nshop.orders -> shop.cart`);
    expect(replay.bridges).toEqual({
      'shop.cart->shop.orders': { spans: [[1]], proof: { kind: 'import', file: 'app/cart.ts' } },
      'shop.orders->shop.cart': { spans: [[0]], inferred: true },
    });
  });

  test.each([
    ['call', 'convex/orders.ts', 'useQuery(api.orders.list)', {}],
    ['route', 'app/api/orders/route.ts', 'fetch(`${HOST}/api/orders`)', {}],
    ['route', 'server/orders.ts', "send('list-orders')", { 'http.ts': "import { list } from './server/orders';\nroute({ path: '/bot/list-orders', handler: list });\n" }],
    ['import', 'src/orders/index.ts', "await import('@/orders')", {}],
  ] as const)('a %s to %s is evidence', (kind, target, code, extra) => {
    const r = repo();
    r.commit('all', { 'cart.ts': `${code}\n`, [target]: 'export {}\n', ...extra });
    const { replay } = r.build(`shop\n  page  cart  cart.ts\n  api  orders  ${target}\nshop.cart -> shop.orders`);
    expect(replay.bridges['shop.cart->shop.orders']!.proof).toEqual({ kind, file: 'cart.ts' });
  });

  test('a table is used by its name, not by the type of its id', () => {
    const r = repo();
    const atlas = 'shop\n  page  cart  cart.ts\n  db  orders  schema.ts#orders\nshop.cart -> shop.orders';
    r.commit('type only', { 'cart.ts': 'let id: Id<"orders">;\n', 'schema.ts': 'export const x = {\n  orders: table({}),\n};\n' });
    r.commit('query', { 'cart.ts': 'db.query("orders")\n' });
    expect(r.build(atlas).replay.bridges['shop.cart->shop.orders']).toEqual({ spans: [[1]], proof: { kind: 'table', file: 'cart.ts' } });
  });

  test('an outside service arrives with the code that uses it', () => {
    const r = repo();
    r.commit('cart', { 'cart.ts': "// stripe one day\nfetch('https://example.com/stripe')\n" });
    r.commit('pay', { 'cart.ts': "import Stripe from '@stripe/client';\n" });
    const { replay } = r.build('shop\n  page  cart  cart.ts\nshop.cart -> outside.stripe');
    expect(replay.islands['outside.stripe']!.spans).toEqual([[1]]);
    expect([0, 1].map((i) => stateAt(replay, i).scene.items.length)).toEqual([1, 2]);
  });

  test('a retired bridge goes when the code stops showing it', () => {
    const r = repo();
    r.commit('wired', { 'app/cart.ts': "import '../api/orders'\n", 'api/orders.ts': "import '../app/cart'\n" });
    r.commit('unwired', { 'api/orders.ts': lines(1) });
    const { replay } = r.build(SHOP, 'shop.orders -> shop.cart');
    expect(replay.bridges['shop.orders->shop.cart']!.spans).toEqual([[0, 1]]);
    expect(stateAt(replay, 1).now.get('shop.orders->shop.cart')?.kind).toBe('gone');
  });
});

/** A longer history: parts arrive in an awkward order, some go, and one island needs an annex. */
function longHistory(): { replay: Replay; atlas: string } {
  const r = repo();
  const names = ['a', 'b', 'c', 'd'].flatMap((d) => Array.from({ length: d === 'a' ? 18 : 4 }, (_, i) => [d, `i${i}`] as const));
  const gone = names.filter(([, i]) => i === 'i1' || i === 'i3');
  const kept = names.filter((n) => !gone.includes(n));
  const text = (list: typeof names) => ['a', 'b', 'c', 'd'].map((d) => `${d}\n${list.filter((n) => n[0] === d).map(([, i]) => `  api  ${i}  ${d}/${i}.ts`).join('\n')}`).join('\n');
  const order = names.toSorted((x, y) => `${x[1]}${x[0]}`.localeCompare(`${y[1]}${y[0]}`));
  order.forEach(([d, i], n) => r.commit(`${d} ${i}`, { [`${d}/${i}.ts`]: lines(n + 1, `${d}${i}`) }));
  gone.forEach(([d, i]) => r.commit(`drop ${d} ${i}`, { [`${d}/${i}.ts`]: null }));
  const atlas = `${text(kept)}\na.i0 -> b.i0\nb.i0 -> c.i2 "sells"\nd.i0 -> a.i12\nc.i0 ~> outside.mail`;
  return { replay: r.build(atlas, `${text(gone)}\na.i1 -> c.i1 "old"\nb.i3 -> d.i3`).replay, atlas };
}

describe('frames', () => {
  test('nothing that stays ever moves, and the last frame is the live map', () => {
    const { replay, atlas } = longHistory();
    const spots = new Map<string, string>();
    replay.steps.forEach((_, i) => {
      const { scene } = stateAt(replay, i);
      expect(firstMoved(scene, replay.scene)).toBeUndefined();
      for (const b of scene.bridges) expect(spots.get(b.key) ?? JSON.stringify(b)).toBe(spots.set(b.key, spots.get(b.key) ?? JSON.stringify(b)).get(b.key));
      for (const item of scene.items) expect(scene.islands.some((s) => s.id === item.island)).toBe(true);
    });
    const last = stateAt(replay, replay.steps.length - 1).scene;
    const live = layout(parseAtlas(atlas).atlas).scene;
    const byId = <T>(list: T[], id: (t: T) => string) => Object.fromEntries(list.map((t) => [id(t), t]));
    expect(byId(last.islands, (i) => i.id)).toEqual(byId(live.islands, (i) => i.id));
    expect(byId(last.items, (i) => i.key)).toEqual(byId(live.items, (i) => i.key));
    expect(byId(last.bridges, (b) => b.key)).toEqual(byId(live.bridges, (b) => b.key));
    expect(byId(last.causeways, (c) => c.key)).toEqual(byId(live.causeways, (c) => c.key));
    expect(live.causeways.length).toBeGreaterThan(0);
  });

  test('step -1 is empty, and the data survives being saved', () => {
    const { replay } = longHistory();
    expect(stateAt(replay, -1).scene).toEqual({ islands: [], items: [], bridges: [], causeways: [] });
    expect(stateAt(JSON.parse(JSON.stringify(replay)), 9)).toEqual(stateAt(replay, 9));
  });

  test('heat rises with work and fades without it', () => {
    const r = repo();
    r.commit('both', { 'app/cart.ts': lines(1), 'api/orders.ts': lines(1) });
    r.commit('cart', { 'app/cart.ts': lines(90) });
    r.commit('cart', { 'app/cart.ts': lines(200) });
    const { items } = stateAt(r.build(SHOP).replay, 2);
    expect(items.get('shop.cart')!.heat).toBeGreaterThan(0.9);
    expect(items.get('shop.orders')!.heat).toBeLessThan(0.3);
  });
});

test('pacing lingers on new domains, stays in order and fits the time asked for', () => {
  const { replay } = longHistory();
  const film = pace(replay, 60);
  expect(film.seconds).toBeCloseTo(60);
  const length = (i: number) => (film.starts[i + 1] ?? film.seconds) - film.starts[i]!;
  expect(length(0)).toBeGreaterThan(length(5) * 1.5);
  film.starts.forEach((start, i) => expect(stepAt(film, start + length(i) / 2)).toEqual({ step: i, progress: expect.closeTo(0.5) }));
  expect(stepAt(film, -1).step).toBe(-1);
  expect(stepAt(film, 999)).toEqual({ step: replay.steps.length - 1, progress: 1 });
  expect(pace(replay).seconds).toBeLessThanOrEqual(90);
});

test('the most specific path wins', () => {
  const { atlas } = parseAtlas('a\n  api  all  bot/*\n  api  one  bot/one.ts\n  page  x  app/[id]/page*.tsx\n  api  dir  lib');
  const rules = rulesOf(atlas.domains[0]!.items);
  const paths = ['bot/deep/two.ts', 'bot/one.ts', 'app/[id]/page-b.tsx', 'app/i/page.tsx', 'lib/x/y.ts', 'library.ts'];
  expect(paths.map((p) => ownerOf(rules, p))).toEqual(['a.all', 'a.one', 'a.x', undefined, 'a.dir', undefined]);
  expect(definition('x = { a: t({\n  b: [1],\n}), c: 2 }', 'a')).toEqual(['a: t({', 'b: [1],', '})']);
});

test('the command adds a repo to the library, and leaves out lines with nothing behind them', () => {
  const r = repo();
  r.commit('all', { 'app/cart.ts': lines(1), 'api/orders.ts': lines(1) });
  const home = mkdtempSync(join(tmpdir(), 'holoscape-'));
  try {
    const name = basename(r.dir);
    mkdirSync(join(home, name));
    writeFileSync(join(home, name, `${name}.atlas`), `# Shop: sells things\n${SHOP}\nattic\n  db old gone/*\n\nshop.cart -> attic.old\n`);
    const said = execFileSync('node', [join(import.meta.dirname, '../cli.ts'), 'add', r.dir, `--home=${home}`], { stdio: 'pipe' }).toString();
    expect(said).toContain('attic.old has no files');
    const read = (file: string) => JSON.parse(readFileSync(join(home, name, file), 'utf8'));
    expect(read('about.json')).toMatchObject({ title: 'Shop', about: 'Sells things', steps: 1 });
    for (const file of ['replay.json', 'tall.json']) expect((read(file) as Replay).atlas.domains.map((d) => d.id)).not.toContain('attic');
  } finally {
    rmSync(home, { recursive: true });
  }
});

test('a map can be given, and two repos with one name do not mix', () => {
  const [one, two] = [repo(), repo()];
  for (const r of [one, two]) r.commit('all', { 'app/cart.ts': lines(1), 'api/orders.ts': lines(1) });
  const home = mkdtempSync(join(tmpdir(), 'holoscape-'));
  made.push(home);
  const map = join(home, 'shop.atlas');
  writeFileSync(map, SHOP);
  // Only git is to be found, so asking a model would fail.
  const bin = join(home, '.bin');
  mkdirSync(bin);
  symlinkSync(execFileSync('which', ['git']).toString().trim(), join(bin, 'git'));
  const add = (dir: string, ...more: string[]) =>
    spawnSync(process.execPath, [join(import.meta.dirname, '../cli.ts'), 'add', dir, `--home=${home}`, ...more], { env: { ...process.env, PATH: bin }, encoding: 'utf8' });
  expect(add(one.dir, `--map=${map}`, '--name=shop').status).toBe(0);
  // Without a map it grows by itself, by folder if Claude Code is not there. So small a repo needs no names yet.
  expect(add(two.dir, '--name=other')).toMatchObject({ status: 0, stderr: '' });
  const twin = join(two.dir, 'shop');
  execFileSync('git', ['clone', '-q', two.dir, twin]);
  expect(add(twin, `--map=${map}`)).toMatchObject({ status: 1, stderr: expect.stringContaining('already has a "shop"') });
});

describe('languages', () => {
  const link = (files: Record<string, string>) => {
    const r = repo();
    r.commit('all', { ...files, 'a/unrelated.md': 'x' });
    return r.build('one\n  rules a a/*\ntwo\n  rules b b/*\none.a -> two.b\n').replay.bridges['one.a->two.b'];
  };
  test.each([
    ['a package of the same repo', { 'a/x.ts': "import { go } from '@shop/b/fast';", 'b/package.json': '{"name":"@shop/b","exports":{"./fast":{"import":"./dist/fast.js"}}}', 'b/src/fast.ts': 'export const go = 1;' }],
    ['a name from tsconfig', { 'a/x.ts': "import { go } from '#b/go';", 'tsconfig.json': '{"compilerOptions":{"paths":{"#b/*":["./b/*"]}}}', 'b/go.ts': 'export const go = 1;' }],
    ['an index file in between', { 'a/x.ts': "import { go } from '../all/index.ts';", 'all/index.ts': "export { go } from '../b/go.ts';", 'b/go.ts': 'export const go = 1;' }],
    ['Rust', { 'a/Cargo.toml': '[package]\nname = "a"', 'a/src/lib.rs': 'use std::fmt;\nuse my_b::{deep::Thing, other};', 'b/Cargo.toml': '[package]\nname = "my-b"', 'b/src/lib.rs': 'pub mod deep;', 'b/src/deep.rs': 'pub struct Thing;' }],
    ['Go', { 'go.mod': 'module example.com/shop\n', 'a/x.go': 'package a\n\nimport (\n\t"fmt"\n\ttools "example.com/shop/b"\n)\n\nfunc X() { fmt.Println(tools.Go()) }\n', 'b/a_test.go': 'package b\n', 'b/go.go': 'package b\n\nfunc Go() int { return 1 }\n' }],
    ['Python', { 'a/x.py': 'from b.tools import go\n', 'b/tools.py': 'def go(): pass\n' }],
    ['C', { 'a/x.c': '#include "b/tools.h"\n', 'b/tools.h': 'void go(void);\n' }],
  ])('a use is seen through %s', (_, files) => {
    expect(link(files)).toMatchObject({ proof: { kind: 'import' } });
  });

  test('an index file does not prove a use of everything it passes on', () => {
    expect(link({ 'a/x.ts': "import { stay } from '../all/index.ts';", 'all/index.ts': "export { go } from '../b/go.ts';\nexport const stay = 1;", 'b/go.ts': 'export const go = 1;' })).toMatchObject({ inferred: true });
  });
});
