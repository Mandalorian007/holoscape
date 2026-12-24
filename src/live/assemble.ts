import { parseAtlas } from '../atlas/parse.ts';
import type { Atlas, Domain, Item, Kind } from '../atlas/types.ts';
import { flat, rulesFor, settle as place, type Ground } from '../grow/settle.ts';
import { definition, isCode, ownerOf, rulesOf, type Rule } from '../history/paths.ts';
import type { Lane, Live, LiveFile, Places } from './types.ts';

export interface RawLane extends Omit<Lane, 'files'> {
  files: (Omit<LiveFile, 'items'> & { from?: string })[];
  /** Its own version of the map, if the repo keeps one. */
  atlas?: string;
  /** Text of a file as it is there now. */
  read: (path: string) => string | undefined;
}

export interface Raw {
  now: number;
  atlas: string;
  /** Files on the main branch, with their lines. */
  files: ReadonlyMap<string, number>;
  /** Text of a file on the main branch. */
  read: (path: string) => string | undefined;
  lanes: RawLane[];
  /** Set for a map that grows by itself, to the name of the project. New work gets the place it will have once it is committed. */
  grows?: string;
  /** Where the main branch is. */
  main: Live['main'];
  places?: Places;
}

/** Holds work that is near no domain in particular. */
export const UNMAPPED = 'unmapped';
/** Holds what every project has and no part covers, so that all work is seen somewhere. */
export const PROJECT = 'project';
/** New parts drawn at once. Someone adding fifty folders is not adding fifty parts. */
const MOST_LOOSE = 12;
/** Share of the mapped files around a new one that a domain needs to claim it. */
const NEAR = 0.6;

/** Puts work on the map. No model, no guessing about code: a path either matches a line or it does not. */
export function assembleLive({ now, atlas: text, files: base, read, lanes, grows, main: tip, places }: Raw): Live {
  const main = parseAtlas(text).atlas;
  if (grows !== undefined) catchUp(main, base, grows);
  const mainRules = rulesOf(itemsOf(main));
  const maps = lanes.map((lane) => (lane.atlas === undefined || lane.atlas === text ? main : parseAtlas(lane.atlas).atlas));
  const atlas = merge([main, ...maps]);

  const lines = new Map<string, number>();
  const alive = new Set<string>();
  const count = (key: string, n: number) => lines.set(key, (lines.get(key) ?? 0) + n);
  const mapped = new Map<string, string>();
  for (const [path, n] of base) {
    const key = ownerOf(mainRules, path);
    if (!key) continue;
    mapped.set(path, key);
    alive.add(key);
    count(key, n);
  }
  for (const rule of mainRules) {
    const found = rule.symbol && [...base.keys()].filter((path) => rule.test.test(path)).flatMap((path) => definition(read(path) ?? '', rule.symbol!) ?? []);
    if (!found || !found.length) continue;
    alive.add(rule.item);
    count(rule.item, found.length);
  }

  const homeless: { file: LiveFile; path: string }[] = [];
  const placed = lanes.map(({ files, atlas: _, read: readHere, ...lane }, i): Lane => {
    const rules = maps[i] === main ? mainRules : rulesOf(itemsOf(maps[i]!));
    return {
      ...lane,
      files: files
        .map(({ from, ...file }): LiveFile => {
          const { path, status, added, removed } = file;
          const { keys, shared } = partsIn(rules, path, () => [read(from ?? path), status === 'D' ? undefined : readHere(path)]);
          // A file that moved stays with its part, unless its new place says otherwise.
          const old = grows !== undefined && !keys.length && from ? ownerOf(rules, from) : undefined;
          if (old) keys.push(old);
          for (const key of keys) {
            count(key, added - removed);
            if (status !== 'D') alive.add(key);
          }
          if (keys[0] && status !== 'D') mapped.set(path, keys[0]);
          const placed = { ...file, items: keys };
          if (!keys.length && !shared && isCode(path)) homeless.push({ file: placed, path });
          return placed;
        })
        .sort((a, b) => b.at - a.at || (a.path < b.path ? -1 : 1)),
    };
  });

  const loose = grows === undefined ? settle(homeless, mapped, atlas) : growInto(atlas, homeless, mapped, base, grows);
  for (const { file } of homeless) for (const key of file.items) count(key, file.added - file.removed);
  if (grows !== undefined) prune(atlas, new Set([...alive, ...Object.keys(loose), ...placed.flatMap((l) => l.files.flatMap((f) => f.items))]));
  const written = new Set(itemsOf(atlas).map((i) => i.key));
  addRest(atlas, base, placed, mainRules, count);
  const known = itemsOf(atlas).map((i) => i.key);
  return {
    version: 1,
    now,
    main: tip,
    ...(places && { places }),
    ...(grows !== undefined && { grows: true as const }),
    atlas,
    loose,
    planned: grows === undefined ? known.filter((key) => written.has(key) && !alive.has(key) && !(key in loose)) : [],
    lines: Object.fromEntries(known.map((key) => [key, Math.max(0, lines.get(key) ?? 0)])),
    lanes: placed,
  };
}

