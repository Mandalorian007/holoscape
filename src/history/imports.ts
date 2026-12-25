import { posix } from 'node:path';

/** A file as it was at one commit. */
export interface Source {
  path: string;
  text: string;
}

export interface Tree {
  get(path: string): Source | undefined;
  /** The files right inside a folder. */
  folder(path: string): string[];
  /** Every package.json, tsconfig, Cargo.toml and go.mod, which say what names like `@shop/ui` stand for. */
  manifests: () => Source[];
}

export interface Import {
  path: string;
  names: string;
  /** Passed straight on, as an index file does. */
  onward: boolean;
}

type Language = 'js' | 'rust' | 'python' | 'go' | 'c';

const LANGUAGES: [RegExp, Language][] = [
  [/\.(?:[cm]?[jt]sx?|vue|svelte|astro)$/, 'js'],
  [/\.rs$/, 'rust'],
  [/\.pyi?$/, 'python'],
  [/\.go$/, 'go'],
  [/\.(?:c|h|cc|cpp|cxx|hpp|hh|ino)$/, 'c'],
];

export const languageOf = (path: string): Language | undefined => LANGUAGES.find(([ending]) => ending.test(path))?.[1];

/** What a file says it uses. */
export function importsOf(language: Language | undefined, text: string): Import[] {
  const all = (re: RegExp) => [...text.matchAll(re)];
  const plain = (path: string, names = ''): Import => ({ path, names, onward: false });
  switch (language) {
    case 'rust':
      return [
        ...all(/^\s*(?:pub(?:\([^)]*\))?\s+)?mod\s+(\w+)\s*;/gm).map((m) => plain(`self::${m[1]}`)),
        ...all(/\buse\s+([^;]+);/g).flatMap((m) => spread(m[1]!.replace(/\s+/g, ' '))).map((path) => plain(path)),
        // A path used without a `use` first.
        ...all(/\b((?:crate|\w+_\w+)(?:::\w+)+)/g).map((m) => plain(m[1]!)),
      ];
    case 'python':
      return [
        ...all(/^\s*from\s+(\.*[\w.]*)\s+import\s+(\([^)]*\)|[^\n#]+)/gm).map((m) => plain(m[1]!, m[2])),
        ...all(/^\s*import\s+([^\n#]+)/gm).flatMap((m) => m[1]!.split(',').map((part) => plain(part.trim().split(/\s/)[0]!))),
      ];
    case 'go':
      return all(/^import\s*(?:\(([^)]*)\)|([^\n]+))/gm).flatMap(([, block, line]) =>
        [...(block ?? line!).matchAll(/^\s*(?:([\w.]+)\s+)?"([^"\n]+)"/gm)].map(([, alias, path = '']) => {
          const name = alias ?? path.replace(/\/v\d+$/, '').split('/').at(-1)!;
          const used = /^\w+$/.test(name) ? all(new RegExp(`\\b${name}\\.([A-Z]\\w*)`, 'g')).map((m) => m[1]!) : [];
          return plain(path, [...new Set(used)].join(','));
        }),
      );
    case 'c':
      return all(/^\s*#\s*include\s*["<]([^">\n]+)[">]/gm).map((m) => plain(m[1]!));
    default:
      return [
        ...all(/(?:\b(import|export)\b([^'"`;]*?)\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["']([^"'\n]+)["']/g).map(([, word, names = '', path = '']) => ({
          names,
          path,
          onward: word === 'export',
        })),
        ...all(/\bnew URL\(\s*["'](\.[^"'\n]+)["']/g).map((m) => plain(m[1]!)),
      ];
  }
}

/** `a::{b, c::d}` becomes `a::b` and `a::c::d`. */
function spread(use: string): string[] {
  const open = use.indexOf('{');
  if (open < 0) return [use.replace(/\s+as\s+\w+/, '').trim()];
  const parts: string[] = [];
  let [depth, from] = [0, open + 1];
  for (let i = open; i < use.length; i++) {
    const c = use[i]!;
    if (c === '{') depth++;
    else if (c === '}') depth--;
    if ((c === ',' && depth === 1) || (c === '}' && depth === 0)) {
      parts.push(use.slice(from, i));
      from = i + 1;
    }
    if (depth === 0) break;
  }
  const start = use.slice(0, open).trim();
  return parts.filter((p) => p.trim()).flatMap((p) => spread(start + p.trim()));
}

const ENDINGS = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.mts', '.vue', '.svelte', '.astro', '/index.ts', '/index.tsx', '/index.js'];

function findJs(tree: Tree, bases: string[]): string | undefined {
  return bases
    // Code names the built file, the repo holds the one it was built from.
    .flatMap((base) => [base, base.replace(/\.([cm]?)jsx?$/, ''), base.replace(/\.d\.ts$/, '')])
    .flatMap((base) => [base, base.replace(/(^|\/)(dist|build|lib)\//, '$1src/')])
    .flatMap((base) => ENDINGS.map((end) => base + end))
    .find((p) => tree.get(p));
}

interface Alias {
  /** What stands before and after the `*`. Without a star there is only `before`. */
  before: string;
  after?: string;
  to: string[];
}

const aliases = new WeakMap<Tree, Alias[]>();

function aliasesOf(tree: Tree): Alias[] {
  let list = aliases.get(tree);
  if (!list) {
    list = tree.manifests().flatMap(({ path, text }) => {
      const dir = posix.dirname(path);
      const at = (p: string) => posix.join(dir, p);
      const alias = (name: string, to: string[]): Alias => {
        const [before = '', after] = name.split('*');
        return { before, ...(after !== undefined && { after }), to };
      };
      if (/tsconfig[^/]*\.json$/.test(path)) {
        const base = /"baseUrl"\s*:\s*"([^"]*)"/.exec(text)?.[1] ?? '.';
        const block = /"paths"\s*:\s*\{([^}]*)\}/.exec(text)?.[1] ?? '';
        return [...block.matchAll(/"([^"]+)"\s*:\s*\[([^\]]*)\]/g)].map(([, name = '', to = '']) =>
          alias(name, [...to.matchAll(/"([^"]+)"/g)].map((m) => at(posix.join(base, m[1]!)))),
        );
      }
      if (!path.endsWith('package.json')) return [];
      try {
        const { name, exports, main, module } = JSON.parse(text) as Record<string, unknown>;
        if (typeof name !== 'string' || !name) return [];
        const strings = (v: unknown): string[] => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);
        const map = exports && typeof exports === 'object' ? Object.entries(exports) : [];
        const entries = map.some(([key]) => key.startsWith('.')) ? map : [['.', exports] as const];
        return [
          ...entries.map(([key, to]) => alias(name + key.slice(1), strings(to).map(at))),
          alias(name, [main, module, './index', './src/index', './src/main', './src/lib'].flatMap(strings).map(at)),
          alias(`${name}/*`, [at('*'), at('src/*')]),
        ];
      } catch {
        return [];
      }
    });
    // The most specific name wins, as it does for Node and TypeScript.
    list.sort((a, b) => b.before.length - a.before.length);
    aliases.set(tree, list);
  }
  return list;
}

function resolveJs(tree: Tree, from: string, path: string): string | undefined {
  if (path.startsWith('.')) return findJs(tree, [posix.join(posix.dirname(from), path)]);
  for (const { before, after, to } of aliasesOf(tree)) {
    const fits = after === undefined ? path === before : path.length >= before.length + after.length && path.startsWith(before) && path.endsWith(after);
    const rest = after === undefined ? '' : path.slice(before.length, path.length - after.length);
    const found = fits && findJs(tree, to.map((t) => t.replaceAll('*', rest)));
    if (found) return found;
  }
  return /^[@~]\//.test(path) ? findJs(tree, [path.slice(2), `src/${path.slice(2)}`]) : undefined;
}

function resolveRust(tree: Tree, from: string, path: string): string | undefined {
  const [first = '', ...rest] = path.split('::').map((p) => p.trim());
  const at = `/${from}`.lastIndexOf('/src/');
  const root = at < 0 ? posix.dirname(from) : from.slice(0, at + 3);
  // `a/b.rs` and `a/b/mod.rs` both hold the module `a::b`, whose children live in `a/b/`.
  const own = /(^|\/)(mod|lib|main)\.rs$/.test(from) ? posix.dirname(from) : from.replace(/\.rs$/, '');
  let base: string | undefined;
  let names = rest;
  if (first === 'crate') base = root;
  else if (first === 'self') base = own;
  else if (first === 'super') base = posix.dirname(own);
  else {
    const crate = tree.manifests().find((m) => m.path.endsWith('Cargo.toml') && /^\s*name\s*=\s*"([^"]+)"/m.exec(m.text)?.[1]?.replaceAll('-', '_') === first);
    if (crate) base = posix.join(posix.dirname(crate.path), 'src');
  }
  if (base === undefined) return undefined;
  while (names[0] === 'super') {
    base = posix.dirname(base);
    names = names.slice(1);
  }
  // The last names may be a type or a function inside the module.
  for (let n = names.length; n > 0; n--) {
    const stem = posix.join(base, ...names.slice(0, n));
    const found = [`${stem}.rs`, `${stem}/mod.rs`].find((p) => tree.get(p));
    if (found) return found;
  }
  return [`${base}/lib.rs`, `${base}/main.rs`, `${base}/mod.rs`, `${base}.rs`].find((p) => p !== from && tree.get(p));
}

function resolvePython(tree: Tree, from: string, { path, names }: Import): string[] {
  const dots = /^\.*/.exec(path)![0].length;
  const parts = path.slice(dots).split('.').filter(Boolean);
  const here = posix.dirname(from);
  const bases = dots ? [posix.join(here, ...Array<string>(dots - 1).fill('..'))] : [here, '.', 'src', ...ancestors(here)];
  const wanted = names.replace(/[()]/g, '').split(',').map((n) => n.trim().split(/\s/)[0]!).filter((n) => /^\w+$/.test(n));
  for (const base of bases) {
    const stem = posix.join(base, ...parts);
    const inside = wanted.map((n) => `${stem}/${n}.py`).filter((p) => tree.get(p));
    const module = parts.length || dots ? [`${stem}.py`, `${stem}/__init__.py`].find((p) => tree.get(p)) : undefined;
    if (inside.length || module) return [...inside, ...(module ? [module] : [])];
  }
  return [];
}

const ancestors = (dir: string): string[] => (dir === '.' || dir === '/' ? [] : [posix.dirname(dir), ...ancestors(posix.dirname(dir))]);

/** Go imports a whole folder, so the files that define what is used from it count. */
function resolveGo(tree: Tree, from: string, { path, names }: Import): string[] {
  const modules = tree.manifests().flatMap((m) => {
    const name = m.path.endsWith('go.mod') && /^\s*module\s+"?([^\s"]+)/m.exec(m.text)?.[1];
    if (!name || (path !== name && !path.startsWith(`${name}/`))) return [];
    const dir = posix.dirname(m.path);
    return [{ dir, to: posix.join(dir, path.slice(name.length + 1)), around: dir === '.' || from.startsWith(`${dir}/`) }];
  });
  // Its own module comes before another of the same name, such as one made for a test.
  modules.sort((a, b) => Number(b.around) - Number(a.around) || b.dir.length - a.dir.length);
  for (const { to } of modules) {
    const files = tree.folder(to).filter((p) => p.endsWith('.go') && !p.endsWith('_test.go')).sort();
    if (!files.length) continue;
    const any = names.replaceAll(',', '|');
    const defines = new RegExp(`^(?:(?:func|type|var|const)\\s+|\\t)(?:${any})\\b`, 'm');
    const found = any ? files.filter((p) => defines.test(tree.get(p)?.text ?? '')) : [];
    return found.length ? found : [files.find((p) => posix.basename(p, '.go') === posix.basename(to)) ?? files[0]!];
  }
  return [];
}

function resolveC(tree: Tree, from: string, path: string): string | undefined {
  const here = posix.dirname(from);
  return [here, ...ancestors(here)].flatMap((dir) => ['', 'include', 'src', 'lib'].map((sub) => posix.join(dir, sub, path))).find((p) => tree.get(p));
}

/** The files of this repo an import leads to. An index file only passes on, so the files behind it that hold the names count too. */
export function reach(tree: Tree, from: string, what: Import, factsOf: (source: Source) => { imports: Import[] }, depth = 3): string[] {
  const language = languageOf(from);
  if (language === 'python') return resolvePython(tree, from, what);
  if (language === 'go') return resolveGo(tree, from, what);
  const found = language === 'rust' ? resolveRust(tree, from, what.path) : language === 'c' ? resolveC(tree, from, what.path) : resolveJs(tree, from, what.path);
  if (!found) return [];
  const source = tree.get(found)!;
  if (language !== 'js' || !depth) return [found];
  const wanted = what.names.replace(/\btype\b|\bas\s+\w+/g, '').match(/[\w$]+/g) ?? [];
  if (!wanted.length || what.names.includes('*')) return [found];
  const onward = factsOf(source).imports.filter((i) => i.onward);
  return [
    found,
    ...onward.flatMap((next) => {
      const star = next.names.includes('*');
      const passed = wanted.filter((name) => star || new RegExp(`(^|[^\\w$])${name.replaceAll('$', '\\$')}([^\\w$]|$)`).test(next.names));
      if (!passed.length) return [];
      return reach(tree, found, { ...next, names: passed.join(',') }, factsOf, depth - 1).filter(
        (path) => !star || new RegExp(`\\bexport\\b[^\\n]*\\b(${passed.map((n) => n.replaceAll('$', '\\$')).join('|')})\\b`).test(tree.get(path)?.text ?? ''),
      );
    }),
  ];
}

/** Lists folders, sorting the paths only once and only if someone asks. */
export function foldersOf(paths: () => Iterable<string>): Tree['folder'] {
  let folders: Map<string, string[]> | undefined;
  return (path) => {
    if (!folders) {
      folders = new Map();
      for (const p of paths()) {
        const dir = posix.dirname(p);
        const there = folders.get(dir);
        if (there) there.push(p);
        else folders.set(dir, [p]);
      }
    }
    return folders.get(path) ?? [];
  };
}
