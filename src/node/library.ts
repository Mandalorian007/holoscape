import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { build, readPast, type Built } from '../history/build.ts';
import { draft, draftGone, percent } from '../map/draft.ts';
import type { Lock } from '../layout/index.ts';
import type { About, Replay } from '../replay/types.ts';
import { REPO_MAP } from './watch.ts';

export interface AddOptions {
  /** Folder that holds the library. `defaultHome()` when left out. */
  home?: string;
  /** Folder name within the library. The name of the repo's own folder when left out. */
  name?: string;
  /** Map file to use, instead of `holoscape.atlas` in the repo. No model is asked for anything when there is either. */
  map?: string;
  /** Map of the parts that are gone, to go with `map`. */
  retired?: string;
  /** Draws the map again, and keeps the old one beside it. */
  redraw?: boolean;
  /** Claude model that drafts the map. */
  model?: string;
  /** Hears what is going on. */
  say?: (words: string) => void;
}

export interface Added extends Pick<Built, 'problems' | 'inferred' | 'unseen'> {
  name: string;
  about: About;
  /** Where the map is, for a person or agent to edit. */
  mapFile: string;
  /** Share of code changes that landed on the map, as `93%`. */
  placed: string;
  /** Most changed files that no item covers. */
  missed: { path: string; touches: number; gone: boolean }[];
}

export const defaultHome = (): string => process.env['HOLOSCAPE_HOME'] ?? join(homedir(), '.holoscape');

/**
 * Adds a repo to the library, or brings it up to date. The repo itself is only read.
 * Without a map, Claude Code drafts one. Later runs keep the map and only rebuild the replay.
 */
export async function addRepo(where: string, options: AddOptions = {}): Promise<Added> {
  const { home = defaultHome(), model = 'opus', redraw = false, say = () => {} } = options;
  const repo = execFileSync('git', ['-C', where, 'rev-parse', '--show-toplevel'], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  const name = (options.name ?? basename(repo)).replace(/[^\w.-]+/g, '-').replace(/^\.+/, '');
  if (!name) throw new Error('This repo needs a name');
  const folder = join(home, name);
  const [atlasFile, retiredFile, sourceFile] = [join(folder, `${name}.atlas`), join(folder, 'retired.atlas'), join(folder, 'repo.txt')];

  // Two repos may well have the same folder name. One must not be drawn on the map of the other.
  const source = existsSync(sourceFile) ? readFileSync(sourceFile, 'utf8').trim() : repo;
  if (source !== repo && options.name === undefined) {
    throw new Error(`The library already has a "${name}", from ${source}. Pick another name for this one, or give the same name if the repo has moved.`);
  }

  const own = join(repo, REPO_MAP);
  if (redraw && options.map === undefined && existsSync(own)) throw new Error(`This repo keeps its own map. Edit ${own}, or delete it to have one drafted`);
  const from = options.map ?? (existsSync(own) ? own : undefined);
  const given = from === undefined ? undefined : readFileSync(from, 'utf8');
  const past = readPast(repo);
  mkdirSync(folder, { recursive: true });
  if (options.retired !== undefined) {
    if (given === undefined) throw new Error('A map of the parts that are gone goes with a map');
    const gone = readFileSync(options.retired, 'utf8');
    if (existsSync(retiredFile) && readFileSync(retiredFile, 'utf8') !== gone) renameSync(retiredFile, `${retiredFile}.old`);
    writeFileSync(retiredFile, gone);
  }
  let retired = !redraw && existsSync(retiredFile) ? readFileSync(retiredFile, 'utf8') : undefined;
  // What people know of the map stays where it is, unless they ask for a new one.
  const lockIn = (file: string): Lock | undefined => {
    try {
      return redraw ? undefined : (JSON.parse(readFileSync(join(folder, file), 'utf8')) as Replay).lock;
    } catch {
      return undefined;
    }
  };
  const locks = { wide: lockIn('replay.json'), tall: lockIn('tall.json') };
  const check = (atlas: string) => build(past, atlas, retired, locks);
  const kept = existsSync(atlasFile) ? readFileSync(atlasFile, 'utf8') : undefined;
  let text = given ?? kept;
  let built: Built;
  if (text === undefined || (given === undefined && redraw)) {
    say(`Reading ${name}: ${past.commits.length} steps, ${past.today.size} files. Drawing the map takes some minutes.`);
    const made = await draft(repo, past, model, check, say);
    for (const file of [atlasFile, retiredFile]) if (existsSync(file)) renameSync(file, `${file}.old`);
    ({ atlas: text, built } = made);
    writeFileSync(atlasFile, text);
  } else {
    built = check(text!);
    if (text !== kept) {
      if (kept !== undefined) renameSync(atlasFile, `${atlasFile}.old`);
      writeFileSync(atlasFile, text!);
    }
  }
  const map = text!;
  if (retired === undefined && given === undefined) {
    retired = await draftGone(repo, past, model, map, built, (gone) => build(past, map, gone), say);
    if (retired) built = check(map);
    // Written even when empty, so that the question is asked once.
    writeFileSync(retiredFile, retired ?? '# Parts that existed and are gone. Nothing yet.\n');
  }

  const { wide, tall, report, problems, inferred, unseen } = built;
  const [title = '', words = ''] = /^#\s*([^:\n]+):?\s*(.*)/.exec(map)?.slice(1) ?? [];
  const about: About = {
    title: title.trim() || name,
    about: words.trim().replace(/\.$/, '').replace(/^./, (c) => c.toUpperCase()),
    from: wide.steps[0]!.date,
    to: wide.steps.at(-1)!.date,
    steps: wide.steps.length,
    domains: wide.atlas.domains.length,
  };
  for (const [file, content] of Object.entries({ 'replay.json': wide, 'tall.json': tall, 'about.json': about })) {
    // Written aside and then moved, so that a visitor never gets half a file.
    writeFileSync(join(folder, `${file}.new`), JSON.stringify(content));
    renameSync(join(folder, `${file}.new`), join(folder, file));
  }
  writeFileSync(sourceFile, `${repo}\n`);

  return {
    name,
    about,
    mapFile: from ?? atlasFile,
    placed: percent(report.code),
    problems,
    inferred,
    unseen,
    missed: report.missed.map(({ path, touches }) => ({ path, touches, gone: !past.today.has(path) })),
  };
}
