import { posix } from 'node:path';
import type { Proof } from '../../src/replay/types.ts';

/** A file as it was at one commit. */
export interface Source {
  path: string;
  text: string;
}

export interface Tree {
  get(path: string): Source | undefined;
}

/** The far end of a link: an outside service, or an item with its files, its symbols in shared files and the routes it answers. */
export type Target = { service: string } | { owns: (path: string) => boolean; symbols: string[]; routes: string[] };

interface Facts {
  imports: { path: string; names: string }[];
  calls: string[];
  strings: string[];
  /** Routes the file declares, with the name of what answers them. */
  routes: { path: string; handler?: string }[];
}

const cache = new Map<string, Facts>();

function factsOf(text: string): Facts {
  const known = cache.get(text);
  if (known) return known;
  // `Id<"users">` only names a type. It does not show that anything reads the table.
  const code = text.replace(/\b(?:Id|Doc)<\s*["'][^"']*["']\s*>/g, '');
  const all = (re: RegExp) => [...code.matchAll(re)];
  const facts: Facts = {
    imports: all(/(?:\b(?:import|export)\b([^'"`;]*?)\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["']([^"'\n]+)["']/g).map(([, names = '', path = '']) => ({ names, path })),
    calls: all(/\b(?:api|internal)\.((?:\w+\.)+)\w+/g).map(([, path = '']) => path.slice(0, -1).replaceAll('.', '/')),
    strings: all(/"([^"\n]*)"|'([^'\n]*)'|`([^`]*)`/g).map((m) => m[1] ?? m[2] ?? m[3] ?? ''),
    routes: [
      ...all(/\bpath:\s*["'](\/[^"']+)["'][^}]*?\bhandler:?\s*(\w+)?/g),
      ...all(/\.(?:get|post|put|patch|delete|all)\(\s*["'](\/[^"']+)["'](?:\s*,\s*(\w+))?/g),
    ].map(([, path = '', handler]) => ({ path, ...(handler && { handler }) })),
  };
  cache.set(text, facts);
  return facts;
}

const ENDINGS = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '/index.ts', '/index.tsx', '/index.js'];

/** The file an import names, or nothing if it is a package. `@/x` is taken from the root or from `src`. */
function resolve(tree: Tree, from: string, path: string): string | undefined {
  const bases = path.startsWith('.') ? [posix.join(posix.dirname(from), path)] : /^[@~]\//.test(path) ? [path.slice(2), `src/${path.slice(2)}`] : [];
  return bases
    .flatMap((base) => [base, base.replace(/\.m?js$/, '')])
    .flatMap((base) => ENDINGS.map((end) => base + end))
    .find((p) => tree.get(p));
}

/** The address a Next.js file answers at, with `*` for its parameters. */
function addressOf(path: string): string | undefined {
  const m = /(?:^|\/)app\/(.*?)\/?(?:page|route)\.[jt]sx?$/.exec(path);
  return m ? '/' + m[1]!.split('/').filter((s) => s && !s.startsWith('(')).map((s) => (s.startsWith('[') ? '*' : s)).join('/') : undefined;
}

/**
 * Whether some string holds the address, whole or behind a host, and not as the start of a longer one.
 * Its last part alone will do when that is distinctive, since a helper may add the rest.
 */
function callsRoute(strings: string[], address: string): boolean {
  if (address === '/') return false;
  const body = address.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]+');
  const re = new RegExp(`(^|[\\w}])${body}($|[?#])`);
  const last = address.slice(address.lastIndexOf('/') + 1);
  return strings.some((s) => re.test(s) || (last.includes('-') && s === last));
}

/** Looks for the first sign in the code that one part uses another. */
export function findProof(tree: Tree, from: Source[], to: Target): Proof | undefined {
  for (const { path: file, text } of from) {
    const { imports, calls, strings } = factsOf(text);
    if ('service' in to) {
      const { service } = to;
      const parts = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/);
      const hosts = strings.flatMap((s) => /^https?:\/\/([^/\s]+)/.exec(s)?.[1] ?? []);
      if ([...imports.map((i) => i.path), ...hosts].some((s) => parts(s).includes(service.toLowerCase()))) return { kind: 'service', file };
      continue;
    }
    if (imports.some((i) => to.owns(resolve(tree, file, i.path) ?? ''))) return { kind: 'import', file };
    if (calls.some((c) => to.owns(`convex/${c}.ts`))) return { kind: 'call', file };
    if (to.symbols.some((s) => strings.includes(s))) return { kind: 'table', file };
    if (to.routes.some((r) => callsRoute(strings, r))) return { kind: 'route', file };
  }
  return undefined;
}

/** Every address the files answer at, with the files behind it: a router names one and its handler lives in another. */
export function routesOf(tree: Tree, files: Source[]): { path: string; files: string[] }[] {
  return files.flatMap(({ path: file, text }) => {
    const { routes, imports } = factsOf(text);
    const page = addressOf(file);
    const declared = routes.map(({ path, handler }) => {
      const source = handler && imports.find((i) => new RegExp(`\\b${handler}\\b`).test(i.names));
      const answer = source && resolve(tree, file, source.path);
      return { path, files: answer ? [file, answer] : [file] };
    });
    return page ? [...declared, { path: page, files: [file] }] : declared;
  });
}
