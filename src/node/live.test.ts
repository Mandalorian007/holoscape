import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, onTestFinished, test } from 'vitest';
import type { Live } from '../live/types.ts';
import { addRepo } from './library.ts';
import { followRepo, lastEdit } from './live.ts';
import { ORDERED, shop } from './testing.ts';

test('live work is drawn on the map, which follows the commits and puts itself in order', async () => {
  const { repo, home, put, commit, claude, asked, domains, clean } = shop();
  onTestFinished(clean);
  claude(ORDERED);
  let latest: Live | undefined;
  let histories = 0;
  const until = async (what: (live: Live) => boolean) => {
    for (let i = 0; i < 400; i++) {
      if (latest && what(latest)) return latest;
      await new Promise((done) => setTimeout(done, 50));
    }
    throw new Error(`Never came: ${what}\n${JSON.stringify(latest?.atlas.domains)}`);
  };
  put('src/mail/send.ts', 'export {};\n');
  const follower = followRepo(repo, { home, onChange: (live) => (latest = live), onHistory: () => histories++, onError: (e) => { throw e; } });
  onTestFinished(() => follower.close());
  // Not in the library yet: folders name the map right away.
  const early = await until((l) => 'mail.core' in l.loose);
  expect(early.atlas.domains.map((d) => d.id)).toEqual(['pay', 'shop', 'mail']);
  // The last commit is hours old, so the map is put in order even while someone edits.
  const named = await until((l) => l.places !== undefined && l.atlas.domains.some((d) => d.id === 'money'));
  expect(named.places).toMatchObject({ before: 'start', renamed: { money: 'pay', store: 'shop' } });
  expect(named.lanes[0]!.files[0]!.items).toEqual(['mail.core']);
  commit(0, 'Mail');
  await until((l) => !Object.keys(l.loose).length && l.lanes[0]!.files.length === 0 && histories === 2);
  expect(domains()).toEqual(['mail', 'money', 'store']);
  expect(asked()).toBe(1);
}, 30_000);

test('a map that Claude named keeps growing with names, and one that is gone starts over without', async () => {
  const { repo, home, put, commit, claude, asked, domains, clean } = shop();
  onTestFinished(clean);
  claude(ORDERED);
  await addRepo(repo, { home, model: 'sonnet' });
  expect(asked()).toBe(1);
  let histories = 0;
  let trouble: Error | undefined;
  const history = async (n: number) => {
    for (let i = 0; i < 400 && histories < n && !trouble; i++) await new Promise((done) => setTimeout(done, 50));
    expect([trouble, histories]).toEqual([undefined, n]);
  };
  const start = () => followRepo(repo, { home, onChange: () => {}, onHistory: () => histories++, onError: (e) => (trouble = e) });
  let follower = start();
  onTestFinished(() => follower.close());
  const about = () => JSON.parse(readFileSync(join(home, 'shop/about.json'), 'utf8')) as { grows: object };

  put('src/pay/more.ts', 'export {};\n');
  commit(0, 'More');
  await history(1);
  expect([about().grows, domains()]).toMatchObject([{ model: 'sonnet' }, ['money', 'store']]);

  // Deleted while it is followed.
  rmSync(join(home, 'shop'), { recursive: true });
  put('src/pay/again.ts', 'export {};\n');
  commit(0, 'Again');
  await history(2);
  expect([about().grows, domains(), asked()]).toEqual([{}, ['pay', 'shop'], 1]);
  follower.close();

  // Only what tells about the map is lost, before anyone follows it.
  rmSync(join(home, 'shop/about.json'));
  rmSync(join(home, 'shop/shop.atlas'));
  follower = start();
  await history(3);
  expect([about().grows, domains(), asked()]).toEqual([{}, ['pay', 'shop'], 1]);
}, 60_000);

test('a map drawn by an older version is drawn again once, at the same commit', async () => {
  const { repo, home, commit, put, clean } = shop();
  onTestFinished(clean);
  await addRepo(repo, { home, ai: false });
  const file = join(home, 'shop/about.json');
  const { drawn, ...older } = JSON.parse(readFileSync(file, 'utf8')) as { drawn: number };
  writeFileSync(file, JSON.stringify(older));
  const ids = new Set<string>();
  let histories = 0;
  const follower = followRepo(repo, { home, onChange: (l) => l.places && ids.add(l.places.id), onHistory: () => histories++, onError: (e) => { throw e; } });
  onTestFinished(() => follower.close());
  const until = async (what: () => boolean) => {
    for (let i = 0; i < 300 && !what(); i++) await new Promise((done) => setTimeout(done, 50));
    expect(what()).toBe(true);
  };
  await until(() => histories === 1 && ids.has('start'));
  expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ drawn, grows: {} });
  // Whoever watches hears that the places are others.
  expect([...ids]).toEqual(['start-1', 'start']);
  put('src/pay/more.ts', 'export {};\n');
  commit(0, 'More');
  await until(() => histories === 2);
}, 30_000);

test('the last edit is found among any number of files', () => {
  const files = Array.from({ length: 300_000 }, (_, at) => ({ at }));
  expect(lastEdit({ lanes: [{ files }, { files: [] }] } as unknown as Live)).toBe(299_999);
  expect(lastEdit({ lanes: [] })).toBe(0);
});
