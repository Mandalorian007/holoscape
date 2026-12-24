import { expect, onTestFinished, test } from 'vitest';
import type { Live } from '../live/types.ts';
import { followRepo } from './live.ts';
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
