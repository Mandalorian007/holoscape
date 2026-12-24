import type { Atlas } from '../atlas/types.ts';
import type { Scene } from '../layout/types.ts';
import { displayName } from '../atlas/names.ts';
import type { ChangeKind, Frame, Replay, Span } from './types.ts';

export interface ItemState {
  /** Lines in its files at this step. */
  lines: number;
  /** Steps that have touched it so far. */
  touched: number;
  /** 0 to 1: how busy it has been lately. Fades as other steps go by. */
  heat: number;
}

export interface ReplayState {
  step: number;
  date?: string;
  subject?: string;
  /** The map as it is at this step. */
  atlas: Atlas;
  /** Only what is alive, at the same places in every frame. */
  scene: Scene;
  /** Every living item, by key. */
  items: Map<string, ItemState>;
  /** Islands, items and bridges this step touched, by id. What is `gone` was still in the scene one step before. */
  now: Map<string, { kind: ChangeKind; added: number; removed: number }>;
}

export const aliveAt = (spans: Span[] | undefined, step: number): boolean =>
  !!spans?.some(([born, gone]) => born <= step && (gone === undefined || step < gone));

/** What each part and domain at one step was called at an earlier one, if the map was put in order between them. */
export function renamesBetween({ steps }: Replay, before: number, step: number): Record<string, string> | undefined {
  let names: Record<string, string> | undefined;
  for (let i = Math.max(0, before + 1); i <= step; i++) {
    const { renamed } = steps[i]!.tidy ?? {};
    if (!renamed) continue;
    const older = names;
    names = older ? Object.fromEntries(Object.entries(renamed).flatMap(([now, then]) => (older[then] ? [[now, older[then]]] : []))) : renamed;
  }
  return names;
}

/** The map in force at a step, when it changes over time. */
export const frameOf = (replay: Replay, step: number): Frame | undefined => replay.frames?.findLast((f) => f.from <= step);

const EMPTY: Scene = { islands: [], items: [], bridges: [], causeways: [] };
const COOLING = 0.8;

/** The frame after `step` landed. Step -1 is the empty map before the first commit. Pure, and cheap enough to scrub. */
export function stateAt(replay: Replay, step: number): ReplayState {
  const { scene, islands, items: lives, bridges, steps } = replay;
  const live = (spans: Span[] | undefined) => aliveAt(spans, step);

  const items = new Map<string, ItemState>();
  const now: ReplayState['now'] = new Map();
  steps.slice(0, step + 1).forEach(({ changes, tidy }, i) => {
    if (tidy) {
      const old = new Map(items);
      items.clear();
      for (const [key, lines] of Object.entries(tidy.lines)) {
        const was = old.get(tidy.renamed[key] ?? '');
        items.set(key, { lines, touched: was?.touched ?? 1, heat: was?.heat ?? 0 });
      }
    }
    for (const [key, kind, added, removed] of changes) {
      const was = kind === 'born' ? undefined : items.get(key);
      const push = Math.min(1, 0.25 + Math.log2(1 + added + removed) / 12);
      const heat = Math.min(1, (was?.heat ?? 0) + push * COOLING ** (step - i));
      items.set(key, { lines: (was?.lines ?? 0) + added - removed, touched: (was?.touched ?? 0) + 1, heat });
      if (kind === 'gone') items.delete(key);
      if (i === step) now.set(key, { kind, added, removed });
    }
  });

  const note = (id: string, spans: Span[]) => {
    if (spans.some(([born]) => born === step)) now.set(id, { kind: 'born', added: 0, removed: 0 });
    else if (spans.some(([, gone]) => gone === step)) now.set(id, { kind: 'gone', added: 0, removed: 0 });
  };
  for (const [id, { spans }] of Object.entries(islands)) note(id, spans);
  for (const [key, { spans }] of Object.entries(bridges)) note(key, spans);

  const frame = frameOf(replay, step);
  return {
    step,
    atlas: replay.frames ? (frame?.atlas ?? { domains: [], outside: [], links: [] }) : replay.atlas,
    ...(steps[step] && { date: steps[step].date, subject: steps[step].subject }),
    scene: replay.frames ? (frame?.scene ?? EMPTY) : {
      islands: scene.islands
        .filter(({ id }) => live(islands[id]?.spans))
        .map((island) => {
          const { from: _, ...size } = islands[island.id]!.sizes.findLast((s) => s.from <= step)!;
          return { ...island, ...size };
        }),
      // An outside service is there while a bridge leads to it, just like its island.
      items: scene.items.filter(({ key, island }) => live(lives[key] ?? islands[island]?.spans)),
      bridges: scene.bridges.filter(({ key }) => live(bridges[key]?.spans)),
      causeways: scene.causeways.filter(({ key }) => live(islands[key]?.spans)),
    },
    items,
    now,
  };
}

