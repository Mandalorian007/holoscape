import type { Atlas, ItemKind, Link } from '../atlas/types.ts';
import type { PlacedBridge, PlacedCauseway, PlacedIsland, Point, Scene } from '../layout/types.ts';
import { ITEM } from './shapes.ts';
import type { Theme } from './theme.ts';

/**
 * What is on screen, as one number per thing: `p`, its presence from 0 to 1.
 * Edits only change what is wanted; every frame moves each number toward that.
 * An arrival still waiting for its turn has a negative `p`.
 */
interface Thing {
  p: number;
  want: boolean;
  /** 1 is full light, the theme's `dim` is out of focus. */
  light: number;
  /** A short flash when something is finished. */
  hot: number;
}

export interface StageIsland extends Thing {
  id: string;
  domain: string;
  part: number;
  color: number;
  /** x, y, z, w, d: now, and where it is heading. */
  at: number[];
  to: number[];
}

export interface StageItem extends Thing {
  key: string;
  island: string;
  kind: ItemKind;
  /** The kind it becomes once it has left in its old shape. */
  nextKind?: ItemKind;
  /** x, y, z */
  at: number[];
  to: number[];
  /** How busy it looks now, and how busy it is, 0 to 1. */
  heat: number;
  busy: number;
  /** Seconds since something happened here, or -1. It waits for the item to be there. */
  beat: number;
  /** Whether work goes on here, and how much of that shows, 0 to 1. */
  works: boolean;
  run: number;
  /** Height of its block as drawn, without a hop, and where that is heading. */
  tall: number;
  grown: number;
  toTall: number;
  /** How much of it is there: 1, or 0 when it is only planned. */
  solid: number;
  toSolid: number;
}

export interface Route {
  points: Point[];
  text?: string;
  label?: Point;
}

export interface StageBridge extends Thing {
  key: string;
  from: string;
  to: string;
  type: Link['type'];
  route: Route;
  nextRoute?: Route;
}

/** Joins an annex, whose id it carries, to its main island. */
export interface StageCauseway extends Thing {
  key: string;
  main: string;
  points: Point[];
  nextPoints?: Point[];
}

type Motion = Theme['motion'];

const FLASH = 1.4;
/** Added to the block of the largest item. More would hide the row behind it. */
export const RISE = 0.5;
/** Seconds an event takes to ring out, and to hop. */
export const BEAT = 1.3;
const HOP = 0.5;
/** Between these numbers of bridges, the ones between islands step back so the islands lead. */
const CROWDED = [35, 60] as const;

export class Stage {
  readonly islands = new Map<string, StageIsland>();
  readonly items = new Map<string, StageItem>();
  readonly bridges = new Map<string, StageBridge>();
  readonly causeways = new Map<string, StageCauseway>();
  /** Goes up whenever something is added, removed or changes shape. */
  version = 0;
  /** Seconds that machinery has been running. */
  clock = 0;
  private lit: ReadonlySet<string> | null = null;

  set(atlas: Atlas, scene: Scene, motion: Motion, activity?: ReadonlyMap<string, number>, sizes?: ReadonlyMap<string, number>, ghosts?: ReadonlySet<string>, working?: ReadonlySet<string>): void {
    const kinds = new Map<string, ItemKind>();
    for (const item of [...atlas.domains.flatMap((d) => d.items), ...atlas.outside]) kinds.set(item.key, item.kind);
    const links = new Map(atlas.links.map((l) => [l.key, l]));

    for (const o of [...this.islands.values(), ...this.items.values(), ...this.bridges.values(), ...this.causeways.values()]) {
      o.want = false;
    }

    for (const s of scene.islands) this.setIsland(s);

    const arriving = scene.items.filter((s) => !this.items.has(s.key)).length;
    const gap = Math.min(0.25, motion.spread / Math.max(1, arriving - 1));
    let turn = 0;
    for (const s of scene.items) {
      const kind = kinds.get(s.key) ?? 'unknown';
      const to = [s.x, s.y, s.z];
      const old = this.items.get(s.key);
      const busy = activity?.get(s.key) ?? 0;
      const toTall = ITEM.h + RISE * Math.min(1, sizes?.get(s.key) ?? 0);
      const works = working?.has(s.key) ?? false;
      const toSolid = ghosts?.has(s.key) ? 0 : 1;
      if (old) {
        if (!same(old.to, to)) this.version++;
        Object.assign(old, { want: true, to, busy, works, toTall, toSolid, island: s.island, nextKind: old.kind === kind ? undefined : kind });
      } else {
        const p = -(turn++ * gap) / motion.item;
        const { key, island } = s;
        this.items.set(key, { key, island, kind, at: [...to], to, p, want: true, light: 1, hot: 0, heat: 0, busy, beat: -1, works, run: 0, tall: toTall, grown: toTall, toTall, solid: toSolid, toSolid });
        this.version++;
      }
    }

    for (const s of scene.bridges) {
      const link = links.get(s.key);
      if (link) this.setBridge(s, link);
    }
    for (const s of scene.causeways) this.setCauseway(s);
  }

