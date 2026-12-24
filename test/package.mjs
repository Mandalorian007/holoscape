// Packs the library, installs it in an empty project elsewhere, and uses it from there.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { build, createServer } from 'vite';

const root = resolve(import.meta.dirname, '..');
const away = mkdtempSync(join(tmpdir(), 'holoscape-package-'));
const run = (command, args, cwd = away) => {
  try {
    return execFileSync(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
  } catch (error) {
    throw new Error(`${command} ${args.join(' ')}\n${error.stdout}${error.stderr}`);
  }
};
const put = (file, text) => writeFileSync(join(away, file), text);
const expect = (what, holds) => {
  if (!holds) throw new Error(`Not so: ${what}`);
  console.log(`ok  ${what}`);
};
const ATLAS = '# Shop: sells things\nshop\n  page cart  app/*\n  db orders  db/*\n\nshop.cart -> shop.orders\n';

let server;
let opened;
let browser;
try {
  run('pnpm', ['pack', '--pack-destination', away], root);
  const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  put('package.json', JSON.stringify({ private: true, type: 'module' }));
  run('pnpm', ['add', '--ignore-workspace', `./holoscape-${version}.tgz`]);
  const holoscape = join(away, 'node_modules/.bin/holoscape');
  expect('the command answers', run(holoscape, ['--version']).trim() === version);

  // The types stand on their own: nothing else is installed, and no check is skipped.
  put('use.ts', `import { layout, parseAtlas, picturesOf, stateAt, type Replay } from 'holoscape';
import { filmTheme, mount, type View } from 'holoscape/view';
import type { AddOptions } from 'holoscape/node';
const { atlas } = parseAtlas('a\\n  page b');
const view: View = mount(document.body, { theme: { ...filmTheme, background: '#000' } });
view.update({ atlas, scene: layout(atlas).scene });
export const frame = (replay: Replay) => [picturesOf(replay)(0), stateAt(replay, 0)];
export const options: AddOptions = { home: '.' };
`);
  put('tsconfig.json', JSON.stringify({ compilerOptions: { strict: true, noEmit: true, module: 'NodeNext', target: 'ES2023', lib: ['ES2023', 'DOM'], types: ['node'], typeRoots: [join(root, 'node_modules/@types')] }, files: ['use.ts'] }));
  run(join(root, 'node_modules/.bin/tsc'), ['-p', '.']);
  expect('the types check in a strict project', true);

  // So does every example in the docs. What an example takes for granted is declared here.
  put('given.d.ts', `import type { Atlas, Live, Lock, Replay, Scene } from 'holoscape';
import type { View } from 'holoscape/view';
declare global {
  const text: string, newText: string, element: HTMLElement, toggle: HTMLButtonElement, view: View;
  const atlas: Atlas, scene: Scene, lock: Lock, replay: Replay, live: Live | undefined, ahead: number, repo: string, atlasText: string;
  const layout: typeof import('holoscape').layout, parseAtlas: typeof import('holoscape').parseAtlas;
  function send(event: string, what: unknown): void;
}
`);
  const examples = ['README.md', 'docs/embedding.md'].flatMap((file) => [...readFileSync(join(root, file), 'utf8').matchAll(/```ts\n([\s\S]*?)```/g)].map((m) => m[1]));
  const files = examples.map((code, i) => (put(`example-${i}.ts`, `${code}\nexport {};\n`), `example-${i}.ts`));
  put('tsconfig.json', JSON.stringify({ compilerOptions: { strict: true, noEmit: true, module: 'NodeNext', target: 'ES2023', lib: ['ES2023', 'DOM', 'DOM.Iterable'], types: ['node'], typeRoots: [join(root, 'node_modules/@types')] }, files: ['given.d.ts', ...files] }));
  run(join(root, 'node_modules/.bin/tsc'), ['-p', '.']);
  expect(`the ${files.length} examples in the docs check too`, files.length > 8);

  // A repo and a map, no model.
  const repo = join(away, 'my-shop');
  for (const folder of ['app', 'db']) mkdirSync(join(repo, folder), { recursive: true });
  writeFileSync(join(repo, 'app/cart.ts'), "import '../db/orders.ts';\n");
  writeFileSync(join(repo, 'db/orders.ts'), 'export {};\n');
  put('shop.atlas', ATLAS);
  run('git', ['init', '-q', '-b', 'main'], repo);
  run('git', ['add', '.'], repo);
  run('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-qm', 'Start'], repo);
  const grown = run(holoscape, ['add', repo, '--no-ai', `--home=${join(away, 'grown')}`]);
  expect('a map grows by itself', grown.includes('my-shop: 1 steps, 2 domains, 100% of code changes placed'));
  const said = run(holoscape, ['add', repo, `--map=${join(away, 'shop.atlas')}`, `--home=${join(away, 'home')}`]);
  expect('a map someone wrote is used', said.includes('Shop: 1 steps, 1 domains, 100% of code changes placed'));

  opened = spawn(holoscape, ['open', '--port=0', `--home=${join(away, 'grown')}`], { stdio: ['ignore', 'pipe', 'inherit'] });
  const url = await new Promise((done, fail) => {
    opened.stdout.once('data', (d) => done(d.toString().trim()));
    opened.once('exit', () => fail(new Error('holoscape open stopped')));
  });
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader'] });
  const visit = async (address, ready) => {
    const page = await browser.newPage();
    const trouble = [];
    page.on('pageerror', (e) => trouble.push(e.message));
    page.on('response', (r) => r.status() >= 400 && !r.url().endsWith('favicon.ico') && trouble.push(`${r.status()} ${r.url()}`));
    const font = page.waitForResponse((r) => /\.woff/.test(r.url()) && r.ok(), { timeout: 30_000 });
    await page.goto(address);
    await page.locator(ready).first().waitFor({ timeout: 30_000 });
    await font;
    if (trouble.length) throw new Error(trouble.join('\n'));
    await page.close();
  };
  await visit(url, 'a[href*="my-shop"] canvas');
  await visit(`${url}player.html?repo=my-shop`, 'canvas[aria-label]');
  expect('the library and the player open', true);

  // Live: an edit that nobody committed shows up by itself.
  const page = await browser.newPage();
  await page.goto(`${url}player.html?repo=my-shop`);
  await page.getByText('No open work').first().waitFor({ timeout: 30_000 });
  put('my-shop/app/new.ts', 'export {};\n');
  await page.locator('#subject', { hasText: 'New: new.ts +1' }).waitFor({ timeout: 15_000 });
  // And once it is committed, the replay follows, in a thread of its own.
  run('git', ['add', '.'], repo);
  run('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-qm', 'New'], repo);
  await page.waitForFunction(async () => (await (await fetch('replays.json')).json())[0].steps === 2, undefined, { timeout: 30_000, polling: 500 });
  await page.close();
  expect('uncommitted work shows up live, and the replay follows the commits', true);

  // Another site shows a map, while it is developed and once it is built.
  put('index.html', '<!doctype html><title>Host</title><div id="map" style="width:800px;height:500px"></div><script type="module" src="/main.js"></script>');
  put('main.js', `import { layout, parseAtlas } from 'holoscape';\nimport { mount } from 'holoscape/view';\nconst { atlas } = parseAtlas(${JSON.stringify(ATLAS)});\nmount(document.getElementById('map')).update({ atlas, scene: layout(atlas).scene });\n`);
  server = await createServer({ root: away, configFile: false, logLevel: 'error', server: { port: 0, host: '127.0.0.1', watch: null } });
  await server.listen();
  await visit(`http://127.0.0.1:${server.httpServer.address().port}/`, '#map canvas[aria-label]');
  expect('a site in development shows a map', true);
  await server.close();
  await build({ root: away, configFile: false, logLevel: 'error' });
  const { preview } = await import('vite');
  server = await preview({ root: away, configFile: false, logLevel: 'error', preview: { port: 0, host: '127.0.0.1' } });
  await visit(`http://127.0.0.1:${server.httpServer.address().port}/`, '#map canvas[aria-label]');
  expect('a built site shows a map', true);
  await server.close();

  // The example that puts history and live on one map, with a real replay and real open work.
  put('my-shop/app/open.ts', 'export {};\n');
  put('follow.mjs', `import { writeFileSync } from 'node:fs';
import { followRepo } from 'holoscape/node';
const follower = followRepo('my-shop', { home: 'followed', ai: false, onChange: (live) => {
  if (!live.places) return;
  writeFileSync('live.json', JSON.stringify(live));
  follower.close();
} });
`);
  run('node', ['follow.mjs']);
  const layered = examples.find((code) => code.includes('isLive'));
  const imports = layered.split('\n')[0];
  put('main.js', `${imports}
import { mount } from 'holoscape/view';
import replay from './followed/my-shop/replay.json';
import live from './live.json';
const view = mount(document.getElementById('map'));
const toggle = document.body.appendChild(document.createElement('button'));
const ahead = 0;
${layered.slice(imports.length)}
draw();
`);
  server = await createServer({ root: away, configFile: false, logLevel: 'error', server: { port: 0, host: '127.0.0.1', watch: null } });
  await server.listen();
  const both = await browser.newPage();
  const trouble = [];
  both.on('pageerror', (e) => trouble.push(e.message));
  await both.goto(`http://127.0.0.1:${server.httpServer.address().port}/`);
  const tag = both.getByText('open.ts');
  await tag.waitFor({ timeout: 30_000 });
  await both.click('body > button');
  await tag.waitFor({ state: 'hidden' });
  await both.click('body > button');
  await tag.waitFor();
  expect('the docs example switches between history and live', !trouble.length);
} finally {
  opened?.kill();
  await browser?.close();
  await server?.close();
  rmSync(away, { recursive: true, force: true });
}
