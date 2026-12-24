import { layout, type Lock } from '../layout/index.ts';
import type { Scene } from '../layout/types.ts';
import type { BridgeLife, Frame, IslandLife, Replay, Span } from '../replay/types.ts';
import type { Grown } from './grow.ts';

/** How much farther away a map may look than one laid out afresh, before it is laid out again. Only when it is put in order. */
const SPRAWL = 1.35;
/** Domains that may have run out of room and spilled onto a second island before the same happens. */
const SPILLED = 1;

export interface Moves {
  step: number;
  /** Parts that were there before and after, and how many of those stand elsewhere now. */
  kept: number;
  moved: number;
  /** Whether everything was laid out again. */
  afresh: boolean;
}

/** Lays the growing map out for one screen. What has a place keeps it; only putting the map in order may move things. */
export function filmGrown({ steps, moments }: Grown, shape: number): { replay: Replay; moves: Moves[] } {
  let lock: Lock | undefined;
  const frames: Frame[] = [];
  const moves: Moves[] = [];
  for (const { from, atlas, renamed } of moments) {
    let next = layout(atlas, lock && renamed ? carry(lock, renamed) : lock, shape);
    if (renamed) {
      const fresh = layout(atlas, undefined, shape);
      const spilled = next.scene.islands.filter((i) => i.part > 1).length;
      const afresh = spilled > SPILLED || far(next.scene, shape) > SPRAWL * far(fresh.scene, shape);
      if (afresh) next = fresh;
      const old = new Map(frames.at(-1)?.scene.items.map((i) => [i.key, i]));
      const kept = next.scene.items.flatMap((i) => (old.has(renamed[i.key]!) ? [[i, old.get(renamed[i.key]!)!] as const] : []));
      moves.push({ step: from, kept: kept.length, moved: kept.filter(([a, b]) => Math.hypot(a.x - b.x, a.z - b.z) > 0.01).length, afresh });
    }
    lock = next.lock;
    frames.push({ from, atlas, scene: next.scene, ...(renamed && { renamed }) });
  }
  const end = frames.at(-1);
  if (!end || !lock) throw new Error('There is no code to draw yet');

  const [islands, items, bridges] = [{} as Record<string, IslandLife>, {} as Record<string, Span[]>, {} as Record<string, BridgeLife>];
  const live = (spans: Span[], step: number, there: boolean) => {
    const open = spans.length && spans.at(-1)![1] === undefined;
    if (there && !open) spans.push([step]);
    else if (!there && open) spans.at(-1)![1] = step;
  };
  const all = { islands: new Set<string>(), items: new Set<string>(), bridges: new Set<string>() };
  for (const { scene } of frames) {
    for (const i of scene.islands) all.islands.add(i.id);
    for (const i of scene.items) if (!i.key.startsWith('outside.')) all.items.add(i.key);
    for (const b of scene.bridges) all.bridges.add(b.key);
  }
  for (const id of all.islands) islands[id] = { spans: [], sizes: [] };
  for (const key of all.items) items[key] = [];
  for (const key of all.bridges) bridges[key] = { spans: [] };
  for (const { from, scene } of frames) {
    const there = new Set([...scene.islands.map((i) => i.id), ...scene.items.map((i) => i.key), ...scene.bridges.map((b) => b.key)]);
    for (const [id, { spans }] of [...Object.entries(islands), ...Object.entries(bridges)]) live(spans, from, there.has(id));
    for (const [key, spans] of Object.entries(items)) live(spans, from, there.has(key));
    for (const { id, x, z, w, d } of scene.islands) islands[id]!.sizes.push({ from, x, z, w, d });
  }
  return { replay: { version: 1, atlas: end.atlas, lock, scene: end.scene, islands, items, bridges, steps, frames }, moves };
}

/** How far away the camera has to be to take it all in. */
function far({ islands }: Scene, shape: number): number {
  const span = (a: 'x' | 'z', size: 'w' | 'd') => Math.max(...islands.map((i) => i[a] + i[size] / 2)) - Math.min(...islands.map((i) => i[a] - i[size] / 2));
  return Math.max(span('x', 'w') / shape, span('z', 'd') * 0.65);
}

/** The lock with new names: a part or domain that is still the same stays where it is. */
export function carry(lock: Lock, renamed: Record<string, string>): Lock {
  const now = new Map(Object.entries(renamed).map(([to, from]) => [from, to]));
  const domain = (id: string) => id.split('#')[0]!;
  const island = (id: string) => {
    if (id.startsWith('outside.')) return id;
    const to = now.get(domain(id));
    return to && to + id.slice(domain(id).length);
  };
  const item = (key: string) => (key.startsWith('outside.') ? key : now.get(key));
  const table = <T>(of: Record<string, T>, name: (id: string) => string | undefined, change: (v: T) => T | undefined = (v) => v) =>
    Object.fromEntries(
      Object.entries(of).flatMap(([id, v]) => {
        const [to, value] = [name(id), change(v)];
        return to && value ? [[to, value]] : [];
      }),
    );
  return {
    version: 1,
    rows: lock.rows,
    plots: table(lock.plots, island),
    items: table(lock.items, item, (at) => {
      const plot = island(at.plot);
      return plot ? { ...at, plot } : undefined;
    }),
    // Lanes are laid again: with so much changing, old ones would lead around things that are gone.
    routes: {},
    gone: { plots: {}, items: {}, routes: {} },
  };
}
