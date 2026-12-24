import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { defaultHome } from './library.ts';
import type { About } from '../replay/types.ts';
import { followRepo, type Follower } from './live.ts';

export interface ServeOptions {
  /** Any free port when left out or 0. */
  port?: number;
  /** Folder that holds the library. `defaultHome()` when left out. */
  home?: string;
}

/** The player and library page, built. From `src` and from `dist`, the package is two folders up. */
const SITE = fileURLToPath(new URL('../../dist/site/', import.meta.url));

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.woff': 'font/woff',
};

interface Page {
  plain: Buffer;
  zipped: Buffer;
  type: string;
}
const pageOf = (name: string, plain: Buffer): Page => ({ plain, zipped: gzipSync(plain), type: TYPES[extname(name)] ?? 'application/octet-stream' });

/** How much may wait for a visitor that does not read, in bytes. */
const WAITING = 2 ** 25;

/** Sends an event to every visitor. One that stopped reading is cut off, and comes back by itself when it can. */
export function tell(to: Iterable<ServerResponse>, event: string, what: unknown): void {
  const words = `event: ${event}\ndata: ${JSON.stringify(what)}\n\n`;
  for (const visitor of to) {
    if (visitor.writableLength > WAITING) visitor.destroy();
    else visitor.write(words);
  }
}

/**
 * Serves the library to this machine only, on 127.0.0.1. Resolves once it can be visited.
 * A replay that is added or rebuilt shows up by itself.
 */
export async function serve({ port = 0, home = defaultHome() }: ServeOptions = {}): Promise<{ server: Server; url: string }> {
  if (!existsSync(SITE)) throw new Error('The pages are not built yet. In a checkout, run: pnpm build');
  mkdirSync(home, { recursive: true });

  // The site itself is read once. A request only ever looks up a name, here and below, so it cannot reach a path.
  const site = new Map(
    readdirSync(SITE, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .map((path) => [`/${relative(SITE, path).split(sep).join('/')}`, pageOf(path, readFileSync(path))]),
  );
  site.set('/', site.get('/index.html')!);

  const read = new Map<string, { changed: number; page: Page }>();
  function fresh(path: string): Page {
    const changed = statSync(path).mtimeMs;
    const known = read.get(path);
    if (known?.changed === changed) return known.page;
    const page = pageOf(path, readFileSync(path));
    read.set(path, { changed, page });
    return page;
  }

  /** The repo behind a replay, while it is still where it was. */
  function repoOf(name: string): string | undefined {
    try {
      const repo = readFileSync(join(home, name, 'repo.txt'), 'utf8').trim();
      return existsSync(join(repo, '.git')) ? repo : undefined;
    } catch {
      return undefined;
    }
  }

  // A repo is watched while someone looks at it, once for all who do.
  interface Watched {
    follower: Follower;
    visitors: Set<ServerResponse>;
    trouble?: string;
    leaving?: NodeJS.Timeout;
  }
  const watched = new Map<string, Watched>();

  function follow(name: string, repo: string, visitor: ServerResponse): void {
    visitor.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    tell([visitor], 'hello', JSON.parse(fresh(join(home, name, 'about.json')).plain.toString()) as About);
    let entry: Watched | undefined = watched.get(name);
    if (!entry) {
      const visitors = new Set<ServerResponse>();
      const made: Watched = {
        visitors,
        follower: followRepo(repo, {
          home,
          name,
          say: (words) => console.log(`${name}: ${words}`),
          onChange: (live) => {
            delete made.trouble;
            tell(visitors, 'live', live);
          },
          onHistory: (about) => tell(visitors, 'history', about),
          onError: ({ message }) => {
            console.error(message);
            made.trouble = 'The repo could not be read. Trying again.';
            tell(visitors, 'trouble', made.trouble);
          },
        }),
      };
      watched.set(name, (entry = made));
    }
    const { visitors, follower } = entry;
    clearTimeout(entry.leaving);
    visitors.add(visitor);
    const latest = follower.latest();
    // The clock is that of this moment, or a quiet repo would look as if time stood still.
    if (latest) tell([visitor], 'live', { ...latest, now: Date.now() });
    if (entry.trouble) tell([visitor], 'trouble', entry.trouble);
    const beat = setInterval(() => visitor.write(':\n\n'), 20_000);
    visitor.on('close', () => {
      clearInterval(beat);
      visitors.delete(visitor);
      if (visitors.size) return;
      clearTimeout(entry.leaving);
      entry.leaving = setTimeout(() => {
        follower.close();
        watched.delete(name);
      }, 10_000);
      entry.leaving.unref();
    });
  }

  /** The replays there are now. Only these three files of each are ever sent as they are, never the map or anything beside it. */
  function replays(): Map<string, Page | (() => Page)> {
    const found = new Map<string, Page | (() => Page)>();
    const list: object[] = [];
    for (const entry of readdirSync(home, { withFileTypes: true })) {
      const at = (file: string) => join(home, entry.name, file);
      if (!entry.isDirectory()) continue;
      try {
        const about = JSON.parse(fresh(at('about.json')).plain.toString()) as object;
        const version = Math.max(statSync(at('replay.json')).mtimeMs, statSync(at('tall.json')).mtimeMs);
        list.push({ name: entry.name, version, ...(repoOf(entry.name) && { live: true }), ...about });
      } catch {
        continue; // Not a replay, or not finished.
      }
      found.set(`/replays/${encodeURIComponent(entry.name)}/wide.json`, () => fresh(at('replay.json')));
      found.set(`/replays/${encodeURIComponent(entry.name)}/tall.json`, () => fresh(at('tall.json')));
    }
    const plain = Buffer.from(JSON.stringify(list));
    found.set('/replays.json', { plain, zipped: gzipSync(plain), type: TYPES['.json']! });
    return found;
  }

  const server = createServer((request, response) => {
    try {
      const name = request.url!.split('?')[0]!;
      if (name.startsWith('/live/') && request.method === 'GET') {
        const which = decodeURIComponent(name.slice(6));
        // Only a name that is in the library, so that it cannot reach a path.
        const repo = readdirSync(home).includes(which) ? repoOf(which) : undefined;
        if (repo) follow(which, repo, response);
        else response.writeHead(404).end();
        return;
      }
      const found = site.get(name) ?? (name.startsWith('/replays') ? replays().get(name) : undefined);
      if (!found || !['GET', 'HEAD'].includes(request.method!)) {
        response.writeHead(found ? 405 : 404).end();
        return;
      }
      const page = typeof found === 'function' ? found() : found;
      const zip = /\bgzip\b/.test(String(request.headers['accept-encoding']));
      response.writeHead(200, {
        'content-type': page.type,
        'cache-control': 'no-cache',
        'x-content-type-options': 'nosniff',
        vary: 'accept-encoding',
        ...(zip && { 'content-encoding': 'gzip' }),
      });
      response.end(request.method === 'HEAD' ? undefined : zip ? page.zipped : page.plain);
    } catch (error) {
      console.error(error);
      if (!response.headersSent) response.writeHead(500);
      response.end();
    }
  });

  server.on('close', () => {
    for (const { follower, leaving } of watched.values()) {
      clearTimeout(leaving);
      follower.close();
    }
    watched.clear();
  });
  await new Promise<void>((done, fail) => server.once('error', fail).listen(port, '127.0.0.1', done));
  return { server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/` };
}