  /** Gives things their new names before the next `set`, so that they are recognized. Bridges are drawn again. */
  rename(names: Readonly<Record<string, string>>): void {
    const from = new Map(Object.entries(names).map(([to, old]) => [old, to]));
    const island = (id: string) => {
      const [domain = '', part] = id.split('#');
      const to = id.startsWith('outside.') ? id : from.get(domain);
      return to && (part ? `${to}#${part}` : to);
    };
    const [islands, items] = [[...this.islands], [...this.items]];
    // Two names may trade places, so everything is taken out first. What has no new name leaves under its old one.
    this.islands.clear();
    this.items.clear();
    const put = <T>(map: Map<string, T>, key: string, o: T) => map.set(map.has(key) ? `${key} (before)` : key, o);
    for (const [id, o] of islands) {
      const to = island(id);
      if (to) this.islands.set(to, Object.assign(o, { id: to, domain: to.split('#')[0]! }));
    }
    for (const [key, o] of items) {
      const to = key.startsWith('outside.') ? key : from.get(key);
      if (to) this.items.set(to, Object.assign(o, { key: to, island: island(o.island) ?? o.island }));
    }
    for (const [id, o] of islands) if (!island(id)) put(this.islands, id, o);
    for (const [key, o] of items) if (!key.startsWith('outside.') && !from.has(key)) put(this.items, key, o);
    for (const map of [this.bridges, this.causeways]) map.clear();
    this.version++;
  }

  private setIsland(s: PlacedIsland): void {
    const to = [s.x, s.y, s.z, s.w, s.d];
    const old = this.islands.get(s.id);
    if (old) {
      if (!same(old.to, to)) this.version++;
      Object.assign(old, { want: true, to, color: s.color });
    } else {
      this.version++;
      const { id, domain, part, color } = s;
      this.islands.set(id, { id, domain, part, color, at: [...to], to, p: 0, want: true, light: 1, hot: 0 });
    }
  }

  private setCauseway({ key, points }: PlacedCauseway): void {
    const old = this.causeways.get(key);
    if (old) {
      Object.assign(old, { want: true, nextPoints: same(old.points, points) ? undefined : points });
      return;
    }
    const domain = this.islands.get(key)?.domain;
    const main = [...this.islands.values()].find((o) => o.domain === domain && o.part === 1)?.id;
    if (!main) return;
    this.causeways.set(key, { key, main, points, p: 0, want: true, light: 1, hot: 0 });
    this.version++;
  }

  private setBridge(s: PlacedBridge, link: Link): void {
    const route: Route = { points: s.points, text: link.label, label: s.label };
    const old = this.bridges.get(s.key);
    if (old) {
      Object.assign(old, { want: true, nextRoute: same(old.route, route) ? undefined : route });
    } else {
      const { key, from, to, type } = link;
      this.bridges.set(key, { key, from, to, type, route, p: 0, want: true, light: 1, hot: 0 });
      this.version++;
    }
  }

  /** Keys that keep their light. `null` lights everything. */
  focus(lit: ReadonlySet<string> | null): void {
    this.lit = lit;
  }

  /** Something happened in these items. */
  pulse(keys: Iterable<string>): void {
    for (const key of keys) {
      const o = this.items.get(key);
      if (o) o.beat = 0;
    }
  }

  /** Whether anything moves only to show that work goes on. That never comes to an end by itself. */
  get running(): boolean {
    return [...this.items.values()].some((o) => o.beat >= 0 || o.works || o.run > 0);
  }

  /** Moves what shows that work goes on, apart from what is being built. */
  private live(dt: number): void {
    this.clock += dt;
    for (const o of this.items.values()) {
      const on = o.works && o.want ? 1 : 0;
      o.run = Math.abs(o.run - on) < 0.01 ? on : on + (o.run - on) * Math.exp(-dt * 2.5);
      if (o.beat >= 0 && o.p === 1) o.beat += dt;
      if (o.beat > BEAT) o.beat = -1;
      const hop = o.beat > 0 && o.beat < HOP ? Math.sin((Math.PI * o.beat) / HOP) : 0;
      o.tall = o.grown + 0.24 * hop;
    }
  }

