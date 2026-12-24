import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

// node scripts/serve.ts <port> [<home>]
// Serves dist and the replays in the home folder, to this machine only.
// A replay that is added or rebuilt shows up by itself. Restart it after a build of the site.

const root = fileURLToPath(new URL('..', import.meta.url));
const [port, home = join(root, 'local')] = process.argv.slice(2);
if (!/^\d+$/.test(port ?? '')) {
  console.error('Usage: node scripts/serve.ts <port> [<home>]');
  process.exit(1);
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.woff': 'font/woff',
};

interface Page {
  plain: Buffer;
  zipped: Buffer;
  type: string;
}
const pageOf = (name: string, plain: Buffer): Page => ({ plain, zipped: gzipSync(plain), type: TYPES[extname(name)] ?? 'application/octet-stream' });

// The site itself is read once. A request only ever looks up a name, here and below, so it cannot reach a path.
const dist = join(root, 'dist');
const site = new Map(
  readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .map((path) => [`/${relative(dist, path).split(sep).join('/')}`, pageOf(path, readFileSync(path))]),
);
site.set('/', site.get('/library.html')!);

const read = new Map<string, { changed: number; page: Page }>();
function fresh(path: string): Page {
  const changed = statSync(path).mtimeMs;
  const known = read.get(path);
  if (known?.changed === changed) return known.page;
  const page = pageOf(path, readFileSync(path));
  read.set(path, { changed, page });
  return page;
}

/** The replays there are now. Only these three files of each are ever sent, never the map or anything beside it. */
function replays(): Map<string, Page | (() => Page)> {
  const found = new Map<string, Page | (() => Page)>();
  const list: object[] = [];
  for (const entry of readdirSync(home, { withFileTypes: true })) {
    const at = (file: string) => join(home, entry.name, file);
    if (!entry.isDirectory()) continue;
    try {
      const about = JSON.parse(fresh(at('about.json')).plain.toString()) as object;
      const version = Math.max(statSync(at('replay.json')).mtimeMs, statSync(at('tall.json')).mtimeMs);
      list.push({ name: entry.name, version, ...about });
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

createServer((request, response) => {
  try {
    const name = request.url!.split('?')[0]!;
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
}).listen(Number(port), '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/`));