/** What a file that belongs to no part is, by its name. */
function restOf(path: string): { id: string; kind: Kind } {
  if (/\.(md|mdx|txt|rst|adoc)$|(^|\/)(LICENSE|NOTICE)$/i.test(path)) return { id: 'docs', kind: 'asset' };
  if (isCode(path)) return { id: 'shared', kind: 'rules' };
  if (/\.(png|jpe?g|gif|svg|webp|avif|ico|mp[34]|mov|webm|wav|ogg|woff2?|ttf|otf|pdf|glb|gltf)$/i.test(path)) return { id: 'files', kind: 'asset' };
  return { id: 'settings', kind: 'tool' };
}

/** Gives docs, settings and other files between the parts an island of their own. They are the same on every map, so it stays put. */
function addRest(atlas: Atlas, base: ReadonlyMap<string, number>, lanes: Lane[], rules: Rule[], count: (key: string, n: number) => void): void {
  let id = PROJECT;
  for (let n = 2; atlas.domains.some((d) => d.id === id); n++) id = `${PROJECT}-${n}`;
  const items = new Map<string, Item>();
  const put = (path: string): string => {
    const rest = restOf(path);
    const key = `${id}.${rest.id}`;
    if (!items.has(key)) items.set(key, { ...rest, key, domain: id, paths: [] });
    return key;
  };
  // Written by tools, and longer than anything people write.
  const written = (path: string) => !/(^|[/.-])lock(\.\w+)?$|\.(lock|snap|csv|jsonl?)$/i.test(path);
  const inside = rules.filter((r) => r.symbol);
  for (const [path, n] of base) {
    if (isCode(path) || ownerOf(rules, path) || inside.some((r) => r.test.test(path))) continue;
    const key = put(path);
    if (written(path)) count(key, n);
  }
  for (const file of lanes.flatMap((lane) => lane.files)) {
    if (file.items.length) continue;
    const key = put(file.path);
    file.items = [key];
    if (written(file.path)) count(key, file.added - file.removed);
  }
  if (items.size) atlas.domains = [...atlas.domains, { id, items: [...items.values()].sort((a, b) => (a.id < b.id ? -1 : 1)) }];
}

/** On a map that grows nothing is planned: a part whose code is gone everywhere is only there for the history. */
function prune(atlas: Atlas, there: ReadonlySet<string>): void {
  const gone = new Set(itemsOf(atlas).flatMap((i) => (there.has(i.key) ? [] : [i.key])));
  for (const domain of atlas.domains) domain.items = domain.items.filter((i) => !gone.has(i.key));
  atlas.domains = atlas.domains.filter((d) => d.items.length);
  atlas.links = atlas.links.filter((l) => !gone.has(l.from) && !gone.has(l.to));
}

const groundOf = (atlas: Atlas): Ground[] => atlas.domains.map((d) => ({ id: d.id, parts: d.items.map(({ id, kind, paths }) => ({ id, kind: kind as Kind, paths: [...paths] })) }));

/** Brings the domains of an atlas in line with the ground, and gives the new parts. */
function redraw(atlas: Atlas, map: Ground[]): Item[] {
  const known = new Map(itemsOf(atlas).map((i) => [i.key, i]));
  const added: Item[] = [];
  atlas.domains = map.map((d) => ({
    id: d.id,
    items: d.parts.map(({ id, kind, paths }) => {
      const old = known.get(`${d.id}.${id}`);
      const item: Item = { ...old, key: `${d.id}.${id}`, domain: d.id, id, kind, paths };
      if (!old) added.push(item);
      return item;
    }),
  }));
  return added;
}

/** Places code that is on the main branch already and not on the map yet, such as what landed a moment ago. */
function catchUp(atlas: Atlas, base: ReadonlyMap<string, number>, start: string): void {
  const rules = rulesOf(itemsOf(atlas));
  const code = [...base.keys()].filter(isCode);
  const owners = new Map(code.map((path) => [path, ownerOf(rules, path)]));
  const homeless = code.filter((path) => !owners.get(path));
  const map = groundOf(atlas);
  if (homeless.length && place(map, homeless, new Map([...owners].filter((e): e is [string, string] => !!e[1])), flat(code) ? start : undefined)) redraw(atlas, map);
}

/** Places new work the way the map will once it is committed, so that nothing moves or changes its name then. */
function growInto(atlas: Atlas, homeless: { file: LiveFile; path: string }[], mapped: ReadonlyMap<string, string>, base: ReadonlyMap<string, number>, start: string): Record<string, string> {
  const paths = homeless.filter(({ file }) => file.status !== 'D').map(({ path }) => path);
  if (!paths.length) return {};
  const map = groundOf(atlas);
  place(map, [...new Set(paths)], mapped, flat([...new Set([...[...base.keys()].filter(isCode), ...paths])]) ? start : undefined);
  const added = redraw(atlas, map);
  const rules = rulesFor(map);
  for (const { file, path } of homeless) {
    const key = ownerOf(rules, path);
    if (key) file.items = [key];
  }
  return Object.fromEntries(added.map((i) => [i.key, i.paths[0]!]));
}

