import { expect, test } from 'vitest';
import { carry } from '../grow/film.ts';
import { layout } from '../layout/index.ts';
import type { Scene } from '../layout/types.ts';
import { assembleLive, type Raw, type RawLane } from './assemble.ts';
import { livePictures } from './picture.ts';

const ATLAS = 'shop\n  page cart  app/cart/*\n  db orders  db/schema.ts#orders\n  db users  db/schema.ts#users\npay\n  api charge  pay/charge/*\n\nshop.cart -> pay.charge\n';
const SCHEMA = 'export const orders = table({\n  id: 1,\n});\nexport const users = table({\n  name: 2,\n});\n';
const file = (path: string, more: Partial<RawLane['files'][number]> = {}) => ({ path, status: 'M' as const, added: 3, removed: 1, at: 1000, ...more });
const lane = (id: string, files: RawLane['files'], more: Partial<RawLane> = {}): RawLane => ({
  id, name: id, head: { hash: 'abc', subject: 'x', at: 0 }, files, read: () => SCHEMA, ...more,
});
const raw = (lanes: RawLane[], atlas = ATLAS): Raw => ({
  now: 1000,
  main: { branch: 'main', hash: 'abc', at: 0 },
  atlas,
  files: new Map([['app/cart/page.tsx', 10], ['app/cart/list.tsx', 5], ['db/schema.ts', 6], ['pay/charge/route.ts', 8]]),
  read: (path) => (path === 'db/schema.ts' ? SCHEMA : undefined),
  lanes,
});

test('work lands on its part, and lines follow', () => {
  const live = assembleLive(raw([lane('a', [file('app/cart/page.tsx'), file('README.md')])]));
  expect(live.lanes[0]!.files.map((f) => f.items)).toEqual([['project.docs'], ['shop.cart']]);
  expect(live.lines['shop.cart']).toBe(17);
  expect(live.loose).toEqual({});
  expect(live.planned).toEqual([]);
});

test('in a shared file only the definition that differs is worked on', () => {
  const read = () => SCHEMA.replace('name: 2', 'name: 2,\n  photo: 3');
  const live = assembleLive(raw([lane('a', [file('db/schema.ts')], { read })]));
  expect(live.lanes[0]!.files[0]!.items).toEqual(['shop.users']);
});

test('code on no line gets a part near its neighbors, or on an island of its own', () => {
  const live = assembleLive(raw([lane('a', [
    file('app/profile/page.tsx', { status: 'A' }),
    file('app/profile/photo/upload.ts', { status: 'A' }),
    file('scripts/seed.ts', { status: 'A' }),
    file('pay/charge.test.ts', { status: 'A' }),
    file('pay/refund.ts', { status: 'A' }),
  ])]));
  expect(live.loose).toEqual({ 'shop.profile': 'app/profile/*', 'unmapped.scripts': 'scripts/*', 'pay.refund': 'pay/refund.ts', 'pay.charge-test': 'pay/charge.test.ts' });
  expect(live.lines['shop.profile']).toBe(4);
});

test('a line in one worktree puts its part on everyone\'s map, planned until there is code', () => {
  const atlas = ATLAS.replace('pay\n', '  page profile  app/profile/*\npay\n');
  const planned = assembleLive(raw([lane('main', []), lane('b', [], { atlas })]));
  expect(planned.planned).toEqual(['shop.profile']);
  const built = assembleLive(raw([lane('main', []), lane('b', [file('app/profile/page.tsx', { status: 'A' })], { atlas })]));
  expect(built.planned).toEqual([]);
  expect(built.lanes[1]!.files[0]!.items).toEqual(['shop.profile']);
  expect(built.loose).toEqual({});
});

test('nothing that is there moves when new parts come and go', () => {
  const picture = livePictures();
  const before = picture(assembleLive(raw([])));
  const during = picture(assembleLive(raw([lane('a', [file('app/profile/page.tsx', { status: 'A' }), file('scripts/x.ts', { status: 'A' })])])));
  const after = picture(assembleLive(raw([])));
  for (const item of before.update.scene.items) expect(during.update.scene.items).toContainEqual(item);
  expect(after.update.scene.items).toEqual(before.update.scene.items);
});

