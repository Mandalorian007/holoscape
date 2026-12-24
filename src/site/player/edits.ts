import type { FileChange, Replay } from '../../replay/index.ts';
import type { Pace } from '../../replay/index.ts';
import type { Note } from '../../view/index.ts';

/** Seconds a file stays up after its step landed, and the part of that it spends fading. */
const HOLD = 2.2;
const FADE = 0.5;

/** Names that say nothing without their folder. */
const COMMON = /^(index|page|route|layout|actions?|types|utils?|schema|main|mod|__init__|loading|error)\.\w+$/;

/** `app/rosters/page.tsx` becomes `rosters/page.tsx`, and `lib/planner.ts` becomes `planner.ts`. */
export function shortName(path: string): string {
  const parts = path.split('/');
  // A folder that is a parameter, like `[id]`, says nothing either.
  let from = parts.length - 1;
  if (COMMON.test(parts[from]!)) while (from > 0 && /^[[(]/.test(parts[--from]!));
  return parts.slice(from).join('/');
}

function noteOf(item: string, files: FileChange[] | undefined, opacity: number): Note[] {
  const first = files?.[0];
  if (!first) return [];
  const [path, added, removed] = first;
  return [{ item, file: shortName(path), added, removed, more: files.length - 1, opacity }];
}

/** The files to show above their items. At rest, those of one step. */
export function notesAt(replay: Replay, step: number, most: number): Note[] {
  const changes = replay.steps[step]?.changes ?? [];
  return changes
    .toSorted((a, b) => b[2] + b[3] - a[2] - a[3])
    .flatMap(([key, , , , files]) => noteOf(key, files, 1))
    .slice(0, most);
}

/** While playing, a file stays up long enough to read, also when many steps go by. One per item, the latest first. */
export function notesDuring(replay: Replay, { starts }: Pace, time: number, speed: number, most: number): Note[] {
  const notes = new Map<string, Note>();
  for (let step = starts.findLastIndex((s) => s <= time); step >= 0 && notes.size < most; step--) {
    const age = (time - starts[step]!) / speed;
    if (age > HOLD) break;
    const opacity = Math.round(Math.min(1, (HOLD - age) / FADE) * 10) / 10;
    for (const note of notesAt(replay, step, most)) {
      if (!notes.has(note.item) && notes.size < most) notes.set(note.item, { ...note, opacity });
    }
  }
  return [...notes.values()];
}

export interface Edit {
  step: number;
  item: string;
  files: FileChange[];
}

/** Everything done to these items up to a step, the latest first. */
export function editsOf(replay: Replay, items: ReadonlySet<string>, step: number): Edit[] {
  return replay.steps
    .slice(0, step + 1)
    .flatMap(({ changes }, i) => changes.flatMap(([item, , , , files]) => (items.has(item) && files?.length ? [{ step: i, item, files }] : [])))
    .reverse();
}
