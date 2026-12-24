import type { Link } from '../atlas/types.ts';

/** Fewer uses than this between two parts are not worth a bridge. */
const WORTH = 2;
/** Bridges a map can hold and still be read. */
const MOST = 36;
/** Bridges to other domains that one part starts. */
const EACH = 3;

/**
 * Picks the bridges worth drawing from all uses in the code. A bridge that is there stays while the code still
 * shows it, so that the map does not flicker. `passed` are uses that whoever named the map chose not to draw.
 */
export function bridge(uses: ReadonlyMap<string, number>, before: ReadonlySet<string>, passed: ReadonlySet<string> = new Set()): Link[] {
  const domain = (key: string) => key.split('.')[0]!;
  const all = [...uses].map(([key, n]) => {
    const [from, to] = key.split('->') as [string, string];
    return { key, from, to, n, across: domain(from) !== domain(to) };
  });
  // By strength, and among equals the ones people already know.
  const ranked = all
    .filter((u) => (u.n >= WORTH && !passed.has(u.key)) || before.has(u.key))
    .sort((a, b) => Number(before.has(b.key)) - Number(before.has(a.key)) || b.n - a.n || (a.key < b.key ? -1 : 1));
  const picked = new Map<string, (typeof all)[number]>();
  const [starts, pairs] = [new Map<string, number>(), new Set<string>()];
  const take = (u: (typeof all)[number]) => {
    picked.set(u.key, u);
    starts.set(u.from, (starts.get(u.from) ?? 0) + 1);
    pairs.add([domain(u.from), domain(u.to)].join('>'));
  };
  for (const u of ranked) {
    if (picked.size >= MOST) break;
    // One bridge says that a domain uses another. More between the same two say little.
    if (picked.has(`${u.to}->${u.from}`) || (starts.get(u.from) ?? 0) >= EACH) continue;
    if (!before.has(u.key) && u.across && pairs.has([domain(u.from), domain(u.to)].join('>'))) continue;
    take(u);
  }
  // Nothing floats alone if the code joins it to anything at all.
  for (const id of new Set(all.flatMap((u) => [domain(u.from), domain(u.to)]))) {
    if ([...picked.values()].some((u) => u.across && (domain(u.from) === id || domain(u.to) === id))) continue;
    const best = all.filter((u) => u.across && (domain(u.from) === id || domain(u.to) === id)).sort((a, b) => b.n - a.n)[0];
    if (best) take(best);
  }
  return [...picked.values()].map(({ key, from, to }) => ({ key, from, to, type: 'call' }));
}