test('the glow cools down to a rest that tells uncommitted work from committed', () => {
  const live = assembleLive(raw([lane('a', [file('app/cart/page.tsx'), file('pay/charge/route.ts', { committed: true })]), lane('b', [])]));
  const picture = livePictures();
  const glow = (now: number, of?: string) => picture(live, now, of).update.activity!;
  expect(glow(1000).get('shop.cart')).toBe(1);
  expect(glow(1e7).get('shop.cart')).toBeGreaterThan(glow(1e7).get('pay.charge')!);
  // After a day both are old, and equally faint.
  expect(glow(1e9).get('shop.cart')).toBeLessThan(glow(1e7).get('shop.cart')!);
  expect(glow(1000, 'b').size).toBe(0);
  expect(picture(live).notes.map((n) => [n.item, n.file, n.by])).toEqual([['shop.cart', 'cart/page.tsx', undefined]]);
});

test('on a map that grows by itself, new work gets the name and place it keeps', () => {
  const work = [
    file('src/mail/send.ts', { status: 'A' }),
    file('src/mail/tests/send.test.ts', { status: 'A' }),
    file('index.ts', { status: 'A' }),
    file('elsewhere/list.tsx', { status: 'R', from: 'app/cart/list.tsx' }),
  ];
  const live = assembleLive({ ...raw([lane('a', work)]), grows: 'shop' });
  expect(live.loose).toEqual({ 'mail.core': 'src/mail/*' });
  expect(live.lanes[0]!.files.map((f) => [f.path, f.items[0]])).toEqual(expect.arrayContaining([['index.ts', 'project.shared'], ['elsewhere/list.tsx', 'shop.cart']]));
  // Landed on the main branch a moment ago, and the map was not brought up to date yet.
  const landed = assembleLive({ ...raw([]), files: new Map([...raw([]).files, ['src/mail/send.ts', 4]]), grows: 'shop' });
  expect(landed.loose).toEqual({});
  expect(landed.lines['mail.core']).toBe(4);
});

test('on a map that grows by itself, a part whose code is gone leaves, and a written one stays as a plan', () => {
  const files = new Map([...raw([]).files].filter(([path]) => path !== 'pay/charge/route.ts'));
  const live = assembleLive({ ...raw([]), files, grows: 'shop' });
  expect([live.atlas.domains.map((d) => d.id), live.atlas.links, live.planned]).toEqual([['shop', 'db'], [], []]);
  expect(assembleLive({ ...raw([]), files }).planned).toEqual(['pay.charge']);
  // Still being deleted: it is there until that lands.
  const going = assembleLive({ ...raw([lane('a', [file('pay/charge/route.ts', { status: 'D' })])]), grows: 'shop' });
  expect(going.atlas.domains.map((d) => d.id)).toContain('pay');
});

test('places hold until the map is put in order, and then the parts are told by their old names', () => {
  const base = raw([]);
  const first = assembleLive(base);
  const { lock } = layout(first.atlas);
  const picture = livePictures({ shape: 2 });
  expect(picture({ ...first, places: { id: 'a', wide: lock, tall: lock } }).update.renamed).toBeUndefined();
  const named = assembleLive({ ...base, atlas: ATLAS.replaceAll('pay', 'bank').replace('bank/charge/*', 'pay/charge/*') });
  const renamed = { bank: 'pay', 'bank.charge': 'pay.charge', shop: 'shop' };
  const places = { id: 'b', before: 'a', renamed, wide: carry(lock, renamed), tall: carry(lock, renamed) };
  const next = picture({ ...named, places }).update;
  expect(next.renamed).toEqual(renamed);
  const at = (scene: Scene, id: string) => scene.islands.find((i) => i.id === id);
  expect(at(next.scene, 'bank')).toMatchObject({ x: at(layout(first.atlas).scene, 'pay')!.x, z: at(layout(first.atlas).scene, 'pay')!.z });
  expect(picture({ ...named, places }).update.renamed).toBeUndefined();
});
