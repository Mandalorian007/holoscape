import { captionAt, frameOf, pace, renamesBetween, stateAt, type Pace, type Replay, type ReplayState, type Span } from './index.ts';
import type { Box, Update } from '../view/index.ts';

const LONGEST = 80;
/** Seconds the camera takes to back away from the first island to all that arrive with it. */
const OPENING = 5;
/** Seconds a video stays on the finished map. */
const REST = 3;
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
  const domains = replay.frames ? Object.keys(replay.islands).filter((id) => !/#|^outside\./.test(id)).map((id) => ({ id })) : replay.atlas.domains;
  const colors = new Map([...(replay.frames ?? []), replay].flatMap(({ scene }) => scene.islands.map((i) => [i.id, i.color])));
  const marks = replay.steps.flatMap((_, step) => {
    const caption = captionAt(replay, step);
    if (!caption) return [];
    const moving = replay.steps[step]!.tidy ? [] : domains.filter(({ id }) => replay.islands[id]?.spans.some((span) => span.includes(step)));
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
    first: (replay.frames?.[0] ?? replay).scene.islands.find(({ id }) => id === first),
  };
}

/** How long a video of the film lasts, in seconds. */
export const lengthOf = ({ pace }: Film, speed: number): number => pace.seconds / speed + REST;

/** How far the opening is, 0 to 1. */
export const revealAt = ({ opening }: Film, time: number): number => Math.min(1, Math.max(0, time - opening) / OPENING);

/** What the view shows of a state. `over` is the end of the film, which is at rest. */
export function pictureOf({ replay, largest }: Film, { step, atlas, scene, items }: ReplayState, over: boolean, before = step): Update {
  const renamed = renamesBetween(replay, before, step);
  return {
    atlas,
    ...(renamed && { renamed }),
    scene,
    // Squared, so what is being worked on now stands out from what was.
    activity: new Map(over ? [] : [...items].map(([key, { heat }]) => [key, heat ** 2])),
    // By square root, so that small parts still differ from each other.
    sizes: new Map([...items].map(([key, { lines }]) => [key, Math.sqrt(Math.max(0, lines) / largest)])),
  };
}

/** `2026-01-05` becomes `Jan 5, 2026`. */
export function dayOf(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function lasting(ms: number): string {
  const months = Math.round(ms / (30.4 * DAY));
  return months > 1 ? `${months} months` : `${Math.round(ms / (7 * DAY))} weeks`;
}

/**
 * What the camera keeps in view: every place used so far, at its largest. The camera only ever backs
 * away, except when an island leaves for good: then its ground is let go. At the opening, `reveal` from 0 to 1 takes in the first islands one by one.
 */
export function frameAt({ replay, first }: Film, step: number, reveal = 1): Box[] {
  if (replay.frames) {
    const scene = frameOf(replay, step)?.scene;
    const near = (b: Box) => (first ? Math.hypot(b.x - first.x, b.z - first.z) : 0);
    const islands: Box[] = (scene?.islands ?? []).toSorted((a, b) => near(a) - near(b));
    if (reveal < 1) return islands.slice(0, 1 + Math.floor(reveal * islands.length));
    return [...islands, ...(scene?.bridges ?? []).map(({ points }) => around(points))];
  }
  const left = new Set<string>();
  const seen = replay.scene.islands.flatMap(({ id, y }) => {
    const life = replay.islands[id];
    if (!life || life.spans[0]![0] > step) return [];
    if (over(life.spans, step)) {
      left.add(id);
      return [];
    }
    const sizes = life.sizes.filter(({ from }) => from <= step);
    return around(sizes.flatMap(({ x, z, w, d }) => [[x - w / 2, y, z - d / 2], [x + w / 2, y, z + d / 2]]));
  });
  if (reveal < 1 && first) {
    const away = (b: Box) => Math.hypot(b.x - first.x, b.z - first.z);
    return seen.sort((a, b) => away(a) - away(b)).slice(0, 1 + Math.floor(reveal * seen.length));
  }
  const leads = new Map(replay.atlas.links.map(({ key, from, to }) => [key, [from, to]]));
  const bridges = replay.scene.bridges.filter(({ key }) => {
    const spans = replay.bridges[key]?.spans;
    if (!spans?.length || spans[0]![0] > step) return false;
    // A bridge that goes between islands that stay is no reason to move the camera.
    const lost = leads.get(key)?.some((end) => left.has(end) || left.has(end.split('.')[0]!));
    return !(lost && over(spans, step));
  });
  return [...seen, ...bridges.map(({ points }) => around(points))];
}

/** Whether something was gone before this step and never comes back. */
const over = (spans: Span[], step: number): boolean => (spans.at(-1)![1] ?? Infinity) < step;

function around(points: number[][]): Box {
  const [xs, ys, zs] = [0, 1, 2].map((axis) => points.map((p) => p[axis]!)) as [number[], number[], number[]];
  const [left, right, back, front] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  return { x: (left + right) / 2, y: Math.max(...ys), z: (back + front) / 2, w: right - left, d: front - back };
}

/** For showing a replay in a view of your own: gives what `view.update` takes, for any step. */
export function picturesOf(replay: Replay): (step: number) => Update {
  const film = filmOf(replay);
  return (step) => ({ ...pictureOf(film, stateAt(replay, step), false), frame: frameAt(film, step) });
}
