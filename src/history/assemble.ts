import { parseAtlas } from '../atlas/parse.ts';
import type { Atlas, Link } from '../atlas/types.ts';
import { layout, type Lock } from '../layout/index.ts';
import type { Scene } from '../layout/types.ts';
import { stateAt } from '../replay/state.ts';
import type { BridgeLife, FileChange, IslandLife, ItemChange, Proof, Replay, Span, Step } from '../replay/types.ts';
import { findProof, routesOf, type Target } from './evidence.ts';
import type { Commit } from './history.ts';
import { foldersOf, type Source, type Tree } from './imports.ts';
import { definition, isCode, ownerOf, rulesOf } from './paths.ts';

export interface Input {
  commits: Commit[];
  blobs: Map<string, string>;
  atlas: string;
  /** Parts that are gone, in the atlas format. An item that still exists lists the paths it used to have. */
  retired?: string;
  /** The live map's lock, if it has one. */
  lock?: Lock;
  /** Width ÷ height of the screen to lay out for, when there is no lock. */
  shape?: number;
}

export interface Report {
  problems: string[];
  /** File changes, one per file per step, and how many of those an item covers. */
  touches: number;
  covered: number;
  /** The same for code alone, without documents, settings and pictures. */
  code: { touches: number; covered: number };
  /** Paths no item covers, most touched first. */
  missed: { path: string; touches: number }[];
}

/** Files that say what the names of packages stand for. */
export const MANIFEST = /(^|\/)(package\.json|tsconfig[^/]*\.json|Cargo\.toml|go\.mod)$/;

/** One file through all its names. */
interface File {
  path: string;
  blob: string;
  lines: number;
  /** Its name at the end, which decides the item it belongs to. */
  last: { path: string };
}

type Counts = Map<string, { added: number; removed: number; files: FileChange[] }>;