const itemsOf = (atlas: Atlas): Item[] => atlas.domains.flatMap((d) => d.items);

/** The parts an edit to a file belongs to. In a shared file, only the definitions that differ. */
function partsIn(rules: Rule[], path: string, texts: () => [string | undefined, string | undefined]): { keys: string[]; shared: boolean } {
  const inside = rules.filter((r) => r.symbol && r.test.test(path));
  if (inside.length) {
    const [before, after] = texts();
    const at = (text: string | undefined, symbol: string) => definition(text ?? '', symbol)?.join('\n');
    const keys = inside.filter(({ symbol }) => at(before, symbol!) !== at(after, symbol!)).map((r) => r.item);
    if (keys.length) return { keys: [...new Set(keys)], shared: true };
  }
  // A test beside its subject belongs with it.
  const key = ownerOf(rules, path) ?? ownerOf(rules, path.replace(/[._](test|spec)(?=\.\w+$)/, ''));
  return { keys: key ? [key] : [], shared: !!inside.length };
}

/** Everything on any of the maps. For a part that several have, the first one counts. */
function merge(maps: Atlas[]): Atlas {
  const domains = new Map<string, Domain>();
  const outside = new Map<string, Item>();
  const links = new Map<string, Atlas['links'][number]>();
  for (const map of new Set(maps)) {
    for (const { id, items } of map.domains) {
      const domain = domains.get(id) ?? { id, items: [] };
      domains.set(id, domain);
      for (const item of items) if (!domain.items.some((i) => i.key === item.key)) domain.items.push(item);
    }
    for (const item of map.outside) if (!outside.has(item.key)) outside.set(item.key, item);
    for (const link of map.links) if (!links.has(link.key)) links.set(link.key, link);
  }
  return { domains: [...domains.values()], outside: [...outside.values()], links: [...links.values()] };
}

/**
 * Gives code that no line covers a part of its own, so that it is seen. The part is the highest folder with
 * nothing mapped in it, or else the file itself, on the island that most of its surroundings belong to.
 */
function settle(homeless: { file: LiveFile; path: string }[], mapped: ReadonlyMap<string, string>, atlas: Atlas): Record<string, string> {
  const around = new Map<string, Map<string, number>>();
  for (const [path, key] of mapped) {
    const domain = key.split('.')[0]!;
    for (const folder of foldersOf(path)) {
      const counts = around.get(folder) ?? new Map<string, number>();
      around.set(folder, counts.set(domain, (counts.get(domain) ?? 0) + 1));
    }
  }
  const groups = new Map<string, LiveFile[]>();
  for (const { file, path } of homeless) {
    const group = foldersOf(path).find((folder) => !around.has(folder)) ?? path;
    groups.set(group, [...(groups.get(group) ?? []), file]);
  }
  const size = (files: LiveFile[]) => files.reduce((sum, f) => sum + f.added + f.removed, 0);
  const loose: Record<string, string> = {};
  const shown = [...groups].sort(([a, x], [b, y]) => size(y) - size(x) || (a < b ? -1 : 1)).slice(0, MOST_LOOSE);
  // By path, so that a part keeps its name and place while others grow.
  for (const [group, files] of shown.sort(([a], [b]) => (a < b ? -1 : 1))) {
    const cut = group.lastIndexOf('/');
    const counts = [...(around.get(group.slice(0, Math.max(0, cut))) ?? [])].sort((a, b) => b[1] - a[1]);
    const total = counts.reduce((sum, [, n]) => sum + n, 0);
    const home = counts[0] && counts[0][1] >= total * NEAR ? counts[0][0] : UNMAPPED;
    let domain = atlas.domains.find((d) => d.id === home);
    if (!domain) atlas.domains.push((domain = { id: home, items: [] }));
    const name = group.slice(cut + 1).replace(/\.\w+$/, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'new';
    let id = name;
    for (let n = 2; domain.items.some((i) => i.id === id); n++) id = `${name}-${n}`;
    const key = `${home}.${id}`;
    const path = foldersOf(files[0]!.path).includes(group) ? `${group}/*` : group;
    domain.items.push({ key, domain: home, id, kind: 'unknown', paths: [path] });
    loose[key] = path;
    for (const file of files) file.items = [key];
  }
  return loose;
}

/** `a/b/c.ts` lies in `a` and `a/b`, from the top down. */
const foldersOf = (path: string): string[] => path.split('/').slice(0, -1).map((_, i, all) => all.slice(0, i + 1).join('/'));
