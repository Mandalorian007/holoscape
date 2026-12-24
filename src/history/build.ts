import { parseAtlas } from '../atlas/parse.ts';
import type { Lock } from '../layout/index.ts';
import { aliveAt } from '../replay/state.ts';
import type { Replay } from '../replay/types.ts';
import { MANIFEST, assemble, type Report } from './assemble.ts';
import { usesIn } from './evidence.ts';
import { readBlobs, readHistory, type Commit } from './history.ts';
import type { Source, Tree } from './imports.ts';
import { definition, isCode, ownerOf, rulesOf } from './paths.ts';

/** Everything the repo has to say, read once. */
export interface Past {
  commits: Commit[];
  blobs: Map<string, string>;
  /** The files as they are now. */
  today: Map<string, Source>;
}

/** The two screens a replay is laid out for, by width ÷ height. */
export const SHAPES = { wide: 2.2, tall: 0.8 };

export function readPast(repo: string): Past {
  const commits = readHistory(repo);
  // Only code can show a link. Secrets are never read.
  const wanted = (path: string) => !/(^|\/)\.env/.test(path) && (MANIFEST.test(path) || !/\.(md|json|lock|ya?ml|svg|csv)$/i.test(path));
  const blobs = readBlobs(repo, commits.flatMap((c) => c.files).filter((f) => f.blob && !f.binary && wanted(f.path)).map((f) => f.blob));
  const today = new Map<string, Source>();
  for (const { status, path, from, blob } of commits.flatMap((c) => c.files)) {
    if (from) today.delete(from);
    if (status === 'D') today.delete(path);
    else today.set(path, { path, text: blobs.get(blob) ?? '' });
  }
  return { commits, blobs, today };
}

export interface Built {
  wide: Replay;
  tall: Replay;
  report: Report;
  /** The map without the lines that have nothing behind them. */
  atlas: string;
  /** What was left out, and every other line that is wrong. */
  problems: string[];
  /** Bridges the code does not show. */
  inferred: string[];
  /** Uses between domains that the code shows and the map does not, strongest first. */
  unseen: { from: string; to: string; uses: number }[];
}

/** Turns a repo and its map into replays. A line that is wrong is left out and reported. `locks` keeps earlier places. */
export function build(past: Past, text: string, retired?: string, locks: { wide?: Lock; tall?: Lock } = {}): Built {
  const { atlas, problems } = prune(past, text);
  if (!parseAtlas(atlas).atlas.domains.length) throw new Error('Nothing on the map has any code behind it');
  const make = (shape: number, lock?: Lock): ReturnType<typeof assemble> => {
    const input = { commits: past.commits, blobs: past.blobs, atlas, shape, ...(retired && { retired }) };
    if (!lock) return assemble(input);
    try {
      return assemble({ ...input, lock });
    } catch {
      // The old places cannot hold the new history. If the map itself is wrong, this says so.
      return assemble(input);
    }
  };
  const { replay: wide, report } = make(SHAPES.wide, locks.wide);
  const { replay: tall } = make(SHAPES.tall, locks.tall);
  const last = wide.steps.length - 1;
  return {
    wide,
    tall,
    report,
    atlas,
    problems: [...problems, ...report.problems],
    inferred: Object.entries(wide.bridges).filter(([, b]) => b.inferred && aliveAt(b.spans, last)).map(([key]) => key),
    unseen: unseen(past, atlas),
  };
}

/** Takes out items without code, then links and domains that are left with nothing. */
function prune({ today }: Past, text: string): { atlas: string; problems: string[] } {
  const { atlas, problems } = parseAtlas(text);
  const items = atlas.domains.flatMap((d) => d.items);
  const rules = rulesOf(items);
  const alive = new Set([...today.keys()].map((path) => ownerOf(rules, path)));
  for (const { item, symbol, test } of rules) {
    if (symbol && [...today.values()].some((f) => test.test(f.path) && definition(f.text, symbol))) alive.add(item);
  }
  const dead = new Set(items.filter((i) => !alive.has(i.key)).map((i) => i.key));
  const found = problems.map((p) => `Line ${p.line}: ${p.message}`);
  if (!dead.size) return { atlas: text, problems: found };
  let domain = '';
  const kept = text.split('\n').filter((line) => {
    const link = /^\s*([\w-]+\.[\w-]+)\s*[-~]>\s*([\w-]+\.[\w-]+)/.exec(line);
    if (link) return !dead.has(link[1]!) && !dead.has(link[2]!);
    if (/^[\w-]/.test(line)) domain = line.trim();
    return !/^\s+\w/.test(line) || !dead.has(`${domain}.${line.trim().split(/\s+/)[1]}`);
  });
  const empty = new Set(atlas.domains.filter((d) => d.items.every((i) => dead.has(i.key))).map((d) => d.id));
  return {
    atlas: kept.filter((line) => !empty.has(line.trim()) || /^\s/.test(line)).join('\n'),
    problems: [...found, ...[...dead].map((key) => `${key} has no files of its own today: its paths match nothing, or a longer path of another item takes them all`)],
  };
}

function unseen({ today }: Past, text: string): Built['unseen'] {
  const { atlas } = parseAtlas(text);
  const rules = rulesOf(atlas.domains.flatMap((d) => d.items));
  const files = [...today.values()];
  const manifests = files.filter((f) => MANIFEST.test(f.path));
  const tree: Tree = { get: (path) => today.get(path), manifests: () => manifests };
  // What a test uses says little about how the system hangs together.
  const real = files.filter((f) => isCode(f.path) && !/(^|\/)(tests?|e2e|__tests__|harness)\/|\.(test|spec)\./.test(f.path));
  const drawn = new Set(atlas.links.map((l) => `${l.from} ${l.to}`));
  const uses = new Map<string, number>();
  for (const { from, to } of usesIn(tree, real)) {
    const [a, b] = [ownerOf(rules, from), ownerOf(rules, to)];
    if (!a || !b || a.split('.')[0] === b.split('.')[0] || drawn.has(`${a} ${b}`)) continue;
    uses.set(`${a} ${b}`, (uses.get(`${a} ${b}`) ?? 0) + 1);
  }
  return [...uses]
    .map(([key, count]) => ({ from: key.split(' ')[0]!, to: key.split(' ')[1]!, uses: count }))
    .sort((a, b) => b.uses - a.uses);
}
