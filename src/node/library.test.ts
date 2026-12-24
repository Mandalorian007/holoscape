import { readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { addRepo } from './library.ts';
import { ORDERED, shop } from './testing.ts';

let away: string, repo: string, home: string;
let put: Shop['put'], git: Shop['git'], commit: Shop['commit'], claude: Shop['claude'], asked: Shop['asked'], domains: Shop['domains'], clean: Shop['clean'];
type Shop = ReturnType<typeof shop>;

beforeEach(() => ({ away, repo, home, put, git, commit, claude, asked, domains, clean } = shop()));
afterEach(() => clean());

test('a map grows by itself, is named once, and costs nothing the second time', async () => {
  claude(ORDERED);
  const first = await addRepo(repo, { home });
  expect(first).toMatchObject({ grows: true, placed: '100%', about: { title: 'Shop', about: 'Sells things', grows: { model: 'opus' } }, named: { times: 1, spent: 0.25 } });
  expect(domains()).toEqual(['money', 'store']);
  expect(readFileSync(join(away, 'asked'), 'utf8')).toContain('s0.ts 1');
  expect(readFileSync(join(away, 'asked'), 'utf8')).not.toContain('SECRET CODE');
  const again = await addRepo(repo, { home });
  expect([again.named, asked()]).toEqual([{ times: 1, spent: 0 }, 1]);
  expect(git(0, 'status', '--porcelain')).toBe('');
});

test('without AI nobody is asked, now or later', async () => {
  claude(ORDERED);
  await addRepo(repo, { home, ai: false });
  const again = await addRepo(repo, { home });
  expect([asked(), domains(), again.about.title, again.about.grows]).toEqual([0, ['pay', 'shop'], 'shop', {}]);
  await addRepo(repo, { home, model: 'sonnet' });
  expect([asked(), domains()]).toEqual([1, ['money', 'store']]);
});

test('when Claude cannot answer, folders name the map, and the next run goes on', async () => {
  claude(undefined);
  const first = await addRepo(repo, { home });
  expect(first.named).toMatchObject({ times: 0, trouble: { after: 1, message: expect.stringContaining('You have reached your limit') } });
  expect(domains()).toEqual(['pay', 'shop']);
  claude(ORDERED);
  expect((await addRepo(repo, { home })).named).toEqual({ times: 1, spent: 0.25 });
  expect(domains()).toEqual(['money', 'store']);
});

test('names stay when older work is merged in later', async () => {
  claude(ORDERED);
  await addRepo(repo, { home });
  put('src/pay/late.ts', 'export {};\n');
  commit(295, 'Made before the names');
  await addRepo(repo, { home });
  expect([asked(), domains()]).toEqual([1, ['money', 'store']]);
});

test('a map someone wrote is left alone, until it is asked to grow', async () => {
  claude(ORDERED);
  writeFileSync(join(away, 'my.atlas'), '# Mine\nall\n  page everything  src/*\n');
  expect(await addRepo(repo, { home, map: join(away, 'my.atlas') })).toMatchObject({ grows: false, about: { title: 'Mine' } });
  expect(await addRepo(repo, { home })).toMatchObject({ grows: false });
  expect([asked(), domains()]).toEqual([0, ['all']]);
  expect(await addRepo(repo, { home, redraw: true })).toMatchObject({ grows: true });
  expect(readFileSync(join(home, 'shop/shop.atlas.old'), 'utf8')).toContain('# Mine');
});

test('a small project whose files lie at the top still gets a map', async () => {
  rmSync(join(repo, 'src'), { recursive: true });
  put('main.py', 'import store\n');
  put('store.py', 'x = 1\n');
  commit(200, 'Small');
  rmSync(join(repo, '.git'), { recursive: true });
  git(0, 'init', '-q', '-b', 'main');
  commit(100, 'Small');
  expect(await addRepo(repo, { home, ai: false })).toMatchObject({ about: { domains: 1 }, placed: '100%' });
});

test('a map in the repo may be a link, but not one that leads out of it', async () => {
  const own = join(repo, 'holoscape.atlas');
  writeFileSync(join(away, 'my.atlas'), '# Mine\nall\n  page everything  src/*\n');
  symlinkSync(join(away, 'my.atlas'), own);
  expect(await addRepo(repo, { home, ai: false })).toMatchObject({ grows: true, about: { title: 'shop' } });
  expect(await addRepo(repo, { home, ai: false, redraw: true })).toMatchObject({ grows: true });
  expect(domains()).toEqual(['pay', 'shop']);
  rmSync(own);
  put('src/my.atlas', '# Ours\nall\n  page everything  src/*\n');
  symlinkSync('src/my.atlas', own);
  expect(await addRepo(repo, { home, ai: false })).toMatchObject({ grows: false, about: { title: 'Ours' } });
});