/** Turns a history and an atlas into a replay. Throws if the film would not end on today's map. */
export function assemble({ commits, blobs, atlas: text, retired = '', lock, shape }: Input): { replay: Replay; report: Report } {
  const today = parseAtlas(text);
  const past = parseAtlas(retired);
  const whole = parseAtlas(`${text}\n${retired}`);
  // Naming a living domain or item again is how the retired file refers to it.
  const problems = [...today.problems, ...whole.problems.filter((p) => p.line > text.split('\n').length && !/items were merged|already defined/.test(p.message))]
    .map((p) => `Line ${p.line}: ${p.message}`);

  const live = layout(today.atlas, lock, shape);
  const plan = layout(whole.atlas, live.lock);
  // The layout moves a label when something new takes its spot. In a film it stays where today's map has it.
  const labels = new Map(live.scene.bridges.map((b) => [b.key, b.label]));
  for (const bridge of plan.scene.bridges) {
    const label = labels.get(bridge.key);
    if (label) bridge.label = label;
  }

  const nowRules = rulesOf(today.atlas.domains.flatMap((d) => d.items));
  const pastRules = rulesOf(past.atlas.domains.flatMap((d) => d.items));
  const symbols = [...nowRules, ...pastRules].filter((r) => r.symbol);
  const owner = (path: string, last: string) => ownerOf(pastRules, path) ?? ownerOf(nowRules, last) ?? ownerOf(nowRules, path);

  const current = new Set(today.atlas.links.map((l) => l.key));
  const finalNames = followNames(commits);
  const files = new Map<string, File>();
  const itemsNow = new Map<string, Set<File>>();
  const symbolLines = new Map<string, string[]>();
  const steps: Step[] = [];
  const itemSpans = new Map<string, Span[]>();
  const evidence = whole.atlas.links.map((link) => ({ link, proofs: [] as (Proof | undefined)[] }));
  const report: Report = { problems, touches: 0, covered: 0, code: { touches: 0, covered: 0 }, missed: [] };
  const missed = new Map<string, number>();

  commits.forEach((commit, step) => {
    const counts: Counts = new Map();
    const count = (key: string, path: string | undefined, added: number, removed: number) => {
      const c = counts.get(key) ?? { added: 0, removed: 0, files: [] };
      if (path) c.files.push([path, added, removed]);
      counts.set(key, { added: c.added + added, removed: c.removed + removed, files: c.files });
    };
    const before = new Map<string, File>();
    let uncovered = 0;

    // Take out everything that leaves its path first, so two files can swap names.
    for (const { status, path, from = path } of commit.files) {
      const file = files.get(from);
      if (status === 'A' || !file) continue;
      before.set(path, file);
      files.delete(from);
    }
    commit.files.forEach((change, i) => {
      const { path, blob, added, removed, status } = change;
      const old = before.get(path);
      const last = finalNames[step]![i]!;
      const file = { path, blob, last, lines: (old?.lines ?? 0) + added - removed };
      const was = old && owner(old.path, last.path);
      const is = status === 'D' ? undefined : owner(path, last.path);
      if (status !== 'D') files.set(path, file);
      if (old && was) itemsNow.get(was)?.delete(old);
      if (is) itemsNow.set(is, (itemsNow.get(is) ?? new Set()).add(file));
      if (was && (was === is || !is)) count(was, path, added, removed);
      else {
        if (was) count(was, old!.path, 0, old!.lines);
        if (is) count(is, path, file.lines, 0);
      }

      const shared = symbols.some((r) => r.test.test(path) || r.test.test(last.path));
      const code = isCode(path);
      report.touches++;
      if (code) report.code.touches++;
      if (code && (was || is || shared)) report.code.covered++;
      if (was || is || shared) report.covered++;
      else {
        uncovered++;
        missed.set(last.path, (missed.get(last.path) ?? 0) + 1);
      }
    });

    // Items that are one definition in a shared file.
    for (const { item, symbol, test } of symbols) {
      const file = [...files.values()].find((f) => test.test(f.path) || test.test(f.last.path));
      const id = `${item} ${test.source} ${symbol}`;
      const [was, is] = [symbolLines.get(id), file && definition(blobs.get(file.blob) ?? '', symbol!)];
      if (is) symbolLines.set(id, is);
      else symbolLines.delete(id);
      const [added, removed] = [extra(is, was), extra(was, is)];
      if (added || removed) count(item, file?.path, added, removed);
    }

    const alive = new Set([...itemsNow].filter(([, set]) => set.size).map(([key]) => key));
    for (const id of symbolLines.keys()) alive.add(id.split(' ')[0]!);
    for (const key of alive) if (!isOpen(itemSpans.get(key))) itemSpans.set(key, [...(itemSpans.get(key) ?? []), [step]]);
    for (const [key, spans] of itemSpans) if (isOpen(spans) && !alive.has(key)) spans.at(-1)![1] = step;

    const changes = [...counts].flatMap(([key, { added, removed, files }]): ItemChange[] => {
      const span = itemSpans.get(key)?.at(-1);
      // A part that came and went inside one step was never there.
      if (!span || (!alive.has(key) && span[1] !== step)) return [];
      return [[key, span[1] === step ? 'gone' : span[0] === step ? 'born' : 'changed', added, removed, files.sort((a, b) => b[1] + b[2] - a[1] - a[2])]];
    });
    steps.push({ hash: commit.hash.slice(0, 7), date: commit.date, subject: commit.subject, changes, ...(uncovered && { uncovered }) });
    gatherProofs(step, alive);
  });

  function gatherProofs(step: number, alive: Set<string>): void {
    const source = (f: File | undefined): Source | undefined => f && { path: f.path, text: blobs.get(f.blob) ?? '' };
    let manifests: Source[] | undefined;
    const tree: Tree = {
      get: (path) => source(files.get(path)),
      folder: foldersOf(() => files.keys()),
      manifests: () => (manifests ??= [...files.values()].filter((f) => MANIFEST.test(f.path)).map((f) => source(f)!)),
    };
    const sourcesOf = (key: string) => [...(itemsNow.get(key) ?? [])].map((f) => source(f)!);
    let routes: ReturnType<typeof routesOf> | undefined;
    const target = (key: string): Target => {
      if (key.startsWith('outside.')) return { service: key.slice(8) };
      const owned = new Set(sourcesOf(key).map((s) => s.path));
      routes ??= routesOf(tree, [...files.values()].map((f) => source(f)!));
      return {
        owns: (path) => owned.has(path),
        symbols: symbols.filter((r) => r.item === key).map((r) => r.symbol!),
        routes: routes.filter((r) => r.files.some((f) => owned.has(f))).map((r) => r.path),
      };
    };
    const there = (key: string) => alive.has(key) || key.startsWith('outside.');
    for (const { link, proofs } of evidence) {
      if (!there(link.from) || !there(link.to)) continue;
      // A bridge on today's map stays once it is there, so nothing more has to be looked up.
      const before = current.has(link.key) ? proofs[step - 1] : undefined;
      proofs[step] = before ?? findProof(tree, sourcesOf(link.from), target(link.to));
    }
  }

  const bridges = Object.fromEntries(
    evidence.map(({ link, proofs }) => [link.key, bridgeLife(link, proofs, itemSpans, current.has(link.key), steps.length)]),
  );
  for (const key of today.atlas.domains.flatMap((d) => d.items.map((i) => i.key))) {
    if (!isOpen(itemSpans.get(key))) throw new Error(`No code is behind ${key} at the end of the history`);
  }
  for (const [key, spans] of itemSpans) {
    if (isOpen(spans) && !today.atlas.domains.some((d) => d.items.some((i) => i.key === key))) throw new Error(`${key} is listed as retired but still has code`);
  }
  for (const { key } of whole.atlas.domains.flatMap((d) => d.items)) if (!itemSpans.has(key)) problems.push(`${key} never had any code`);

  const items = Object.fromEntries(itemSpans);
  const replay: Replay = {
    version: 1,
    atlas: whole.atlas,
    lock: plan.lock,
    scene: plan.scene,
    islands: islandLives(whole.atlas, plan, items, bridges, steps.length),
    items,
    bridges,
    steps,
  };
  const end = stateAt(replay, steps.length - 1).scene;
  if (JSON.stringify(sorted(end)) !== JSON.stringify(sorted(live.scene))) throw new Error("The last frame does not match today's map");

  report.missed = [...missed].map(([path, touches]) => ({ path, touches })).sort((a, b) => b.touches - a.touches);
  return { replay, report };
}

