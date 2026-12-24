import type { Lane, Live, LiveFile } from './types.ts';
import { STALE } from './picture.ts';

/** Something that happened in open work: an edit to one file, or a commit. */
export interface Moment {
  lane: Lane;
  /** The file that was edited. Left out for a commit. */
  file?: LiveFile;
  /** Subject of the commit. */
  commit?: string;
  /** The parts it happened in. */
  items: string[];
}

export interface Playback {
  /** The latest state of the work. What is new in it waits for its turn. */
  take(live: Live): void;
  /** Lets the next thing happen, and tells what it was. */
  next(): Moment | undefined;
  /** Goes back to before the open work, to see it happen again. */
  rewind(): void;
  /** How many things still wait. */
  readonly waiting: number;
  /** The work as far as it has been played. Give this to `livePictures`. */
  readonly live: Live | undefined;
}

type Turn = { lane: string; path: string } | { lane: string; commit: string; items: string[] };
/** Most edits played when catching up. Older ones are simply there. */
const MOST = 40;

/**
 * Plays open work like a film: edits happen one after another, in the order they were made, however they arrived.
 * Git only knows the last change to a file, so what happened before anyone looked is one edit for each file.
 */
export function playback(): Playback {
  let latest: Live | undefined;
  let turns: Turn[] = [];
  /** Files as they were last played, by worktree and path. */
  let played = new Map<string, LiveFile>();
  const id = (lane: string, path: string) => `${lane}\n${path}`;
  const find = (lane: string, path: string) => latest?.lanes.find((l) => l.id === lane)?.files.find((f) => f.path === path);
  const isEdit = (file: LiveFile, before: LiveFile | undefined) =>
    !file.committed && !(before && before.at === file.at && before.added === file.added && before.removed === file.removed && before.status === file.status);

  /** Lines up the files that differ from what was played. The rest counts as seen. */
  function line(live: Live, from: ReadonlyMap<string, LiveFile>): Turn[] {
    const edits = live.lanes
      .flatMap((lane) => lane.files.map((file) => ({ lane: lane.id, path: file.path, file })))
      .filter(({ lane, path, file }) => live.now - file.at < STALE && isEdit(file, from.get(id(lane, path))))
      .sort((a, b) => a.file.at - b.file.at || (a.path < b.path ? -1 : 1))
      .slice(-MOST);
    const waiting = new Set(edits.map((e) => id(e.lane, e.path)));
    played = new Map(
      live.lanes.flatMap((lane) =>
        lane.files.flatMap((file): [string, LiveFile][] => {
          const key = id(lane.id, file.path);
          const as = waiting.has(key) ? from.get(key) : file;
          return as ? [[key, as]] : [];
        }),
      ),
    );
    return edits.map(({ lane, path }) => ({ lane, path }));
  }

  return {
    take(live) {
      const before = latest;
      const commits = live.lanes.flatMap((lane): Turn[] => {
        const was = before?.lanes.find((l) => l.id === lane.id);
        if (!was || was.head.hash === lane.head.hash) return [];
        const open = new Set(lane.files.filter((f) => !f.committed).map((f) => f.path));
        const items = was.files.filter((f) => !f.committed && !open.has(f.path)).flatMap((f) => f.items);
        return items.length ? [{ lane: lane.id, commit: lane.head.subject, items: [...new Set(items)] }] : [];
      });
      const kept = turns.filter((t) => 'commit' in t);
      latest = live;
      turns = [...kept, ...commits, ...line(live, played)];
    },
    next() {
      for (let turn = turns.shift(); turn; turn = turns.shift()) {
        const { lane: name } = turn;
        const lane = latest!.lanes.find((l) => l.id === name);
        if (!lane) continue;
        if ('commit' in turn) return { lane, commit: turn.commit, items: turn.items };
        const file = find(name, turn.path);
        if (!file) continue;
        played.set(id(name, turn.path), file);
        return { lane, file, items: file.items };
      }
      return undefined;
    },
    rewind() {
      if (latest) turns = line(latest, new Map());
    },
    get waiting() {
      return turns.length;
    },
    get live() {
      if (!latest || !turns.some((t) => 'path' in t)) return latest;
      const lines = { ...latest.lines };
      const seen = new Set<string>();
      const lanes = latest.lanes.map((lane) => ({
        ...lane,
        files: lane.files.flatMap((file) => {
          const as = played.get(id(lane.id, file.path));
          for (const key of file.items) {
            if (as) seen.add(key);
            if (as !== file) lines[key] = Math.max(0, (lines[key] ?? 0) - (file.added - file.removed) + (as ? as.added - as.removed : 0));
          }
          return as ? [{ ...as, items: file.items }] : [];
        }),
      }));
      // A part that is only in open work arrives with its first file.
      const absent = new Set(Object.keys(latest.loose).filter((key) => !seen.has(key)));
      const { domains, outside, links } = latest.atlas;
      const atlas = !absent.size ? latest.atlas : {
        domains: domains.map((d) => ({ ...d, items: d.items.filter((i) => !absent.has(i.key)) })).filter((d) => d.items.length),
        outside,
        links: links.filter((l) => !absent.has(l.from) && !absent.has(l.to)),
      };
      return { ...latest, atlas, lines, lanes };
    },
  };
}
