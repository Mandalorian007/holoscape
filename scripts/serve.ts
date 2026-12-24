import { readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

// node scripts/serve.ts <replay.json> <port>
// Serves dist and that one file, to this machine only. Restart it after a build.

const [replay, port] = process.argv.slice(2);
if (!replay || !/^\d+$/.test(port ?? '')) {
  console.error('Usage: node scripts/serve.ts <replay.json> <port>');
  process.exit(1);
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.woff': 'font/woff',
};

// Everything there is to serve is read once, up front. A request only ever looks up a name, so it cannot reach a path.
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const files = new Map(
  readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .map((path) => [`/${relative(dist, path).split(sep).join('/')}`, path]),
);
files.set('/replay.json', replay);
const pages = new Map(
  [...files].map(([name, path]) => {
    const plain = readFileSync(path);
    return [name, { plain, zipped: gzipSync(plain), type: TYPES[extname(name)] ?? 'application/octet-stream' }];
  }),
);
pages.set('/', pages.get('/player.html')!);

createServer((request, response) => {
  const page = pages.get(request.url!.split('?')[0]!);
  if (!page || !['GET', 'HEAD'].includes(request.method!)) {
    response.writeHead(page ? 405 : 404).end();
    return;
  }
  const zip = /\bgzip\b/.test(String(request.headers['accept-encoding']));
  response.writeHead(200, {
    'content-type': page.type,
    'cache-control': 'no-cache',
    'x-content-type-options': 'nosniff',
    vary: 'accept-encoding',
    ...(zip && { 'content-encoding': 'gzip' }),
  });
  response.end(request.method === 'HEAD' ? undefined : zip ? page.zipped : page.plain);
}).listen(Number(port), '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/`));
