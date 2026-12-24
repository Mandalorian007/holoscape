import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { parseAtlas } from './parse.ts';

const SAMPLE = `accounts
  page  signin    app/login/*
  db    users     db/users.sql db/roles.sql

orders
  api checkout app/orders/*
orders.checkout -> accounts.users "who"
orders.checkout ~> outside.stripe
`;

test('reads domains, items, links and outside services', () => {
  const { atlas, problems } = parseAtlas(SAMPLE);
  expect(problems).toEqual([]);
  expect(atlas.domains.map((d) => [d.id, d.items.map((i) => i.id)])).toEqual([
    ['accounts', ['signin', 'users']],
    ['orders', ['checkout']],
  ]);
  expect(atlas.domains[0]!.items[1]!.paths).toEqual(['db/users.sql', 'db/roles.sql']);
  expect(atlas.links).toEqual([
    { key: 'orders.checkout->accounts.users', from: 'orders.checkout', to: 'accounts.users', type: 'call', label: 'who' },
    { key: 'orders.checkout~>outside.stripe', from: 'orders.checkout', to: 'outside.stripe', type: 'event' },
  ]);
  expect(atlas.outside.map((i) => i.key)).toEqual(['outside.stripe']);
});

test.each([
  ['a malformed link', 'orders.checkout -> '],
  ['a link to nothing', 'orders.checkout -> orders.ghost'],
  ['a self link', 'orders.checkout -> orders.checkout'],
  ['a repeated link', 'orders.checkout -> accounts.users'],
  ['an item with no id', 'x\n  api'],
  ['a repeated item', 'orders\n  api checkout'],
  ['a bad domain name', 'two words'],
])('reports %s and keeps the rest', (_name, extra) => {
  const { atlas, problems } = parseAtlas(SAMPLE + extra);
  expect(problems.length).toBeGreaterThan(0);
  expect(atlas.links).toHaveLength(2);
  expect(atlas.domains.slice(0, 2).map((d) => d.items.length)).toEqual([2, 1]);
});

test('items under a rejected domain do not leak into the previous one', () => {
  const { atlas } = parseAtlas('good\n  api a\nbad name\n  api b');
  expect(atlas.domains[0]!.items.map((i) => i.id)).toEqual(['a']);
});

test('an unknown kind is reported but still drawn', () => {
  const { atlas, problems } = parseAtlas('x\n  gizmo thing a/*');
  expect(atlas.domains[0]!.items[0]!.kind).toBe('unknown');
  expect(problems).toHaveLength(1);
});

test('the atlases we ship are clean', () => {
  for (const f of readdirSync('atlases')) expect(parseAtlas(readFileSync(`atlases/${f}`, 'utf8')).problems, f).toEqual([]);
});