  /** Advances by `dt` seconds, building `speed` times as fast as usual. Returns false once nothing moves any more. */
  step(dt: number, theme: Theme, speed = 1): boolean {
    const { motion } = theme;
    let moving = false;

    const toward = (o: Thing, target: 0 | 1, arrive: number) => {
      const before = o.p;
      if (target === 1) o.p = Math.min(1, o.p + (dt * speed) / arrive);
      else o.p = Math.max(0, o.p - (dt * speed) / motion.leave);
      if (o.p !== before) moving = true;
      if (o.p === 1 && before < 1) o.hot = FLASH;
    };
    const ease = (from: number, to: number, rate: number) => {
      if (from === to) return to;
      moving = true;
      const next = to + (from - to) * Math.exp(-dt * rate);
      return Math.abs(next - to) < 0.0005 ? to : next;
    };

    const settled = (key: string) => {
      const o = this.items.get(key);
      return !!o && o.want && !o.nextKind && o.p === 1 && o.at.every((v, i) => v === o.to[i]);
    };
    for (const [key, o] of this.bridges) {
      toward(o, o.want && !o.nextRoute && settled(o.from) && settled(o.to) ? 1 : 0, motion.bridge);
      if (o.p > 0) continue;
      if (!o.want) {
        this.bridges.delete(key);
      } else if (o.nextRoute) {
        o.route = o.nextRoute;
        o.nextRoute = undefined;
      } else continue;
      this.version++;
      moving = true;
    }

    for (const [key, o] of this.causeways) {
      const ends = [this.islands.get(key), this.islands.get(o.main)];
      const ready = ends.every((e) => e?.want && e.p === 1);
      toward(o, o.want && !o.nextPoints && ready ? 1 : 0, motion.island);
      if (o.p > 0) continue;
      if (!o.want) this.causeways.delete(key);
      else if (o.nextPoints) {
        o.points = o.nextPoints;
        o.nextPoints = undefined;
      } else continue;
      this.version++;
      moving = true;
    }

    // Nothing slides away from under a bridge that is still drawn the old way.
    const rerouting = [...this.bridges.values()].some((b) => b.nextRoute && b.p > 0);
    if (!rerouting) {
      for (const o of [...this.islands.values(), ...this.items.values()]) {
        o.at = o.to.map((to, i) => ease(o.at[i]!, to, motion.move * speed));
      }
    }

    const bridged = new Set([...this.bridges.values()].filter((b) => b.p > 0).flatMap((b) => [b.from, b.to]));
    for (const [key, o] of this.items) {
      if (o.want && !o.nextKind) {
        const ground = this.islands.get(o.island);
        // A growing island reaches its new row first.
        if (ground?.p === 1 && ground.at.every((v, i) => Math.abs(v - ground.to[i]!) < 0.03)) toward(o, 1, motion.item);
        continue;
      }
      if (bridged.has(key)) continue;
      toward(o, 0, motion.item);
      if (o.p > 0) continue;
      if (o.want) {
        o.kind = o.nextKind!;
        o.nextKind = undefined;
      } else this.items.delete(key);
      this.version++;
      moving = true;
    }

    const occupied = new Set([...this.items.values()].map((o) => o.island));
    for (const [id, o] of this.islands) {
      if (o.want) toward(o, 1, motion.island);
      else if (!occupied.has(id) && !this.causeways.has(id)) {
        toward(o, 0, motion.island);
        if (o.p === 0) {
          this.islands.delete(id);
          this.version++;
          moving = true;
        }
      }
    }

    const glow = (key: string, o: Thing, rest = 1) => {
      o.light = ease(o.light, !this.lit ? rest : this.lit.has(key) ? 1 : theme.dim, motion.fade);
      if (o.hot === 0) return;
      moving = true;
      o.hot *= Math.exp(-dt * 1.9);
      if (o.hot < 0.01) o.hot = 0;
    };
    this.islands.forEach((o, id) => glow(id, o));
    this.items.forEach((o, key) => {
      glow(key, o);
      o.grown = ease(o.grown, o.toTall, motion.move);
      o.solid = ease(o.solid, o.toSolid, motion.move);
      const busy = o.want ? o.busy : 0;
      o.heat = ease(o.heat, busy, busy > o.heat ? motion.flare : motion.settle);
    });
    this.causeways.forEach((o, key) => glow(key, o));
    const [some, many] = CROWDED;
    const crowd = Math.min(1, Math.max(0, (this.bridges.size - some) / (many - some)));
    this.bridges.forEach((o, key) => {
      const within = this.items.get(o.from)?.island === this.items.get(o.to)?.island;
      glow(key, o, within ? 1 : 1 + (theme.bridge.crowded - 1) * crowd);
    });
    this.live(dt);
    return moving;
  }

  /** Jumps to the finished state. */
  finish(theme: Theme): void {
    while (this.step(1e6, theme));
    // Nothing rings on from before the jump.
    this.clock = 0;
  }
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Everything directly connected to an item or an island, itself included. Any part of a domain stands for all of it. */
export function connectedTo(atlas: Atlas, scene: Scene, selected: string): Set<string> {
  const picked = scene.islands.find((o) => o.id === selected && o.domain !== 'outside');
  const parts = new Set(scene.islands.filter((o) => o.domain === picked?.domain).map((o) => o.id));
  const own = new Set([selected, ...scene.items.filter((i) => parts.has(i.island)).map((i) => i.key)]);
  const lit = new Set([...own, ...parts]);
  const drawn = new Set(scene.bridges.map((b) => b.key));
  for (const { key, from, to } of atlas.links) {
    if (drawn.has(key) && (own.has(from) || own.has(to))) lit.add(key).add(from).add(to);
  }
  for (const item of scene.items) if (lit.has(item.key)) lit.add(item.island);
  return lit;
}
