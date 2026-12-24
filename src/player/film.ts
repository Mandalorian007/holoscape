import { captionAt, pace, type Pace, type Replay } from '../replay/index.ts';
import type { Box } from '../view/index.ts';

const LONGEST = 80;
const DAY = 24 * 3600 * 1000;
/** A pause in the work this long is worth pointing out. */
const QUIET = 21 * DAY;

/** A step where a domain appears or goes. */
export interface Mark {
  step: number;
  caption: string;
  /** Color slots of the domains involved. */
  colors: number[];
}

/** What the player needs to know about a replay, worked out once. */
export interface Film {
  replay: Replay;
  pace: Pace;
  marks: Mark[];
  /** Steps that follow a long pause, with how long it was, in words. */
  gaps: Map<number, string>;
  /** When the map stops being empty, in seconds, and the island the camera opens on. */
  opening: number;
  first?: Box;
  /** Most lines any item ever had. */
  largest: number;
}

export function filmOf(replay: Replay): Film {
  const natural = pace(replay);
  const { domains } = replay.atlas;
  const colors = new Map(replay.scene.islands.map((i) => [i.id, i.color]));
  const marks = replay.steps.flatMap((_, step) => {
    const caption = captionAt(replay, step);
    if (!caption) return [];
    const moving = domains.filter(({ id }) => replay.islands[id]?.spans.some((span) => span.includes(step)));
    return [{ step, caption, colors: moving.map(({ id }) => colors.get(id) ?? 0) }];
  });
  const gaps = new Map<number, string>();
  replay.steps.forEach(({ date }, i) => {
    const rest = i ? Date.parse(date) - Date.parse(replay.steps[i - 1]!.date) : 0;
    if (rest >= QUIET) gaps.set(i, `${lasting(rest)} later`);
  });
  const timing = natural.seconds > LONGEST ? pace(replay, LONGEST) : natural;
  const birth = (id: string) => replay.islands[id]?.spans[0]?.[0] ?? Infinity;
  const first = domains.map(({ id }) => id).reduce((a, b) => (birth(b) < birth(a) ? b : a), domains[0]?.id ?? '');
  let largest = 1;
  const lines = new Map<string, number>();
  for (const [key, kind, added, removed] of replay.steps.flatMap((s) => s.changes)) {
    const now = (kind === 'born' ? 0 : (lines.get(key) ?? 0)) + added - removed;
    lines.set(key, now);
    largest = Math.max(largest, now);
  }
  return {
    replay,
    largest,
    pace: timing,
    marks,
    gaps,
    opening: timing.starts[birth(first)] ?? 0,
    first: replay.scene.islands.find(({ id }) => id === first),
  };
}

function lasting(ms: number): string {
  const months = Math.round(ms / (30.4 * DAY));
  return months > 1 ? `${months} months` : `${Math.round(ms / (7 * DAY))} weeks`;
}

/**
 * What the camera keeps in view: every place used so far, at its largest. It only ever grows,
 * so the camera only ever backs away. At the opening, `reveal` from 0 to 1 takes in the first islands one by one.
 */
export function frameAt({ replay, first }: Film, step: number, reveal = 1): Box[] {
  const seen = replay.scene.islands.flatMap(({ id, y }) => {
    const life = replay.islands[id];
    if (!life || life.spans[0]![0] > step) return [];
    const sizes = life.sizes.filter(({ from }) => from <= step);
    return around(sizes.flatMap(({ x, z, w, d }) => [[x - w / 2, y, z - d / 2], [x + w / 2, y, z + d / 2]]));
  });
  if (reveal < 1 && first) {
    const away = (b: Box) => Math.hypot(b.x - first.x, b.z - first.z);
    return seen.sort((a, b) => away(a) - away(b)).slice(0, 1 + Math.floor(reveal * seen.length));
  }
  const bridges = replay.scene.bridges.filter(({ key }) => (replay.bridges[key]?.spans[0]?.[0] ?? Infinity) <= step);
  return [...seen, ...bridges.map(({ points }) => around(points))];
}

function around(points: number[][]): Box {
  const [xs, ys, zs] = [0, 1, 2].map((axis) => points.map((p) => p[axis]!)) as [number[], number[], number[]];
  const [left, right, back, front] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  return { x: (left + right) / 2, y: Math.max(...ys), z: (back + front) / 2, w: right - left, d: front - back };
}
