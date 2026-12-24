import { parseAtlas } from '../src/atlas/parse.ts';
import { layout } from '../src/layout/index.ts';
import type { ItemChange, Replay, Span } from '../src/replay/index.ts';

const text = `
shop
  page cart
  db   orders
bank
  api  pay
mail
  job  sender
fax
  job  machine

shop.cart -> shop.orders
shop.cart -> bank.pay
bank.pay -> mail.sender
`;

/** A made-up history: three domains arrive, one of them goes, and one comes after a long pause. */
export function madeUpReplay(): Replay {
  const { atlas } = parseAtlas(text);
  const { scene, lock } = layout(atlas);
  const items: Record<string, Span[]> = {
    'shop.cart': [[0]],
    'shop.orders': [[2]],
    'fax.machine': [[1, 5]],
    'bank.pay': [[4]],
    'mail.sender': [[8]],
  };
  const born: Record<string, Span[]> = { shop: [[0]], fax: [[1, 5]], bank: [[4]], mail: [[8]] };
  const steps: [date: string, subject: string, changes: ItemChange[]][] = [
    ['2026-01-05', 'Start the shop', [['shop.cart', 'born', 120, 0]]],
    ['2026-01-06', 'Orders by fax', [['fax.machine', 'born', 40, 0]]],
    ['2026-01-08', 'Keep <b id="injected">orders</b> & more', [['shop.orders', 'born', 60, 0]]],
    ['2026-01-20', 'Polish the cart', [['shop.cart', 'changed', 30, 10]]],
    ['2026-02-02', 'Take cards', [['bank.pay', 'born', 200, 0]]],
    ['2026-02-03', 'No more fax', [['fax.machine', 'gone', 0, 40]]],
    ['2026-02-04', 'A subject that goes on for so long that no phone could ever show all of it on a single line', [['shop.cart', 'changed', 5, 1]]],
    ['2026-06-10', 'Round the totals', [['bank.pay', 'changed', 12, 9]]],
    ['2026-06-11', 'Send receipts', [['mail.sender', 'born', 80, 0]]],
    ['2026-06-12', 'Fix a typo', [['mail.sender', 'changed', 1, 1]]],
  ];
  for (const [, , changes] of steps) {
    for (const change of changes) change.push([[`src/${change[0].replace('.', '/')}.ts`, change[2], change[3]]]);
  }
  const bridge = (key: string): Span[] => {
    const link = atlas.links.find((l) => l.key === key)!;
    return [[Math.max(items[link.from]![0]![0], items[link.to]![0]![0])]];
  };
  return {
    version: 1,
    atlas,
    lock,
    scene,
    islands: Object.fromEntries(
      scene.islands.map(({ id, domain, x, z, w, d }) => {
        const spans = born[domain]!;
        return [id, { spans, sizes: [{ from: spans[0]![0], x, z, w, d }] }];
      }),
    ),
    items,
    bridges: Object.fromEntries(scene.bridges.map(({ key }) => [key, { spans: bridge(key) }])),
    steps: steps.map(([day, subject, changes], i) => ({ hash: `${i}`.repeat(7), date: `${day}T12:00:00+01:00`, subject, changes })),
  };
}
