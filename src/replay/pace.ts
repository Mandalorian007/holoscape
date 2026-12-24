import type { Replay, Span } from './types.ts';

export interface Pace {
  /** Length of the whole film. */
  seconds: number;
  /** When each step lands, in seconds. */
  starts: number[];
}

/** Seconds on screen. A new domain gets the time its island needs to be built (docs/visual-language.md). */
const HOLD = { domain: 2.8, item: 1.3, bridge: 0.7, touch: 0.1, perDoubling: 0.022, quietWeek: 0.5 };
const LONGEST = 90;
const WEEK = 7 * 24 * 3600 * 1000;

/** Small commits rush by and moments that change the architecture linger. Pass `seconds` for an exact length. */
export function pace(replay: Replay, seconds?: number): Pace {
  const moments = (lives: Span[][]) => new Set(lives.flat(2).filter((n) => n !== undefined));
  const ids = replay.frames ? Object.keys(replay.islands) : replay.atlas.domains.map((d) => d.id);
  const domains = moments(ids.map((id) => replay.islands[id]?.spans ?? []));
  const items = moments(Object.values(replay.items));
  const bridges = moments(Object.values(replay.bridges).map((b) => b.spans));

  const holds = replay.steps.map(({ date, changes }, i) => {
    const lines = changes.reduce((sum, [, , added, removed]) => sum + added + removed, 0);
    const before = replay.steps[i - 1];
    // Time passing is worth a beat, but a gap of months is not worth months.
    const rest = before && Date.parse(date) - Date.parse(before.date) > WEEK ? HOLD.quietWeek : 0;
    if (domains.has(i)) return rest + HOLD.domain;
    if (items.has(i)) return rest + HOLD.item;
    if (bridges.has(i)) return rest + HOLD.bridge;
    return rest + HOLD.touch + HOLD.perDoubling * Math.log2(1 + lines);
  });
  const natural = holds.reduce((a, b) => a + b, 0);
  const scale = natural ? (seconds ?? Math.min(natural, LONGEST)) / natural : 1;
  let at = 0;
  const starts = holds.map((hold) => {
    const start = at;
    at += hold * scale;
    return start;
  });
  return { seconds: at, starts };
}

/** The step showing at a playback time, and how far through its turn it is, from 0 to 1. */
export function stepAt({ seconds, starts }: Pace, time: number): { step: number; progress: number } {
  const step = starts.findLastIndex((start) => start <= time);
  if (step < 0) return { step, progress: 0 };
  const end = starts[step + 1] ?? seconds;
  return { step, progress: Math.min(1, (time - starts[step]!) / (end - starts[step]! || 1)) };
}
