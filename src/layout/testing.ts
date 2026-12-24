import { readFileSync } from 'node:fs';
import { parseAtlas } from '../atlas/parse.ts';
import { KINDS, type Atlas, type Item, type Link } from '../atlas/types.ts';

/** Helpers shared by the layout tests. */

export const NAMES = ['personal-site', 'food-delivery', 'business-system'] as const;

export const load = (name: string): Atlas =>
  parseAtlas(readFileSync(new URL(`../../atlases/${name}.atlas`, import.meta.url), 'utf8')).atlas;

export const EMPTY: Atlas = { domains: [], outside: [], links: [] };

/** Mulberry32: small, seeded, and the same everywhere. */
export class Dice {
  private seed: number;

  constructor(seed: number) {
    this.seed = seed;
  }

  roll(): number {
    this.seed = (this.seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  }

  below(n: number): number {
    return Math.floor(this.roll() * n);
  }

  pick<T>(from: readonly T[]): T | undefined {
    return from[this.below(from.length)];
  }
}

const item = (domain: string, id: string, kind: Item['kind']): Item => ({ key: `${domain}.${id}`, domain, id, kind, paths: [] });

export function link(from: string, to: string, type: Link['type'] = 'call', label?: string): Link {
  return { key: `${from}${type === 'call' ? '->' : '~>'}${to}`, from, to, type, ...(label && { label }) };
}

export function without(atlas: Atlas, gone: (key: string) => boolean): Atlas {
  const links = atlas.links.filter((l) => ![l.key, l.from, l.to].some(gone));
  return {
    domains: atlas.domains.map((d) => ({ ...d, items: d.items.filter((i) => !gone(i.key)) })).filter((d) => !gone(d.id)),
    outside: atlas.outside.filter((o) => links.some((l) => l.from === o.key || l.to === o.key)),
    links,
  };
}

/** One believable or awkward change: things come, go, come back and get relabeled. */
export function edit(atlas: Atlas, dice: Dice): Atlas {
  const next = structuredClone(atlas);
  const { domains, links } = next;
  const items = domains.flatMap((d) => d.items);
  const add = (l: Link) => {
    if (l.from !== l.to && !links.some((other) => other.key === l.key)) links.push(l);
  };
  const what = dice.roll();
  if (what < 0.12 || !items.length) {
    // Few enough names that removed domains do come back.
    const id = ['loyalty', 'constructor', 'ads', 'a', 'recommendations-and-reviews', 'fraud'][dice.below(6)]!;
    if (domains.some((d) => d.id === id)) return next;
    const made = ['serve', 'data', 'cron', 'rules'].slice(0, dice.below(5)).map((name) => item(id, name, dice.pick(KINDS)!));
    domains.push({ id, items: made });
    const near = dice.pick(items);
    if (near && made[0]) add(link(near.key, made[0].key));
  } else if (what < 0.5) {
    const domain = dice.pick(domains)!;
    const id = `part${dice.below(14)}`;
    if (domain.items.some((i) => i.id === id)) return next;
    const near = dice.pick(domain.items);
    const made = item(domain.id, id, dice.pick(KINDS)!);
    domain.items.push(made);
    if (near) add(link(near.key, made.key));
  } else if (what < 0.72) {
    add(link(dice.pick(items)!.key, dice.pick(items)!.key, dice.pick(['call', 'event'])!, dice.pick(['paid', 'order placed', undefined])));
  } else if (what < 0.77) {
    const key = `outside.${dice.pick(['stripe', 'maps', 'weather'])}`;
    if (!next.outside.some((o) => o.key === key)) next.outside.push({ ...item('outside', key.slice(8), 'outside') });
    add(link(dice.pick(items)!.key, key));
  } else if (what < 0.87 && links.length) {
    links.splice(dice.below(links.length), 1);
    return without(next, () => false);
  } else if (what < 0.97) {
    const { key } = dice.pick(items)!;
    return without(next, (k) => k === key);
  } else if (domains.length > 2) {
    const { id } = dice.pick(domains)!;
    return without(next, (k) => k === id || k.startsWith(`${id}.`));
  }
  return next;
}

/** A system nobody designed. */
export function randomAtlas(dice: Dice, edits: number): Atlas {
  let atlas = EMPTY;
  for (let i = 0; i < edits; i++) atlas = edit(atlas, dice);
  return atlas;
}
