import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { filmGrown, type Moves } from '../grow/film.ts';
import { formatGround } from '../grow/format.ts';
import { grow, type Ask, type Grown, type Named } from '../grow/grow.ts';
import { readPast, SHAPES } from '../history/build.ts';
import type { About } from '../replay/types.ts';
import { put } from './files.ts';
import { namer, type Naming } from './names.ts';

/** Goes up when the same history would give a better map, so that maps in a library are drawn again. */
export const DRAWN = 2;

export interface GrowRepoOptions {
  home: string;
  name: string;
  /** Claude model that names things. Without one, folders name the map. */
  model?: string;
  /** The moment up to which history is known, ISO 8601. The map is only put in order after some quiet, so the date of the last commit holds that off. Now, when left out. */
  until?: string;
  say?: (words: string) => void;
}

export interface GrownRepo {
  grown: Grown;
  /** Every time the map was put in order, with what that took when it was done. */
  namings: Naming[];
  /** What this run spent, in dollars at API prices. */
  spent: number;
  /** Set when Claude could not be asked. The rest of the map goes by folder until the next run. */
  trouble?: { after: number; message: string };
  moves: { wide: Moves[]; tall: Moves[] };
  about: About;
}

/** A moment that is this many hours past belongs to history, where the map need not be put in order quite as often. */
const PAST = 24;
/** Steps since the last time, as a share of all before, that make such a moment worth a question. */
const FURTHER = 0.2;

/**
 * Replays a repo on a map that had to grow with it, step by step, with no knowledge of what comes later.
 * The repo is only read. Answers are kept, so that a later run gives the same map and pays only for what is new.
 */
export async function growRepo(repo: string, { home, name, model, until, say = () => {} }: GrowRepoOptions): Promise<GrownRepo> {
  const past = readPast(repo);
  const folder = join(home, name);
  const answers = join(folder, 'answers');
  mkdirSync(folder, { recursive: true });
  const namings: Naming[] = [];
  let spent = 0;
  let trouble: GrownRepo['trouble'];
  let lastAfter = 0;

  const kept = new Map<string, { named: Named; naming: Naming }>();
  try {
    for (const file of readdirSync(answers)) if (file.endsWith('.json')) kept.set(file.slice(0, -5), JSON.parse(readFileSync(join(answers, file), 'utf8')));
  } catch {} // None yet.
  const moments = new Set([...kept.values()].map(({ naming }) => `${naming.after} ${naming.date}`));

  const readme = ({ after }: Ask): string | undefined => {
    try {
      return execFileSync('git', ['-C', repo, 'show', `${past.commits[after - 1]!.hash}:README.md`], { stdio: ['ignore', 'pipe', 'ignore'] }).toString();
    } catch {
      return undefined;
    }
  };
  const ask = model === undefined ? undefined : namer(model, readme);
  const answer = async (question: Ask, quiet: boolean): Promise<Named | 'later' | undefined> => {
    const { files, uses, title: _, ...rest } = question;
    // The same question is never paid for twice.
    const key = createHash('sha256').update(JSON.stringify([model, rest, [...files.keys()], [...uses]])).digest('hex').slice(0, 16);
    const known = kept.get(key);
    if (known) {
      namings.push(known.naming);
      lastAfter = question.after;
      return known.named;
    }
    const old = Date.now() - Date.parse(question.date) > PAST * 3_600_000;
    if (!quiet || trouble || (old && lastAfter && question.after < lastAfter * (1 + FURTHER))) return 'later';
    if (!spent) say('Claude names and groups the map at quiet moments of the history. It gets file names, line counts, commit subjects and the README, but no code. To go by folders alone: --no-ai');
    try {
      const { named, naming } = await ask!(question);
      spent += naming.cost;
      if (!named) throw new Error('There was no map in the answer');
      mkdirSync(answers, { recursive: true });
      put(join(answers, `${key}.json`), JSON.stringify({ named, naming }));
      namings.push(naming);
      lastAfter = question.after;
      const parts = named.map.reduce((sum, d) => sum + d.parts.length, 0);
      say(`  ${naming.date.slice(0, 10)}, step ${naming.after} of ${past.commits.length}: ${named.map.length} domains, ${parts} parts (${naming.seconds} s)`);
      return named;
    } catch (error) {
      trouble = { after: question.after, message: (error as Error).message };
      return 'later';
    }
  };
  const grown = await grow(past.commits, past.blobs, {
    start: basename(repo),
    ...(ask && { name: answer, known: (after: number, date: string) => moments.has(`${after} ${date}`), until: until ?? new Date().toISOString() }),
  });
  const [wide, tall] = [filmGrown(grown, SHAPES.wide), filmGrown(grown, SHAPES.tall)];
  const line = grown.title ?? name;
  const about: About = {
    ...wordsOf(line, name),
    from: past.commits[0]!.date,
    to: past.commits.at(-1)!.date,
    steps: past.commits.length,
    domains: wide.replay.atlas.domains.length,
    drawn: DRAWN,
    grows: { ...(model !== undefined && { model }), ...(grown.next && { next: grown.next }) },
  };
  const note = 'This map writes itself, so changes made here are lost. To keep it by hand, copy it to holoscape.atlas in the repo.';
  put(join(folder, `${name}.atlas`), formatGround(grown.map, wide.replay.atlas.links, [line, note]));
  put(join(folder, 'repo.txt'), `${repo}\n`);
  put(join(folder, 'replay.json'), JSON.stringify(wide.replay));
  put(join(folder, 'tall.json'), JSON.stringify(tall.replay));
  // Last, because it says that the others are there.
  put(join(folder, 'about.json'), JSON.stringify(about));
  return { grown, namings, spent, ...(trouble && { trouble }), moves: { wide: wide.moves, tall: tall.moves }, about };
}

/** `Shop: sells things.` as a title and what it is about. */
export function wordsOf(line: string, name: string): Pick<About, 'title' | 'about'> {
  const [title = '', words = ''] = /^([^:]+):?\s*(.*)/.exec(line)?.slice(1) ?? [];
  return { title: title.trim() || name, about: words.trim().replace(/\.$/, '').replace(/^./, (c) => c.toUpperCase()) };
}
