import type { Proof } from '../../src/replay/types.ts';
import { importsOf, languageOf, reach, type Import, type Source, type Tree } from './imports.ts';

/** The far end of a link: an outside service, or an item with its files, its symbols in shared files and the routes it answers. */
export type Target = { service: string } | { owns: (path: string) => boolean; symbols: string[]; routes: string[] };

interface Facts {
  imports: Import[];
  calls: string[];
  strings: string[];
  /** Routes the file declares, with the name of what answers them. */
  routes: { path: string; handler?: string }[];
}

const cache = new Map<string, Facts>();

function factsOf({ path, text }: Source): Facts {
  const language = languageOf(path);
  const id = `${language} ${text}`;
  const known = cache.get(id);
  if (known) return known;
  // `Id<"users">` only names a type. It does not show that anything reads the table.
  const code = text.replace(/\b(?:Id|Doc)<\s*["'][^"']*["']\s*>/g, '');
  const all = (re: RegExp) => [...code.matchAll(re)];
  const facts: Facts = {
    imports: importsOf(language, code),
    calls: all(/\b(?:api|internal)\.((?:\w+\.)+)\w+/g).map(([, path = '']) => path.slice(0, -1).replaceAll('.', '/')),
    strings: all(/"([^"\n]*)"|'([^'\n]*)'|`([^`]*)`/g).map((m) => m[1] ?? m[2] ?? m[3] ?? ''),
    routes: [
      ...all(/\bpath:\s*["'](\/[^"']+)["'][^}]*?\bhandler:?\s*(\w+)?/g),
      ...all(/\.(?:get|post|put|patch|delete|all)\(\s*["'](\/[^"']+)["'](?:\s*,\s*(\w+))?/g),
    ].map(([, path = '', handler]) => ({ path, ...(handler && { handler }) })),
  };
  cache.set(id, facts);
  return facts;
}

const reached = (tree: Tree, file: string, what: Import) => reach(tree, file, what, factsOf);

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
  for (const source of from) {
    const { path: file } = source;
    const { imports, calls, strings } = factsOf(source);
    if ('service' in to) {
      const words = (s: string) => `-${s.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-`;
      const service = words(to.service);
      const hosts = strings.flatMap((s) => /^https?:\/\/([^/\s]+)/.exec(s)?.[1] ?? []);
      if ([...imports.map((i) => i.path), ...hosts].some((s) => words(s).includes(service))) return { kind: 'service', file };
      continue;
    }
    if (imports.some((i) => reached(tree, file, i).some(to.owns))) return { kind: 'import', file };
    if (calls.some((c) => to.owns(`convex/${c}.ts`))) return { kind: 'call', file };
    if (to.symbols.some((s) => strings.includes(s))) return { kind: 'table', file };
    if (to.routes.some((r) => callsRoute(strings, r))) return { kind: 'route', file };
  }
  return undefined;
}

/** Every address the files answer at, with the files behind it: a router names one and its handler lives in another. */
export function routesOf(tree: Tree, files: Source[]): { path: string; files: string[] }[] {
  return files.flatMap((of) => {
    const { path: file } = of;
    const { routes, imports } = factsOf(of);
    const page = addressOf(file);
    const declared = routes.map(({ path, handler }) => {
      const source = handler && imports.find((i) => new RegExp(`\\b${handler}\\b`).test(i.names));
      const answer = source && reached(tree, file, source)[0];
      return { path, files: answer ? [file, answer] : [file] };
    });
    return page ? [...declared, { path: page, files: [file] }] : declared;
  });
}

/** Every use of one file by another that the code itself shows. */
export function usesIn(tree: Tree, files: Source[]): { from: string; to: string }[] {
  return files.flatMap((source) =>
    [...new Set(factsOf(source).imports.flatMap((i) => reached(tree, source.path, i)))].map((to) => ({ from: source.path, to })),
  );
}
