import type { Kind } from '../atlas/types.ts';
import { ownerOf, rulesOf, type Rule } from '../history/paths.ts';

/** A map while it grows. The same as an atlas, but easy to change. */
export interface Part {
  id: string;
  kind: Kind;
  paths: string[];
  /** Placed by its folder alone. Nobody has named it yet. */
  fresh?: true;
}
export interface Ground {
  id: string;
  parts: Part[];
}

/** Folders that say how a repo is built and nothing about what it does. */
const PLAIN = new Set(['src', 'lib', 'app', 'source', 'internal', 'cmd', 'pkg', 'packages', 'apps', 'modules', 'services', 'main']);
/** Share of the mapped files around a new folder that a domain needs to claim it. */
const NEAR = 0.6;
const MOST_DOMAINS = 14;
const MOST_PARTS = 7;
/** Holds what arrives when the map has no room for another domain. */
export const UNSORTED = 'unsorted';

export const foldersOf = (path: string): string[] => path.split('/').slice(0, -1).map((_, i, all) => all.slice(0, i + 1).join('/'));
const lastOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const nameOf = (text: string) => text.replace(/\.\w+$/, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'new';

/** Whether a file lies in no folder that says what it is about. */
const lone = (path: string) => foldersOf(path).every((f) => PLAIN.has(lastOf(f)));

/** Whether much of the code lies in no folder that says anything. Then its files are all there is to go by. */
export const flat = (code: string[]): boolean => code.filter(lone).length * 3 > code.length;

/** A first guess at what a part is, from its path. */
export function kindOf(path: string): Kind {
  const has = (words: string) => new RegExp(`(^|[/_-])(${words})s?([/_.-]|$)`, 'i').test(path);
  if (has('test|e2e|script|harness|bench|tool|testing|ci|github|example|demo')) return 'tool';
  if (has('page|view|screen|component|ui|route|template')) return 'page';
  if (has('api|server|host|sdk|handler|client')) return 'api';
  if (has('db|store|storage|schema|save|model|migration')) return 'db';
  if (has('auth|login|session|account')) return 'auth';
  if (has('net|socket|stream|live|realtime')) return 'live';
  if (has('job|worker|queue|cron|event')) return 'job';
  if (has('asset|art|audio|sound|i18n|level|content')) return 'asset';
  if (has('engine|core|render|sim|loop|platform|input|fx|physics')) return 'engine';
  return 'rules';
}

export const rulesFor = (map: Ground[]): Rule[] =>
  rulesOf(map.flatMap((d) => d.parts.map((p) => ({ key: `${d.id}.${p.id}`, domain: d.id, id: p.id, kind: p.kind, paths: p.paths }))));

/**
 * Gives new code a place by its folder, and changes nothing that is there. A new folder joins the domain that most
 * of its surroundings belong to, or else starts one of its own. In a project without folders, `start` names its first
 * domain, and each file is a part. Returns whether anything was added.
 */
export function settle(map: Ground[], homeless: string[], mapped: ReadonlyMap<string, string>, start?: string): boolean {
  let added = false;
  const around = new Map<string, Map<string, number>>();
  const note = (path: string, domain: string) => {
    for (const folder of foldersOf(path)) {
      const counts = around.get(folder) ?? new Map<string, number>();
      around.set(folder, counts.set(domain, (counts.get(domain) ?? 0) + 1));
    }
  };
  for (const [path, key] of mapped) note(path, key.split('.')[0]!);

  for (const path of homeless.toSorted()) {
    if (ownerOf(rulesFor(map), path)) continue;
    const folders = foldersOf(path);
    const telling = folders.filter((f) => !PLAIN.has(lastOf(f)));
    if (!telling.length) {
      // An entry point or a setting. It says nothing by itself, unless there is nothing else.
      if (start === undefined) continue;
      const domain = homeFor(map, folders.at(-1), around, nameOf(start));
      addTo(domain, nameOf(lastOf(path).replace(/[._](test|spec)(?=\.\w+$)/, '')), kindOf(lastOf(path)), path);
      note(path, domain.id);
      added = true;
      continue;
    }
    const near = (folder: string): string | undefined => {
      if (PLAIN.has(lastOf(folder))) return undefined;
      const counts = [...(around.get(folder) ?? [])].sort((a, b) => b[1] - a[1]);
      const total = counts.reduce((sum, [, n]) => sum + n, 0);
      return counts[0] && counts[0][1] >= total * NEAR ? counts[0][0] : undefined;
    };
    const claimed = telling.toReversed().map(near).find((d) => d !== undefined);
    const wanted = claimed ?? nameOf(lastOf(telling[0]!));
    let domain = map.find((d) => d.id === wanted);
    if (!domain) {
      const id = map.length < MOST_DOMAINS ? wanted : UNSORTED;
      domain = map.find((d) => d.id === id) ?? { id, parts: [] };
      if (!map.includes(domain)) map.push(domain);
    }
    // The part is the first folder nothing on the map lives in, at most one below the domain's own.
    const free = telling.find((f) => !around.has(f));
    let folder = claimed ? (free ?? telling.at(-1)!) : telling[Math.min(1, telling.length - 1)]!;
    if (domain.parts.length >= MOST_PARTS && !domain.parts.some((p) => p.paths.includes(`${folder}/*`))) folder = telling[0]!;
    const rule = `${folder}/*`;
    const last = nameOf(lastOf(folder));
    addTo(domain, last === domain.id ? 'core' : last, kindOf(`${folder}/`), rule);
    note(path, domain.id);
    added = true;
  }
  return added;
}

/** Gives a domain one more path, on a part of its own while there is room. */
function addTo(domain: Ground, id: string, kind: Kind, path: string): void {
  const same = domain.parts.find((p) => p.id === id);
  if (same) {
    if (!same.paths.includes(path)) same.paths.push(path);
  } else if (domain.parts.length >= MOST_PARTS) domain.parts.at(-1)!.paths.push(path);
  else domain.parts.push({ id, kind, paths: [path], fresh: true });
}

/** The domain most files around a lone one belong to, or the largest, or a first one. */
function homeFor(map: Ground[], folder: string | undefined, around: ReadonlyMap<string, ReadonlyMap<string, number>>, start: string): Ground {
  const [most] = [...((folder && around.get(folder)) || [])].sort((a, b) => b[1] - a[1]);
  const domain = map.find((d) => d.id === most?.[0]) ?? map.find((d) => d.id === start) ?? map.toSorted((a, b) => b.parts.length - a.parts.length)[0];
  if (domain) return domain;
  const first: Ground = { id: start, parts: [] };
  map.push(first);
  return first;
}

/** Files that move keep their part: the part's paths learn the new folder. */
export function follow(map: Ground[], moves: { from: string; to: string }[]): boolean {
  let changed = false;
  for (const { from, to } of moves) {
    const rules = rulesFor(map);
    const key = ownerOf(rules, from);
    if (!key || ownerOf(rules, to)) continue;
    const part = map.flatMap((d) => d.parts.map((p) => ({ key: `${d.id}.${p.id}`, p }))).find((x) => x.key === key)!.p;
    const [a, b] = [from.split('/'), to.split('/')];
    while (a.length > 1 && b.length > 1 && a.at(-1) === b.at(-1)) [a.pop(), b.pop()];
    const [old, now] = [a.join('/'), b.join('/')];
    // Everything under the old folder most likely moves along, so every part there learns the new one.
    const parts = old === from ? [part] : map.flatMap((d) => d.parts);
    for (const p of parts) {
      for (const rule of [...p.paths]) {
        // The folder itself may be gone from the new path: `packages/engine/src` becomes `src`.
        const next = rule.startsWith(`${old}/`) ? `${now}/${rule.slice(old.length + 1)}` : undefined;
        if (next && !p.paths.includes(next)) (p.paths.push(next), (changed = true));
      }
    }
    if (!ownerOf(rulesFor(map), to)) (part.paths.push(to), (changed = true));
  }
  return changed;
}
