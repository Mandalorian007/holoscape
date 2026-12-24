import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { build, readPast, type Built } from '../history/build.ts';
import type { Lock } from '../layout/index.ts';
import type { About, Replay } from '../replay/types.ts';
import { put } from './files.ts';
import { growRepo, wordsOf } from './grow.ts';
import { titleOf } from './names.ts';
import { REPO_MAP } from './watch.ts';

export interface AddOptions {
  /** Folder that holds the library. `defaultHome()` when left out. */
  home?: string;
  /** Folder name within the library. The name of the repo's own folder when left out. */
  name?: string;
  /** Map file to use, instead of `holoscape.atlas` in the repo. With either, the map is yours: nothing on it is ever renamed. */
  map?: string;
  /** Map of the parts that are gone, to go with `map`. */
  retired?: string;
  /** Lets the map grow anew and names everything again. The old one is kept beside it. */
  redraw?: boolean;
  /** Claude model that names and groups a growing map. When left out, the one used the last time, or `opus`. */
  model?: string;
  /** `false` lets the map go by folders alone, now and later. Nothing is sent anywhere. */
  ai?: boolean;
  /** The moment up to which history is known, ISO 8601. Now, when left out. The date of the last commit keeps a growing map from being put in order after it. */
  until?: string;
  /** Hears what is going on. */
  say?: (words: string) => void;
}

export interface Added {
  name: string;
  about: About;
  /** Where the map is. */
  mapFile: string;
  /** Whether the map grows by itself. Otherwise someone wrote it, and what follows tells how well it fits. */
  grows: boolean;
  /** Share of code changes that landed on the map, as `93%`. */
  placed: string;
  /** For a growing map: how often it was put in order, and what this run paid for that, in dollars at API prices. */
  named?: { times: number; spent: number; trouble?: { after: number; message: string } };
  /** For a written map: lines that cannot be used. */
  problems: string[];
  /** For a written map: links the code does not show. */
  inferred: Built['inferred'];
  /** For a written map: uses in the code that have no link, strongest first. */
  unseen: Built['unseen'];
  /** For a written map: most changed files that no item covers. */
  missed: { path: string; touches: number; gone: boolean }[];
}

export const defaultHome = (): string => process.env['HOLOSCAPE_HOME'] ?? join(homedir(), '.holoscape');

const percent = (part: number, all: number): string => `${Math.round(100 * (all ? part / all : 1))}%`;

function aboutIn(folder: string): About | undefined {
  try {
    return JSON.parse(readFileSync(join(folder, 'about.json'), 'utf8')) as About;
  } catch {
    return undefined;
  }
}

/** Moves a file or folder aside, in place of what was put aside before. */
function setAside(path: string): void {
  if (!existsSync(path)) return;
  rmSync(`${path}.old`, { recursive: true, force: true });
  renameSync(path, `${path}.old`);
}

/**
 * Adds a repo to the library, or brings it up to date. The repo itself is only read.
 * Its map grows with its history, unless someone wrote one: in the repo, or in the file that `map` names.
 */
export async function addRepo(where: string, options: AddOptions = {}): Promise<Added> {
  const { home = defaultHome(), redraw = false, say = () => {} } = options;
  const repo = execFileSync('git', ['-C', where, 'rev-parse', '--show-toplevel'], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  const name = (options.name ?? basename(repo)).replace(/[^\w.-]+/g, '-').replace(/^\.+/, '');
  if (!name) throw new Error('This repo needs a name');
  const folder = join(home, name);

  // Two repos may well have the same folder name. One must not be drawn on the map of the other.
  const sourceFile = join(folder, 'repo.txt');
  const source = existsSync(sourceFile) ? readFileSync(sourceFile, 'utf8').trim() : repo;
  if (source !== repo && options.name === undefined) {
    throw new Error(`The library already has a "${name}", from ${source}. Pick another name for this one, or give the same name if the repo has moved.`);
  }

  const own = join(repo, REPO_MAP);
  if (redraw && options.map === undefined && existsSync(own)) throw new Error(`This repo keeps its own map. Edit ${own}, or delete it to let the map grow by itself`);
  const from = options.map ?? (existsSync(own) ? own : undefined);
  if (options.retired !== undefined && from === undefined) throw new Error('A map of the parts that are gone goes with a map');
  const before = aboutIn(folder);
  const atlasFile = join(folder, `${name}.atlas`);
  const written = from !== undefined || (!redraw && !before?.grows && existsSync(atlasFile));
  if (written) return drawWritten({ repo, name, folder, atlasFile, from, retired: options.retired, redraw });

  if (redraw) for (const file of [atlasFile, join(folder, 'retired.atlas'), join(folder, 'answers')]) setAside(file);
  const model = options.ai === false ? undefined : (options.model ?? (options.ai || !before?.grows ? 'opus' : before.grows.model));
  const { grown, about, namings, spent, trouble } = await growRepo(repo, { home, name, say, ...(model !== undefined && { model }), ...(options.until !== undefined && { until: options.until }) });
  return {
    name,
    about,
    mapFile: atlasFile,
    grows: true,
    placed: percent(grown.code.placed, grown.code.touches),
    named: { times: namings.length, spent, ...(trouble && { trouble }) },
    problems: [],
    inferred: [],
    unseen: [],
    missed: [],
  };
}

interface Written {
  repo: string;
  name: string;
  folder: string;
  atlasFile: string;
  /** Where the map comes from, if not from the library. */
  from: string | undefined;
  retired: string | undefined;
  redraw: boolean;
}

/** Replays history on a map someone wrote. */
function drawWritten({ repo, name, folder, atlasFile, from, retired: goneFrom, redraw }: Written): Added {
  const past = readPast(repo);
  mkdirSync(folder, { recursive: true });
  const text = readFileSync(from ?? atlasFile, 'utf8');
  const retiredFile = join(folder, 'retired.atlas');
  if (goneFrom !== undefined) {
    const gone = readFileSync(goneFrom, 'utf8');
    if (existsSync(retiredFile) && readFileSync(retiredFile, 'utf8') !== gone) setAside(retiredFile);
    put(retiredFile, gone);
  }
  const retired = existsSync(retiredFile) ? readFileSync(retiredFile, 'utf8') : undefined;
  // What people know of the map stays where it is, unless they ask for a new one.
  const lockIn = (file: string): Lock | undefined => {
    try {
      return redraw ? undefined : (JSON.parse(readFileSync(join(folder, file), 'utf8')) as Replay).lock;
    } catch {
      return undefined;
    }
  };
  const { wide, tall, report, problems, inferred, unseen } = build(past, text, retired, { wide: lockIn('replay.json'), tall: lockIn('tall.json') });
  if (!existsSync(atlasFile) || readFileSync(atlasFile, 'utf8') !== text) {
    setAside(atlasFile);
    put(atlasFile, text);
  }
  const about: About = {
    ...wordsOf(titleOf(text) ?? '', name),
    from: wide.steps[0]!.date,
    to: wide.steps.at(-1)!.date,
    steps: wide.steps.length,
    domains: wide.atlas.domains.length,
  };
  put(join(folder, 'repo.txt'), `${repo}\n`);
  put(join(folder, 'replay.json'), JSON.stringify(wide));
  put(join(folder, 'tall.json'), JSON.stringify(tall));
  put(join(folder, 'about.json'), JSON.stringify(about));
  return {
    name,
    about,
    mapFile: from ?? atlasFile,
    grows: false,
    placed: percent(report.code.covered, report.code.touches),
    problems,
    inferred,
    unseen,
    missed: report.missed.map(({ path, touches }) => ({ path, touches, gone: !past.today.has(path) })),
  };
}
