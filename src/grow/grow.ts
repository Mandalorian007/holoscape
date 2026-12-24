import type { Atlas, Link } from '../atlas/types.ts';
import { MANIFEST } from '../history/assemble.ts';
import { usesIn } from '../history/evidence.ts';
import type { Commit } from '../history/history.ts';
import type { Source, Tree } from '../history/imports.ts';
import { isCode, ownerOf } from '../history/paths.ts';
import type { FileChange, ItemChange, Step } from '../replay/types.ts';
import { bridge } from './links.ts';
import { flat, follow, rulesFor, settle, split, type Ground } from './settle.ts';

/** What the one who names things gets to see: the repo as it was at that moment, and nothing of what came later. */
export interface Ask {
  /** Steps that had landed, counted from 1. */
  after: number;
  date: string;
  map: Ground[];
  /** What is drawn now. */
  links: Link[];
  /** Code by path, with the part that holds it. */
  files: Map<string, { text: string; lines: number; part?: string }>;
  read: (path: string) => string | undefined;
  /** Imports from part to part, as `a.b->c.d`. */
  uses: ReadonlyMap<string, number>;
  /** Subjects of the commits since the last time. */
  subjects: string[];
  /** What the project was called the last time. */
  title?: string;
}

export interface Named {
  map: Ground[];
  /** The bridges worth drawing. The code may not show all of them, such as one over a network. */
  links: Link[];
  /** Name of the project and what it is, as `Shop: sells things`. */
  title?: string;
}

export interface GrowOptions {
  /**
   * Names and groups the map. Gives nothing when there is nothing to improve, and `later` when it could not look:
   * then everything it would have been asked about waits for the next pause. Without it, folders are all the map knows.
   * `quiet` is false when history now says that there was no pause here, and only `known` brought the question up.
   */
  name?: (ask: Ask, quiet: boolean) => Promise<Named | 'later' | undefined>;
  /** Whether the map was put in order at a moment before. It stays so, even if older commits were merged in since then. */
  known?: (after: number, date: string) => boolean;
  /** Name for the first domain of a project whose code lies in no folder that says anything. */
  start?: string;
  /** The moment up to which history is known. The date of the last commit when left out. */
  until?: string;
}

/** The map from one step on. */
export interface Moment {
  from: number;
  atlas: Atlas;
  /** Set when the map was named or regrouped here: for each part and domain, what it was called before. */
  renamed?: Record<string, string>;
}

export interface Grown {
  steps: Step[];
  moments: Moment[];
  /** Changes to code, and how many of them had a part to go to right away. */
  code: { touches: number; placed: number };
  map: Ground[];
  title?: string;
  /** When the map is worth another look if no commit comes before, ISO 8601. Left out when it is in order. */
  next?: string;
}

/** Minutes without a commit that count as a pause in the work. */
export const QUIET = 20;
/** Minutes without a commit after which even one unnamed part gets its name: a night, or a long break. */
const REST = 240;
/** Code files a repo needs before its map is worth naming. */
const ENOUGH = 12;
/** New files, as a share of those there were last time, that make the map worth another look. */
const GROWTH = 0.35;
/** Parts placed by folder alone that make it worth another look. */
const UNNAMED = 3;