const isOpen = (spans: Span[] | undefined) => !!spans?.length && spans.at(-1)![1] === undefined;

/** For every change, the name its file ends up with. Follows renames through the whole history. */
function followNames(commits: Commit[]): { path: string }[][] {
  const names = new Map<string, { path: string }>();
  return commits.map(({ files }) => {
    const moving = files.map(({ status, path, from = path }) => {
      const name = status === 'A' ? undefined : names.get(from);
      if (name) names.delete(from);
      return name;
    });
    return files.map(({ status, path }, i) => {
      const name = moving[i] ?? { path };
      name.path = path;
      if (status !== 'D') names.set(path, name);
      return name;
    });
  });
}

/** How many lines of `a` are not in `b`. */
function extra(a: string[] = [], b: string[] = []): number {
  const left = new Map<string, number>();
  for (const line of b) left.set(line, (left.get(line) ?? 0) + 1);
  return a.filter((line) => {
    const n = left.get(line) ?? 0;
    left.set(line, n - 1);
    return n <= 0;
  }).length;
}

/** The spans during which both ends exist. */
function together(link: Link, items: Map<string, Span[]>, end: number): Span[] {
  const spans = (key: string): Span[] => (key.startsWith('outside.') ? [[0]] : (items.get(key) ?? []));
  return spans(link.from).flatMap(([a, b = end]) =>
    spans(link.to).flatMap(([c, d = end]): Span[] => {
      const [born, gone] = [Math.max(a, c), Math.min(b, d)];
      return born < gone ? [gone === end ? [born] : [born, gone]] : [];
    }),
  );
}

/**
 * A bridge appears when the code first shows it. One in today's atlas then stays while both ends do;
 * a retired one also goes when the code last showed it.
 */