const list = (names: string[], most = 3): string => {
  const shown = names.length > most ? [...names.slice(0, most), `${names.length - most} more`] : names;
  return shown.length < 2 ? shown.join('') : `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`;
};

/** Domains that appear or disappear at a step. Annexes and outside services do not count. */
function domainsMoving(replay: Replay, step: number) {
  const ids = replay.frames ? Object.keys(replay.islands).filter((id) => !/#|^outside\./.test(id)) : replay.atlas.domains.map((d) => d.id);
  const lives = ids.map((id) => ({ id, spans: replay.islands[id]?.spans ?? [] }));
  return {
    born: lives.filter(({ spans }) => spans.some(([born]) => born === step)),
    gone: lives.filter(({ spans }) => spans.some(([, gone]) => gone === step)),
  };
}

/** One line for a step where a domain appears or disappears; otherwise nothing. */
export function captionAt(replay: Replay, step: number): string | undefined {
  const tidy = replay.steps[step]?.tidy;
  if (tidy) {
    const names = Object.entries(tidy.renamed).filter(([to]) => !to.includes('.'));
    const changed = names.filter(([to, from]) => to !== from).map(([to, from]) => `${displayName(from)} is now ${displayName(to)}`);
    const ids = frameOf(replay, step)!.atlas.domains.map((d) => d.id).filter((id) => !tidy.renamed[id]);
    const fresh = ids.length ? [`New: ${list(ids.map(displayName), 9)}`] : [];
    return ['Map put in order', ...(changed.length ? [list(changed, 3)] : []), ...fresh].join('. ');
  }
  const { born, gone } = domainsMoving(replay, step);
  const back = born.filter(({ spans }) => spans[0]![0] < step);
  const fresh = born.filter((d) => !back.includes(d));
  const say = (domains: { id: string }[], what: string) =>
    domains.length ? [`${what}: ${list(domains.map((d) => displayName(d.id)), 9)}`] : [];
  // With one arrival there is room to say what came with it.
  const only = fresh.length === 1 && !back.length && !gone.length ? fresh[0]!.id : undefined;
  const parts = (replay.steps[step]?.changes ?? []).filter(([key, kind]) => kind === 'born' && key.split('.')[0] === only);
  const start = say(fresh, fresh.length > 1 ? 'New domains' : 'New domain').map((s) => (parts.length ? `${s}, with ${list(parts.map(([key]) => itemName(key)))}` : s));
  return [...start, ...say(back, 'Back'), ...say(gone, 'Gone')].join('. ') || undefined;
}

const itemName = (key: string) => displayName(key.slice(key.indexOf('.') + 1));

/** One line on what a step did to the map: what is new or gone, or else what it worked on most. */
export function activityAt(replay: Replay, step: number): string | undefined {
  const changes = replay.steps[step]?.changes ?? [];
  const named = (kind: ChangeKind) => changes.filter((c) => c[1] === kind).map(([key]) => itemName(key));
  const [born, gone] = [named('born'), named('gone')];
  if (born.length || gone.length) return [born.length && `New: ${list(born)}`, gone.length && `Gone: ${list(gone)}`].filter(Boolean).join('. ');
  const busiest = changes.toSorted((a, b) => b[2] + b[3] - a[2] - a[3])[0];
  if (!busiest) return undefined;
  const [key, , added, removed] = busiest;
  const more = changes.length > 1 ? ` and ${changes.length - 1} more` : '';
  return `${displayName(key.split('.')[0]!)}, ${itemName(key)} +${added} −${removed}${more}`;
}