/** Lets a map grow with the history, step by step, as it would have next to the work itself. */
export async function grow(commits: Commit[], blobs: ReadonlyMap<string, string>, { name, known: done = () => false, until, start = 'project' }: GrowOptions = {}): Promise<Grown> {
  let map: Ground[] = [];
  let known: Link[] = [];
  const files = new Map<string, { blob: string; lines: number }>();
  const owners = new Map<string, string | undefined>();
  const uses = new Map<string, string[]>();
  const steps: Step[] = [];
  const moments: Moment[] = [];
  const code = { touches: 0, placed: 0 };
  let alive = new Set<string>();
  let drawn = new Set<string>();
  let passed = new Set<string>();
  let last = { files: 0, step: -1 };
  let subjects: string[] = [];
  let title: string | undefined;
  let next: string | undefined;

  const read = (path: string) => blobs.get(files.get(path)?.blob ?? '');
  const reown = () => {
    const rules = rulesFor(map);
    for (const path of files.keys()) owners.set(path, ownerOf(rules, path));
  };
  const mapped = () => new Map([...owners].filter((e): e is [string, string] => !!e[1]));
  const codeFiles = () => [...files.keys()].filter(isCode);

  /** Uses between parts. What a test uses says little about how the system hangs together. */
  const flows = () => {
    const counts = new Map<string, number>();
    for (const [from, tos] of uses) {
      const a = owners.get(from);
      if (!a || /(^|\/)(tests?|e2e|__tests__)\/|\.(test|spec)\./.test(from)) continue;
      for (const to of tos) {
        const b = owners.get(to);
        if (b && b !== a) counts.set(`${a}->${b}`, (counts.get(`${a}->${b}`) ?? 0) + 1);
      }
    }
    return counts;
  };

  /** Notes the map if it is not the same as it was. */
  const record = (from: number, renamed?: Record<string, string>) => {
    const holding = new Set([...owners.values()].filter((k) => k !== undefined));
    const there = (key: string) => key.startsWith('outside.') || holding.has(key);
    const links = [...bridge(flows(), drawn, passed), ...known.filter((l) => there(l.from) && there(l.to))];
    const unique = [...new Map(links.map((l) => [l.key, l])).values()];
    drawn = new Set(unique.filter((l) => !known.includes(l)).map((l) => l.key));
    const outside = [...new Set(unique.flatMap((l) => [l.from, l.to]).filter((k) => k.startsWith('outside.')))];
    const atlas: Atlas = {
      domains: map
        .map((d) => ({ id: d.id, items: d.parts.map((p) => ({ key: `${d.id}.${p.id}`, domain: d.id, id: p.id, kind: p.kind, paths: [...p.paths] })).filter((i) => holding.has(i.key)) }))
        .filter((d) => d.items.length),
      outside: outside.map((key) => ({ key, domain: 'outside', id: key.slice(8), kind: 'outside', paths: [] })),
      links: unique,
    };
    const shape = (a: Atlas) => JSON.stringify([a.domains.map((d) => [d.id, d.items.map((i) => [i.key, i.kind])]), a.links.map((l) => l.key).sort()]);
    const before = moments.at(-1);
    if (renamed || (atlas.domains.length && (!before || shape(before.atlas) !== shape(atlas)))) moments.push({ from, atlas, ...(renamed && { renamed }) });
    alive = holding;
  };

  for (const [at, commit] of commits.entries()) {
    const step = steps.length;
    const before = new Map<string, { path: string; lines: number; owner: string | undefined }>();
    for (const { status, path, from = path } of commit.files) {
      const file = files.get(from);
      if (status === 'A' || !file) continue;
      before.set(path, { path: from, lines: file.lines, owner: owners.get(from) });
      for (const table of [files, owners, uses]) table.delete(from);
    }
    for (const { status, path, blob, added, removed } of commit.files) {
      if (status !== 'D') files.set(path, { blob, lines: (before.get(path)?.lines ?? 0) + added - removed });
    }

    const moves = commit.files.filter((f) => f.from && f.status === 'R').map(({ from, path }) => ({ from: from!, to: path }));
    let changed = follow(map, moves);
    let rules = rulesFor(map);
    const homeless = commit.files.filter((f) => f.status !== 'D' && isCode(f.path) && !ownerOf(rules, f.path)).map((f) => f.path);
    if (homeless.length) changed = settle(map, homeless, mapped(), flat(codeFiles()) ? start : undefined) || changed;
    // Files next to the ones in this commit that now belong to another part.
    const told = new Map<string, string | undefined>();
    // One who names things tells crowded folders apart with more sense.
    if (!name && split(map, new Map([...files].filter(([path]) => isCode(path)).map(([path, { lines }]) => [path, lines])))) {
      changed = true;
      const here = new Set(commit.files.map((f) => f.path));
      const next = rulesFor(map);
      for (const [path, old] of owners) if (old && !here.has(path) && ownerOf(next, path) !== old) told.set(path, old);
    }
    if (changed) reown();
    else for (const { path, status } of commit.files) if (status !== 'D') owners.set(path, ownerOf(rules, path));

    const edited = commit.files.filter((f) => f.status !== 'D' && isCode(f.path)).map((f) => f.path);
    let manifests: Source[] | undefined;
    const tree: Tree = {
      get: (path) => (files.has(path) ? { path, text: read(path) ?? '' } : undefined),
      manifests: () => (manifests ??= [...files.keys()].filter((p) => MANIFEST.test(p)).map((path) => ({ path, text: read(path) ?? '' }))),
    };
    for (const path of edited) uses.set(path, []);
    for (const { from, to } of usesIn(tree, edited.map((path) => tree.get(path)!))) uses.get(from)!.push(to);

    const was = alive;
    record(step);

    const counts = new Map<string, { added: number; removed: number; files: FileChange[] }>();
    const count = (key: string, path: string, added: number, removed: number) => {
      const c = counts.get(key) ?? { added: 0, removed: 0, files: [] };
      c.files.push([path, added, removed]);
      counts.set(key, { added: c.added + added, removed: c.removed + removed, files: c.files });
    };
    for (const { path, added, removed } of commit.files) {
      const [old, now] = [before.get(path), files.has(path) ? owners.get(path) : undefined];
      const owner = old?.owner;
      if (isCode(path)) code.touches++;
      if (isCode(path) && (owner || now)) code.placed++;
      if (owner && (owner === now || !now)) count(owner, path, added, removed);
      else {
        if (owner) count(owner, old!.path, 0, old!.lines);
        if (now) count(now, path, files.get(path)!.lines, 0);
      }
    }
    for (const [path, old] of told) {
      const { lines } = files.get(path)!;
      const now = owners.get(path);
      if (old) count(old, path, 0, lines);
      if (now) count(now, path, lines, 0);
    }
    const changes = [...counts].flatMap(([key, { added, removed, files }]): ItemChange[] => {
      if (!was.has(key) && !alive.has(key)) return [];
      return [[key, !alive.has(key) ? 'gone' : !was.has(key) ? 'born' : 'changed', added, removed, files.sort((a, b) => b[1] + b[2] - a[1] - a[2])]];
    });
    steps.push({ hash: commit.hash.slice(0, 7), date: commit.date, subject: commit.subject, changes });
    subjects.push(commit.subject);

    // While the work rests, the map may be put in order.
    if (!name) continue;
    const now = codeFiles().length;
    const fresh = map.flatMap((d) => d.parts).filter((p) => p.fresh).length;
    /** Minutes of quiet after which the map is worth a look. */
    const patience = now < ENOUGH ? Infinity : last.step < 0 || now - last.files >= GROWTH * last.files || fresh >= UNNAMED ? QUIET : fresh ? REST : Infinity;
    const quiet = (minutes: number) => new Date(Date.parse(commit.date) + minutes * 60_000).toISOString();
    next = patience < Infinity ? quiet(patience) : undefined;
    const then = commits[at + 1]?.date ?? until ?? commit.date;
    const date = quiet(QUIET);
    const rests = (Date.parse(then) - Date.parse(commit.date)) / 60_000 >= patience;
    if (!rests && !(next && done(at + 1, date))) continue;
    const named = await name({
      after: at + 1,
      date,
      map: structuredClone(map),
      links: moments.at(-1)?.atlas.links ?? [],
      files: new Map(codeFiles().map((path) => [path, { text: read(path) ?? '', lines: files.get(path)!.lines, ...(owners.get(path) && { part: owners.get(path)! }) }])),
      read,
      uses: flows(),
      subjects,
      ...(title && { title }),
    }, rests);
    if (named === 'later') continue;
    next = undefined;
    last = { files: now, step: steps.length };
    subjects = [];
    for (const part of map.flatMap((d) => d.parts)) delete part.fresh;
    if (!named) continue;

    title = named.title ?? title;
    const old = mapped();
    map = structuredClone(named.map);
    reown();
    // Whatever it left out keeps a place all the same.
    const lost = codeFiles().filter((path) => !owners.get(path));
    if (lost.length && settle(map, lost, mapped(), flat(codeFiles()) ? start : undefined)) reown();
    const renamed = sameParts(old, mapped());
    const shown = flows();
    known = named.links.filter((l) => !shown.has(l.key));
    drawn = new Set(named.links.filter((l) => shown.has(l.key)).map((l) => l.key));
    passed = new Set([...shown.keys()].filter((key) => !drawn.has(key)));
    record(steps.length, renamed);
    const lines: Record<string, number> = {};
    for (const [path, { lines: n }] of files) {
      const key = owners.get(path);
      if (key) lines[key] = (lines[key] ?? 0) + n;
    }
    steps.push({ hash: '', date, subject: 'The map put itself in order while the work was quiet', changes: [], tidy: { renamed, lines } });
  }
  return { steps, moments, code, map, ...(title && { title }), ...(next && { next }) };
}

