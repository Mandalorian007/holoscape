import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { Live } from '../live/types.ts';
import { insideRepo, watchRepo, type Watcher } from './watch.ts';

let away: string;
let repo: string;
let watcher: Watcher | undefined;
let latest: Live | undefined;
const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.com', ...args], { cwd: repo, stdio: 'pipe' }).toString();
const put = (path: string, text: string, root = repo) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const until = async (what: (live: Live) => boolean): Promise<Live> => {
  for (let i = 0; i < 160; i++) {
    if (latest && what(latest)) return latest;
    await new Promise((done) => setTimeout(done, 50));
  }
  throw new Error(`Never came: ${what}\n${JSON.stringify(latest?.lanes, null, 1)}`);
};
const follow = () => (watcher = watchRepo(repo, { onChange: (live) => (latest = live), onError: (e) => { throw e; } }));
const facts = (live: Live, lane = 0) => live.lanes[lane]!.files.map(({ path, status, added, removed, committed, items }) => [path, status, added, removed, !!committed, items[0]]);

beforeEach(() => {
  away = realpathSync(mkdtempSync(join(tmpdir(), 'holoscape-watch-')));
  repo = join(away, 'shop');
  latest = undefined;
  put('holoscape.atlas', 'shop\n  page cart  app/*\n  db orders  db/*\n');
  put('app/cart.ts', 'one\ntwo\n');
  put('app/a file é.ts', 'one\ntwo\nthree\nfour\n');
  put('db/orders.ts', 'one\n');
  put('.gitignore', 'node_modules\n');
  git('init', '-q', '-b', 'main');
  git('add', '.');
  git('commit', '-qm', 'Start');
});
afterEach(() => {
  watcher?.close();
  rmSync(away, { recursive: true, force: true });
});

test('uncommitted work shows up while it happens and settles with the commit', async () => {
  follow();
  expect((await until(() => true)).lanes).toMatchObject([{ id: 'shop', name: 'main', main: true, files: [] }]);
  expect(latest!.lines).toEqual({ 'shop.cart': 6, 'shop.orders': 1, 'project.settings': 4 });
  appendFileSync(join(repo, 'app/cart.ts'), 'three\n');
  put('node_modules/x/index.js', 'x');
  put('.env.local', 'SECRET=1\nMORE=2\n');
  await until((l) => l.lanes[0]!.files.length === 2);
  expect(facts(latest!).sort()).toEqual([['.env.local', 'A', 0, 0, false, 'project.settings'], ['app/cart.ts', 'M', 1, 0, false, 'shop.cart']]);
  // Git says the same about a file that is saved again.
  appendFileSync(join(repo, 'app/cart.ts'), 'four\n');
  await until((l) => l.lanes[0]!.files.some((f) => f.added === 2));
  rmSync(join(repo, '.env.local'));
  rmSync(join(repo, 'db/orders.ts'));
  renameSync(join(repo, 'app/a file é.ts'), join(repo, 'app/moved é.ts'));
  git('add', '-A', 'app');
  await until((l) => l.lanes[0]!.files.length === 3 && l.lanes[0]!.files.some((f) => f.status === 'R'));
  expect(facts(latest!).sort()).toEqual([
    ['app/cart.ts', 'M', 2, 0, false, 'shop.cart'],
    ['app/moved é.ts', 'R', 0, 0, false, 'shop.cart'],
    ['db/orders.ts', 'D', 0, 1, false, 'shop.orders'],
  ]);
  git('commit', '-qam', 'More');
  const done = await until((l) => !l.lanes[0]!.files.length);
  expect(done.lanes[0]!.head.subject).toBe('More');
  expect(done.lines).toEqual({ 'shop.cart': 8, 'shop.orders': 0, 'project.settings': 4 });
  expect(done.planned).toEqual(['shop.orders']);
}, 20_000);

