import { expect, test } from 'vitest';
import { assembleLive, type RawLane } from './assemble.ts';
import { playback, type Playback } from './play.ts';
import type { Live } from './types.ts';

const file = (path: string, at: number, more: Partial<RawLane['files'][number]> = {}) => ({ path, status: 'M' as const, added: 3, removed: 1, at, ...more });
const live = (files: RawLane['files'], hash = 'abc'): Live =>
  assembleLive({
    now: 10_000,
    main: { branch: 'main', hash, at: 0 },
    atlas: 'shop\n  page cart  app/cart/*\n',
    files: new Map([['app/cart/page.tsx', 10]]),
    read: () => undefined,
    lanes: [{ id: 'a', name: 'a', head: { hash, subject: 'Sell things', at: 0 }, files, read: () => undefined }],
  });
const cart = file('app/cart/page.tsx', 3000);
const photos = file('app/photos/upload.ts', 2000, { status: 'A', added: 30, removed: 0 });
const readme = file('README.md', 1000);
function all(film: Playback): (string | undefined)[] {
  const seen = [];
  for (let m = film.next(); m; m = film.next()) seen.push(m.file?.path ?? m.commit);
  return seen;
}

test('work done before anyone looked happens one edit after another, and new parts arrive with their first file', () => {
  const film = playback();
  film.take(live([cart, photos, readme]));
  expect(film.waiting).toBe(3);
  expect(film.live!.lanes[0]!.files).toEqual([]);
  expect(film.live!.lines['shop.cart']).toBe(10);
  expect(film.live!.atlas.domains.flatMap((d) => d.items.map((i) => i.key))).not.toContain('shop.photos');
  expect(film.next()).toMatchObject({ file: { path: 'README.md' }, items: ['project.docs'] });
  expect(film.next()).toMatchObject({ file: { path: 'app/photos/upload.ts' }, items: ['shop.photos'] });
  expect(film.live!.lines).toMatchObject({ 'shop.photos': 30, 'shop.cart': 10 });
  expect(all(film)).toEqual(['app/cart/page.tsx']);
  expect(film.live).toEqual(live([cart, photos, readme]));
});

test('only what is new is played, a commit too, and all of it again on request', () => {
  const film = playback();
  film.take(live([cart]));
  all(film);
  film.take(live([cart]));
  expect(film.waiting).toBe(0);
  film.take(live([{ ...cart, at: 4000, added: 9 }, readme]));
  expect(all(film)).toEqual(['README.md', 'app/cart/page.tsx']);
  film.rewind();
  expect(all(film)).toEqual(['README.md', 'app/cart/page.tsx']);
  film.take(live([readme], 'def'));
  expect(film.next()).toMatchObject({ commit: 'Sell things', items: ['shop.cart'] });
  expect(film.next()).toBeUndefined();
});

test('work left lying for over a day, or committed, is simply there', () => {
  const film = playback();
  film.take(live([{ ...cart, at: -90_000_000 }, { ...photos, committed: true }]));
  expect(film.waiting).toBe(0);
  expect(film.live!.lanes[0]!.files).toHaveLength(2);
});
