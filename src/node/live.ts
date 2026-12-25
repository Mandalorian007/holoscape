import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { Worker } from 'node:worker_threads';
import type { Live, Places } from '../live/types.ts';
import { filmOf } from '../replay/film.ts';
import type { About, Replay } from '../replay/types.ts';
import { DRAWN } from './grow.ts';
import { defaultHome, type AddOptions } from './library.ts';
import { watchRepo, type WatchedMap, type Watcher } from './watch.ts';

export interface FollowOptions {
  /** Folder that holds the library. `defaultHome()` when left out. */
  home?: string;
  /** Name in the library. The name of the repo's own folder when left out. */
  name?: string;
  /** Claude model that names the map, for a repo that is new to the library or to use another from now on. A map that is gone from the library is made again without names, unless this or `ai` is given. */
  model?: string;
  /** `false` lets the map go by folders alone. Nothing is sent anywhere. */
  ai?: boolean;
  /** Hears of every difference in the work, and of the state at the start. */
  onChange: (live: Live) => void;
  /** Hears when the replay in the library was brought up to date. */
  onHistory?: (about: About) => void;
  /** Hears of trouble. Following goes on. */
  onError?: (error: Error) => void;
  /** Hears what is going on. */
  say?: (words: string) => void;
}

export type Follower = Watcher;

/** Milliseconds between looks at whether the map is behind. */
const EVERY = 3000;
const MINUTE = 60_000;
/** Without an edit for this long, the work is quiet enough to put the map in order. */
const STILL = 2 * MINUTE;
/** After this long without a commit, the map is put in order even while someone edits. */
const LONG = 240 * MINUTE;
/** When something went wrong, it is tried again after this long. */
const AGAIN = 60 * MINUTE;

/** Runs under way, by folder. Two that write the same files would get in each other's way. */
const running = new Map<string, Promise<unknown>>();

function bringUpToDate(repo: string, options: AddOptions & { home: string; name: string }, say: (words: string) => void): Promise<{ about: About; trouble?: string }> {
  const folder = join(options.home, options.name);
  const run = async () =>
    new Promise<{ about: About; trouble?: string }>((done, fail) => {
      const worker = new Worker(new URL(`./worker${extname(import.meta.url)}`, import.meta.url), { workerData: { repo, options } });
      worker.on('message', (message: { words?: string; done?: { about: About; trouble?: string } }) => (message.done ? done(message.done) : say(message.words!)));
      worker.on('error', fail);
      worker.on('exit', () => fail(new Error('Bringing the map up to date stopped halfway')));
    });
  const turn = (running.get(folder) ?? Promise.resolve()).catch(() => {}).then(run);
  running.set(folder, turn);
  const over = () => running.get(folder) === turn && running.delete(folder);
  turn.then(over, over);
  return turn;
}

/**
 * Follows the work in a repo and keeps its map and replay in the library up to date: with every commit on the main
 * branch, and, for a map that grows by itself, by putting it in order when the work is quiet. The repo is only read.
 */
