import type { Scene } from '../layout/types.ts';
import { displayName } from '../view/names.ts';
import type { ChangeKind, Replay, Span } from './types.ts';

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
  /** Only what is alive, at the same places in every frame. */
  scene: Scene;
  /** Every living item, by key. */
  items: Map<string, ItemState>;
  /** Islands, items and bridges this step touched, by id. What is `gone` was still in the scene one step before. */
  now: Map<string, { kind: ChangeKind; added: number; removed: number }>;
}

export const aliveAt = (spans: Span[] | undefined, step: number): boolean =>
  !!spans?.some(([born, gone]) => born <= step && (gone === undefined || step < gone));

const COOLING = 0.8;

/** The frame after `step` landed. Step -1 is the empty map before the first commit. Pure, and cheap enough to scrub. */
export function stateAt(replay: Replay, step: number): ReplayState {
  const { scene, islands, items: lives, bridges, steps } = replay;
  const live = (spans: Span[] | undefined) => aliveAt(spans, step);

  const items = new Map<string, ItemState>();
  const now: ReplayState['now'] = new Map();
  steps.slice(0, step + 1).forEach(({ changes }, i) => {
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

  return {
    step,
    ...(steps[step] && { date: steps[step].date, subject: steps[step].subject }),
    scene: {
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
  const lives = replay.atlas.domains.map(({ id }) => ({ id, spans: replay.islands[id]?.spans ?? [] }));
  return {
    born: lives.filter(({ spans }) => spans.some(([born]) => born === step)),
    gone: lives.filter(({ spans }) => spans.some(([, gone]) => gone === step)),
  };
}

/** One line for a step where a domain appears or disappears; otherwise nothing. */
export function captionAt(replay: Replay, step: number): string | undefined {
  const { born, gone } = domainsMoving(replay, step);
  const back = born.filter(({ spans }) => spans[0]![0] < step);
  const fresh = born.filter((d) => !back.includes(d));
  const say = (domains: { id: string }[], one: string, many: string) =>
    domains.length ? [`${list(domains.map((d) => displayName(d.id)), 9)} ${domains.length > 1 ? many : one}`] : [];
  // With one arrival there is room to say what came with it.
  const only = fresh.length === 1 && !back.length && !gone.length ? fresh[0]!.id : undefined;
  const parts = (replay.steps[step]?.changes ?? []).filter(([key, kind]) => kind === 'born' && key.split('.')[0] === only);
  const start = say(fresh, 'appears', 'appear').map((s) => (parts.length ? `${s} with ${list(parts.map(([key]) => itemName(key)))}` : s));
  return [...start, ...say(back, 'returns', 'return'), ...say(gone, 'is gone', 'are gone')].join('. ') || undefined;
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
