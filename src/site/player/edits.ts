import type { FileChange, Replay } from '../../replay/index.ts';
import { shortName } from '../../atlas/names.ts';
import type { Pace } from '../../replay/index.ts';
import type { Note } from '../../view/index.ts';

/** Seconds a file stays up after its step landed, and the part of that it spends fading. */
const HOLD = 2.2;
const FADE = 0.5;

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
  const edits: Edit[] = [];
  // From the latest back, so that a part can be followed through the names it had before.
  let names = new Map([...items].map((key) => [key, key]));
  for (let i = step; i >= 0; i--) {
    const { changes, tidy } = replay.steps[i] ?? { changes: [] };
    for (const [key, , , , files] of changes.toReversed()) if (names.has(key) && files?.length) edits.push({ step: i, item: names.get(key)!, files });
    if (tidy) names = new Map([...names].flatMap(([then, now]) => (tidy.renamed[then] ? [[tidy.renamed[then], now]] : [])));
  }
  return edits;
}
