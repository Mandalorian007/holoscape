import { execFile } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path';
import { LOCK_FILE, mainBranch } from '../history/history.ts';
import { assembleLive, type RawLane } from '../live/assemble.ts';
import type { Live, Places } from '../live/types.ts';

/** The map a repo keeps for itself, at its root. */
export const REPO_MAP = 'holoscape.atlas';

export interface WatchOptions {
  /**
   * Map to use when the repo has no `holoscape.atlas` of its own: a file someone wrote, or what gives a map whenever
   * it is asked. Without any, folders name the map.
   */
  map?: string | (() => WatchedMap);
  /** Hears of every difference, and of the state at the start. */
  onChange: (live: Live) => void;
  /** Hears of trouble, such as a repo that is gone. Watching goes on. */
  onError?: (error: Error) => void;
}

export interface WatchedMap {
  atlas: string;
  /** Whether the map grows by itself, so that new work gets a place of its own. */
  grows: boolean;
  places?: Places;
}

export interface Watcher {
  /** The last state, once there is one. */
  latest(): Live | undefined;
  close(): void;
}

/**
 * Milliseconds between looks. Asking git costs a few hundredths of a second. File events of the system are no help:
 * they can come many seconds late, and on Linux they need a listener for every folder.
 */
const EVERY = 1000;
/** Looking may take up at most one part in this many of the time, however large the repo. */
const SHARE = 5;
const AT_ONCE = 4;
const LARGEST = 2 ** 20;
const git = (root: string, args: string[], input?: string): Promise<string> =>
  new Promise((done, fail) => {
    const child = execFile(
      'git',
      ['-C', root, '-c', 'core.quotePath=false', '-c', 'core.fsmonitor=false', ...args],
      { maxBuffer: 2 ** 30, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1' } },
      (error, out) => (error ? fail(error) : done(out)),
    );
    child.stdin!.on('error', () => {});
    child.stdin!.end(input);
  });

interface Difference {
  path: string;
  from?: string;
  status: 'A' | 'M' | 'D' | 'R';
  added: number;
  removed: number;
}

/** Reads `git diff --raw --numstat -z`. */
export function readDifferences(out: string): Difference[] {
  const words = out.split('\0');
  const found = new Map<string, Difference>();
  for (let i = 0; i < words.length; i++) {
    const word = words[i]!;
    if (word.startsWith(':')) {
      const letter = word.split(' ')[4]![0]!;
      const moved = letter === 'R' || letter === 'C';
      const first = words[++i]!;
      const path = moved ? words[++i]! : first;
      const status = letter === 'R' || letter === 'A' || letter === 'D' ? letter : letter === 'C' ? 'A' : 'M';
      found.set(path, { path, ...(letter === 'R' && { from: first }), status, added: 0, removed: 0 });
      continue;
    }
    const [added, removed, name] = word.split('\t');
    if (removed === undefined) continue;
    const path = name || words[(i += 2)]!;
    const file = found.get(path);
    if (file && !LOCK_FILE.test(path)) Object.assign(file, { added: Number(added) || 0, removed: Number(removed) || 0 });
  }
  return [...found.values()];
}

/** Reads `git status --porcelain=v2 -z`: every path with uncommitted work, and which of those git does not know. */
export function readStatus(out: string): { dirty: Set<string>; untracked: string[] } {
  const dirty = new Set<string>();
  const untracked: string[] = [];
  const words = out.split('\0');
  for (let i = 0; i < words.length; i++) {
    const word = words[i]!;
    const fields = { '1': 8, '2': 9, u: 10 }[word[0]!];
    if (word.startsWith('? ')) {
      // A folder is another repo or worktree inside this one.
      if (!word.endsWith('/')) untracked.push(word.slice(2));
    } else if (fields) {
      dirty.add(word.split(' ').slice(fields).join(' '));
      if (word[0] === '2') i++;
    }
  }
  for (const path of untracked) dirty.add(path);
  return { dirty, untracked };
}

interface Tree {
  root: string;
  head: string;
  branch?: string;
}

/** Every worktree with files in it, the first one first. */
async function treesOf(repo: string): Promise<Tree[]> {
  const out = await git(repo, ['worktree', 'list', '--porcelain', '-z']);
  return out.split('\0\0').flatMap((entry) => {
    const about = new Map(entry.split('\0').map((line) => [line.split(' ')[0]!, line.slice(line.indexOf(' ') + 1)]));
    const [root, head, branch] = [about.get('worktree'), about.get('HEAD'), about.get('branch')];
    if (!root || !head || /^0+$/.test(head) || about.has('bare') || !existsSync(root)) return [];
    return [{ root, head, ...(branch && { branch: branch.replace('refs/heads/', '') }) }];
  });
}

/** When something at this path last changed. What is gone leaves its mark on the folder it was in. */
function changedAt(root: string, path: string): { at: number; size: number } {
  for (let at = path; ; at = dirname(at)) {
    try {
      const { mtimeMs, ctimeMs, size } = statSync(join(root, at));
      return { at: Math.min(Date.now(), Math.round(Math.max(mtimeMs, ctimeMs))), size: at === path ? size : -1 };
    } catch {
      if (at === '.') return { at: 0, size: -1 };
    }
  }
}

// Many disks take `.ENV` for `.env`.
const secret = (path: string) => /(^|\/)\.env/i.test(path);

/** Where a file of the repo really is. Nothing for one that is not there, is secret, or is a link out of the repo or to a secret. */
export function insideRepo(root: string, path: string): string | undefined {
  try {
    const real = realpathSync(join(root, path));
    const within = relative(realpathSync(root), real).split(sep).join('/');
    const outside = /^\.\.(\/|$)/.test(within) || isAbsolute(within);
    return outside || /(^|\/)\.git(\/|$)/i.test(within) || secret(within) || secret(path) || !statSync(real).isFile() ? undefined : real;
  } catch {
    return undefined;
  }
}

function textAt(root: string, path: string): string | undefined {
  try {
    const real = insideRepo(root, path);
    return real === undefined || statSync(real).size > LARGEST ? undefined : readFileSync(real, 'utf8');
  } catch {
    return undefined;
  }
}

function linesIn(text: string | undefined): number {
  if (!text || text.slice(0, 8000).includes('\0')) return 0;
  return text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
}

/** What the main branch holds. Read again only when it moves. */
interface Base {
  oid: string;
  branch: string;
  /** When its last commit was made. */
  at: number;
  files: Map<string, number>;
  atlas?: string;
  read: (path: string) => string | undefined;
  texts: Map<string, string | undefined>;
}

async function baseOf(repo: string, branch: string, oid: string): Promise<Base> {
  const empty = (await git(repo, ['hash-object', '-t', 'tree', '--stdin'], '')).trim();
  const out = await git(repo, ['diff', '--no-ext-diff', '--no-textconv', '--no-renames', '--raw', '--numstat', '-z', empty, oid]);
  const at = Number(await git(repo, ['log', '-1', '--format=%ct', oid])) * 1000;
  const files = new Map(readDifferences(out).map((f) => [f.path, f.added]));
  const texts = new Map<string, string | undefined>();
  // Of a link, git only knows where it leads. The worktrees follow it.
  const plain = files.has(REPO_MAP) && (await git(repo, ['ls-tree', '--full-tree', oid, '--', REPO_MAP])).startsWith('100');
  const atlas = plain ? await git(repo, ['show', `${oid}:${REPO_MAP}`]) : undefined;
  return { oid, branch, at, files, texts, read: (path) => texts.get(path), ...(atlas !== undefined && { atlas }) };
}

/**
 * Follows the work in a repo and all its worktrees: what is uncommitted, and what is committed but not on the
 * main branch. Everything comes from git and the files themselves. The repo is only read.
 */
export function watchRepo(repo: string, { map, onChange, onError = () => {} }: WatchOptions): Watcher {
  const name = basename(repo);
  let latest: Live | undefined;
  let said = '';
  let trouble = '';
  let closed = false;
  let base: Base | undefined;
  let timer: NodeJS.Timeout | undefined;
  const seen = new Map<string, { signature: string; lane: RawLane }>();

  async function laneOf({ root, head, branch }: Tree, id: string, base: Base): Promise<RawLane> {
    const { dirty, untracked } = readStatus(await git(root, ['status', '--porcelain=v2', '-z', '-uall']));
    const times = new Map([...dirty].map((path) => [path, changedAt(root, path)]));
    const signature = JSON.stringify([head, branch, base.oid, untracked, [...times]]);
    const known = seen.get(root);
    if (known?.signature === signature) return known.lane;

    const main = branch === base.branch;
    const fork = main || head === base.oid ? head : (await git(root, ['merge-base', base.oid, head]).catch(() => head)).trim();
    const about = await git(root, ['log', '-1', '--format=%h%x00%ct%x00%s', head]);
    const [hash = '', when = '', subject = ''] = about.trimEnd().split('\0');
    const landed = new Map<string, number>();
    let differs: Set<string> | undefined;
    if (fork !== head) {
      const [log, same] = await Promise.all([
        git(root, ['log', '--format=%x01%ct', '--name-only', `${fork}..${head}`]),
        git(root, ['diff', '--no-ext-diff', '--no-renames', '--name-only', '-z', base.oid, head]),
      ]);
      for (const entry of log.split('\x01').slice(1)) {
        const [time, ...paths] = entry.split('\n');
        for (const path of paths) if (path && !landed.has(path)) landed.set(path, Number(time) * 1000);
      }
      // Work that was squashed into the main branch is there, whatever the history says.
      differs = new Set(same.split('\0'));
    }
    const out = await git(root, ['diff', '--no-ext-diff', '--no-textconv', '--raw', '--numstat', '-z', '-M', fork]);
    const files: RawLane['files'] = [];
    for (const file of readDifferences(out)) {
      const { path } = file;
      if (dirty.has(path)) files.push({ ...file, at: times.get(path)!.at });
      else if (differs?.has(path)) files.push({ ...file, at: landed.get(path) ?? Number(when) * 1000, committed: true });
    }
    const listed = new Set(files.map((f) => f.path));
    for (const path of untracked) {
      if (!listed.has(path)) files.push({ path, status: 'A', added: LOCK_FILE.test(path) ? 0 : linesIn(textAt(root, path)), removed: 0, at: times.get(path)!.at });
    }
    const atlas = textAt(root, REPO_MAP);
    const lane: RawLane = {
      id,
      name: branch ?? basename(root),
      ...(main && { main }),
      head: { hash, subject, at: Number(when) * 1000 },
      files,
      read: (path) => textAt(root, path),
      ...(atlas !== undefined && { atlas }),
    };
    seen.set(root, { signature, lane });
    return lane;
  }

  async function look(): Promise<void> {
    const trees = await treesOf(repo);
    if (!trees.length) throw new Error('There are no commits yet');
    const tip = async (branch: string) => (await git(repo, ['rev-parse', '--verify', '-q', `${branch}^{commit}`])).trim();
    let branch = base?.branch ?? mainBranch(repo);
    const oid = await tip(branch).catch(() => tip((branch = mainBranch(repo))));
    if (base?.oid !== oid || base.branch !== branch) base = await baseOf(repo, branch, oid);
    for (const root of seen.keys()) if (!trees.some((t) => t.root === root)) seen.delete(root);

    const ids = new Set<string>();
    const named = trees.map((tree) => {
      const name = basename(tree.root);
      let id = name;
      for (let n = 2; ids.has(id); n++) id = `${name}-${n}`;
      ids.add(id);
      return { tree, id };
    });
    const lanes: RawLane[] = [];
    const turns = named.map((_, i) => i);
    const problems: Error[] = [];
    await Promise.all(
      Array.from({ length: AT_ONCE }, async () => {
        for (let i = turns.shift(); i !== undefined; i = turns.shift()) {
          const { tree, id } = named[i]!;
          // One worktree may vanish while it is read. The others go on.
          await laneOf(tree, id, base!).then((lane) => (lanes[i!] = lane), (error: Error) => problems.push(error));
        }
      }),
    );
    if (problems.length === named.length) throw problems[0]!;
    const present = lanes.filter(Boolean);

    const own = base.atlas ?? present.find((l) => l.atlas !== undefined)?.atlas;
    const given = typeof map === 'function' ? map() : map === undefined ? { atlas: '', grows: true } : { atlas: readFileSync(map, 'utf8'), grows: false };
    const { atlas, grows } = own === undefined ? given : { atlas: own, grows: false };
    // Files that hold several parts are the only ones whose text matters.
    const shared = [...new Set([atlas, ...present.map((l) => l.atlas ?? '')].flatMap((text) => [...text.matchAll(/(\S+)#\w/g)].map((m) => m[1]!)))];
    for (const path of shared) {
      if (base.files.has(path) && !base.texts.has(path) && !secret(path)) base.texts.set(path, await git(repo, ['show', `${base.oid}:${path}`]));
    }

    const live = assembleLive({ now: Date.now(), atlas, files: base.files, read: base.read, lanes: present, main: { branch, hash: base.oid, at: base.at }, ...(given.places && { places: given.places }), ...(grows && { grows: name }) });
    if (closed) return;
    latest = live;
    trouble = '';
    const { now: _, ...facts } = live;
    const words = JSON.stringify(facts);
    if (words === said) return;
    said = words;
    onChange(live);
  }

  async function turn(): Promise<void> {
    const start = Date.now();
    try {
      await look();
    } catch (error) {
      const { message } = error as Error;
      if (!closed && message !== trouble) onError(error as Error);
      trouble = message;
      said = '';
    }
    if (!closed) timer = setTimeout(turn, Math.max(EVERY, (Date.now() - start) * (SHARE - 1)));
  }

  void turn();
  return {
    latest: () => latest,
    close() {
      closed = true;
      clearTimeout(timer);
    },
  };
}