export function followRepo(where: string, options: FollowOptions): Follower {
  const { home = defaultHome(), onChange, onHistory = () => {}, onError = () => {}, say = () => {} } = options;
  const repo = execFileSync('git', ['-C', where, 'rev-parse', '--show-toplevel'], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  const name = (options.name ?? basename(repo)).replace(/[^\w.-]+/g, '-').replace(/^\.+/, '');
  const at = (file: string) => join(home, name, file);
  const choice: AddOptions = { ...(options.model !== undefined && { model: options.model }), ...(options.ai !== undefined && { ai: options.ai }) };

  /** Whether the library never had this repo. Only then does following it ask for names. */
  let isNew = !existsSync(join(home, name));
  /** Who names the map: as asked here, or else as before. A map that is gone starts over without names, since nobody asked for them again. */
  function naming(): AddOptions {
    if (isNew || Object.keys(choice).length) return choice;
    try {
      const { grows } = JSON.parse(readFileSync(at('about.json'), 'utf8')) as About;
      if (grows?.model !== undefined) return { model: grows.model };
    } catch {} // Gone, or cut short.
    return { ai: false };
  }

  let changed = 0;
  let map: (WatchedMap & { about: About; tip: string }) | undefined;
  /** The map in the library. Read again when it is a new one. */
  function mapNow(): typeof map {
    try {
      const { mtimeMs } = statSync(at('about.json'));
      if (mtimeMs === changed) return map;
      const about = JSON.parse(readFileSync(at('about.json'), 'utf8')) as About;
      const [wide, tall] = ['replay.json', 'tall.json'].map((file) => JSON.parse(readFileSync(at(file), 'utf8')) as Replay) as [Replay, Replay];
      const tip = wide.steps.findLast((s) => !s.tidy)?.hash ?? '';
      map = { atlas: readFileSync(at(`${name}.atlas`), 'utf8'), grows: !!about.grows, places: placesOf(wide, tall, about.drawn), about, tip };
      changed = mtimeMs;
    } catch {} // Not in the library yet, or on its way there.
    return map;
  }

  const watcher = watchRepo(repo, { map: () => mapNow() ?? { atlas: '', grows: true }, onChange, onError });

  let closed = false;
  let busy = false;
  let tried = '';
  let wait = 0;
  async function look(): Promise<void> {
    const live = watcher.latest();
    if (closed || busy || !live) return;
    const known = mapNow();
    if (known) isNew = false;
    const now = Date.now();
    const behind = !known || (known.about.grows && known.about.drawn !== DRAWN) || !live.main.hash.startsWith(known.tip);
    const edited = lastEdit(live);
    const calm = now - edited > STILL || now - live.main.at > LONG;
    const next = known?.about.grows?.next;
    const due = calm && next !== undefined && now >= Date.parse(next);
    if (!behind && !due) return;
    // What failed at this very commit is left alone for a while.
    if (now < wait && tried === `${live.main.hash} ${behind}`) return;
    busy = true;
    tried = `${live.main.hash} ${behind}`;
    wait = now + AGAIN;
    try {
      const { about, trouble } = await bringUpToDate(repo, { home, name, ...naming(), ...(!calm && { until: new Date(live.main.at).toISOString() }) }, say);
      if (trouble) say(`The map could not be put in order: ${trouble}`);
      if (!closed) onHistory(about);
    } catch (error) {
      if (!closed) onError(error as Error);
    } finally {
      busy = false;
    }
  }
  const timer = setInterval(() => void look(), EVERY);
  return {
    latest: () => watcher.latest(),
    close() {
      closed = true;
      clearInterval(timer);
      watcher.close();
    },
  };
}

/** When a file was last edited. There can be more files than a call takes arguments. */
export function lastEdit({ lanes }: Pick<Live, 'lanes'>): number {
  let last = 0;
  for (const { files } of lanes) for (const { at } of files) last = Math.max(last, at);
  return last;
}

function placesOf(wide: Replay, tall: Replay, drawn?: number): Places {
  const orders = wide.steps.flatMap((s) => (s.tidy ? [JSON.stringify([s.date, s.tidy.renamed])] : []));
  // The same order drawn another way has other places.
  const way = drawn === DRAWN ? '' : `-${drawn ?? 1}`;
  const id = (n: number) => (n ? createHash('sha256').update(orders.slice(0, n).join()).digest('hex').slice(0, 12) : 'start') + way;
  // What is gone needs no place.
  const lock = ({ lock }: Replay) => ({ ...lock, gone: { plots: {}, items: {}, routes: {} } });
  const n = orders.length;
  return { id: id(n), ...(n && { before: id(n - 1), renamed: wide.steps.findLast((s) => s.tidy)!.tidy!.renamed }), largest: filmOf(wide).largest, wide: lock(wide), tall: lock(tall) };
}