function bridgeLife(link: Link, proofs: (Proof | undefined)[], items: Map<string, Span[]>, current: boolean, end: number): BridgeLife {
  const chances = together(link, items, end);
  const proven = chances.flatMap(([born, gone]): Span[] => {
    const seen = Array.from({ length: (gone ?? end) - born }, (_, i) => born + i).filter((step) => proofs[step]);
    if (!seen.length) return [];
    const last = current ? gone : seen.at(-1)! + 1;
    return [last === undefined || last === end ? [seen[0]!] : [seen[0]!, last]];
  });
  if (proven.length && (!current || isOpen(proven))) return { spans: proven, proof: proofs[proven[0]![0]]! };
  // Without evidence for its present life, today's atlas is still right that the bridge is there.
  return { spans: proven.length ? [...proven, chances.at(-1)!] : chances, inferred: true };
}

/** Lays out every moment the map changes, checks that nothing moved, and notes the size of each island. */
function islandLives(
  atlas: Atlas,
  plan: { scene: Scene; lock: Lock },
  items: Record<string, Span[]>,
  bridges: Record<string, BridgeLife>,
  end: number,
): Record<string, IslandLife> {
  const moments = new Set([...Object.values(items), ...Object.values(bridges).map((b) => b.spans)].flat(2));
  const lives: Record<string, IslandLife> = {};
  const alive = (spans: Span[] | undefined, step: number) => !!spans?.some(([born, gone]) => born <= step && step < (gone ?? end));
  for (const step of [...moments].filter((m) => m !== undefined && m < end).sort((a, b) => a! - b!) as number[]) {
    const links = atlas.links.filter((l) => alive(bridges[l.key]?.spans, step));
    const frame = layout(
      {
        domains: atlas.domains.map((d) => ({ ...d, items: d.items.filter((i) => alive(items[i.key], step)) })).filter((d) => d.items.length),
        outside: atlas.outside.filter((o) => links.some((l) => l.from === o.key || l.to === o.key)),
        links,
      },
      plan.lock,
    ).scene;
    const moved = firstMoved(frame, plan.scene);
    if (moved) throw new Error(`${moved} is not at its planned place in step ${step}`);

    for (const { id, x, z, w, d } of frame.islands) {
      const life = (lives[id] ??= { spans: [], sizes: [] });
      if (!isOpen(life.spans)) life.spans.push([step]);
      const last = life.sizes.at(-1);
      if (!last || [last.x - x, last.z - z, last.w - w, last.d - d].some((v) => Math.abs(v) > 1e-9)) life.sizes.push({ from: step, x, z, w, d });
    }
    for (const [id, life] of Object.entries(lives)) {
      if (isOpen(life.spans) && !frame.islands.some((i) => i.id === id)) life.spans.at(-1)![1] = step;
    }
  }
  return lives;
}

/** The first thing in a frame that is not where the plan has it. An island may be smaller, but keeps its front right corner. Labels are not checked: the plan's are used throughout. */
export function firstMoved(frame: Scene, plan: Scene): string | undefined {
  const corner = ({ id, x, y, z, w, d, color }: Scene['islands'][number]) => [id, [x + w / 2, y, z + d / 2, color].map((v) => v.toFixed(6))];
  const same = <T>(some: T[], all: T[], id: (t: T) => string, at: (t: T) => unknown) => {
    const planned = new Map(all.map((t) => [id(t), JSON.stringify(at(t))]));
    return some.find((t) => planned.get(id(t)) !== JSON.stringify(at(t)));
  };
  return (
    same(frame.islands, plan.islands, (i) => i.id, corner)?.id ??
    same(frame.items, plan.items, (i) => i.key, (i) => i)?.key ??
    same(frame.bridges, plan.bridges, (b) => b.key, (b) => b.points)?.key
  );
}

function sorted({ islands, items, bridges, causeways }: Scene) {
  const by = <T>(list: T[], id: (t: T) => string) => list.toSorted((a, b) => (id(a) < id(b) ? -1 : 1));
  const fields = (o: object) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
  return {
    islands: by(islands, (i) => i.id).map(fields),
    items: by(items, (i) => i.key).map(fields),
    bridges: by(bridges, (b) => b.key).map(fields),
    causeways: by(causeways, (c) => c.key).map(fields),
  };
}