test('a worktree is a lane of its own, until its work is on the main branch', async () => {
  follow();
  await until(() => true);
  const tree = join(repo, '.worktrees/photos');
  git('worktree', 'add', '-q', '-b', 'photos', tree);
  put('app/photo.ts', 'a\nb\n', tree);
  await until((l) => l.lanes[1]?.files.length === 1);
  expect(facts(latest!, 1)).toEqual([['app/photo.ts', 'A', 2, 0, false, 'shop.cart']]);
  // The other worktree is not itself work in the first one.
  expect(latest!.lanes[0]!.files).toEqual([]);
  execFileSync('git', ['add', '.'], { cwd: tree });
  execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.com', 'commit', '-qm', 'Photos'], { cwd: tree });
  await until((l) => !!l.lanes[1]?.files[0]?.committed);
  // Squashed, so its commits never reach the main branch and its work does.
  git('merge', '-q', '--squash', 'photos');
  git('commit', '-qm', 'Photos, squashed');
  await until((l) => l.lanes[1]?.files.length === 0 && l.lines['shop.cart'] === 8);
  git('worktree', 'remove', tree);
  await until((l) => l.lanes.length === 1);
}, 20_000);

test('watching writes nothing to the repo', async () => {
  appendFileSync(join(repo, 'app/cart.ts'), 'three\n');
  const index = execFileSync('shasum', [join(repo, '.git/index')]).toString();
  follow();
  await until((l) => l.lanes[0]!.files.length === 1);
  expect(execFileSync('shasum', [join(repo, '.git/index')]).toString()).toBe(index);
});

test('a link is followed within the repo, and never out of it or to a secret', async () => {
  writeFileSync(join(away, 'key'), 'a\nb\nc\n');
  put('.env', 'SECRET=1\nMORE=2\n');
  put('app/.env.local', 'SECRET=1\n');
  const links = { outside: join(away, 'key'), up: '../../key', secret: '../.env', capitals: '../.ENV', local: '.env.local', git: '../.git/config', folder: '..', gone: 'nothing.ts', inside: 'cart.ts' };
  for (const [name, to] of Object.entries(links)) symlinkSync(to, join(repo, `app/${name}.ts`));
  symlinkSync(away, join(repo, 'app/away'));
  expect(Object.keys(links).filter((name) => insideRepo(repo, `app/${name}.ts`))).toEqual(['inside']);
  expect(['app/away/key', '../key', '.env', '.git/config'].map((path) => insideRepo(repo, path))).toEqual([undefined, undefined, undefined, undefined]);
  // The repo itself may be reached by a link.
  symlinkSync(repo, join(away, 'same'));
  expect(insideRepo(join(away, 'same'), 'app/cart.ts')).toBe(join(repo, 'app/cart.ts'));

  follow();
  await until((l) => l.lanes[0]!.files.length >= 10);
  const added = Object.fromEntries(latest!.lanes[0]!.files.map((f) => [f.path, f.added]));
  expect(Object.keys(links).filter((name) => added[`app/${name}.ts`] !== 0)).toEqual(['inside']);
  expect(added['app/inside.ts']).toBe(2);
});

test('a map that is a link counts only when it leads to a file of the repo', async () => {
  const domains = () => latest?.atlas.domains.map((d) => d.id);
  rmSync(join(repo, 'holoscape.atlas'));
  put('db/map.atlas', 'mine\n  page all  app/*\n');
  symlinkSync('db/map.atlas', join(repo, 'holoscape.atlas'));
  git('add', '.');
  git('commit', '-qm', 'Link the map');
  follow();
  await until(() => true);
  expect(domains()).toContain('mine');
  watcher!.close();

  writeFileSync(join(away, 'other.atlas'), 'stolen\n  page all  app/*\n');
  rmSync(join(repo, 'holoscape.atlas'));
  symlinkSync(join(away, 'other.atlas'), join(repo, 'holoscape.atlas'));
  git('add', '.');
  git('commit', '-qm', 'Link it elsewhere');
  latest = undefined;
  follow();
  await until(() => true);
  // Folders name the map, as in any repo without one.
  expect(domains()).toEqual(['shop', 'db', 'project']);
});