/** Finds each part and domain of a new map on the old one, by the files they share. Only names on both sides, each used once. */
export function sameParts(before: ReadonlyMap<string, string>, after: ReadonlyMap<string, string>): Record<string, string> {
  const match = (of: (key: string) => string) => {
    const shared = new Map<string, number>();
    const size = new Map<string, number>();
    for (const [path, key] of after) {
      const old = before.get(path);
      if (!old) continue;
      shared.set(`${of(key)} ${of(old)}`, (shared.get(`${of(key)} ${of(old)}`) ?? 0) + 1);
      size.set(of(old), (size.get(of(old)) ?? 0) + 1);
    }
    const found: Record<string, string> = {};
    const used = new Set<string>();
    // A name that stayed is the same thing, as long as it still holds some of the same files.
    const pairs = [...shared].map(([pair, n]) => ({ to: pair.split(' ')[0]!, from: pair.split(' ')[1]!, n }));
    pairs.sort((a, b) => Number(b.to === b.from) - Number(a.to === a.from) || b.n - a.n || (a.to < b.to ? -1 : 1));
    for (const { to, from } of pairs) {
      if (found[to] || used.has(from)) continue;
      found[to] = from;
      used.add(from);
    }
    return found;
  };
  return { ...match((key) => key.split('.')[0]!), ...match((key) => key) };
}
