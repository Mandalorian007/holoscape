// The built pages contain these packages, so their license texts go along with them.
import { readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const start = join(import.meta.dirname, '../node_modules');
const found = new Map();
/** Follows dependencies the way pnpm lays them out: beside the package that needs them. */
function visit(name, beside) {
  if (found.has(name)) return;
  const folder = realpathSync(join(beside, name));
  const about = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
  const file = readdirSync(folder).find((f) => /^licen[sc]e/i.test(f));
  if (!file) throw new Error(`${name} has no license file`);
  const source = (about.repository?.url ?? about.repository ?? about.homepage).replace(/^git\+/, '').replace(/\.git$/, '');
  found.set(name, `${name} ${about.version} (${about.license})\nSource: ${source}\n\n${readFileSync(join(folder, file), 'utf8').trim()}\n`);
  // The types that a package pulls in are not in the pages.
  for (const next of Object.keys(about.dependencies ?? {})) if (!next.startsWith('@types/')) visit(next, dirname(folder));
}
for (const name of ['three', 'troika-three-text', 'mediabunny']) visit(name, start);
const font = `Inter (OFL-1.1)\n\n${readFileSync(join(import.meta.dirname, '../src/view/fonts/LICENSE'), 'utf8').trim()}\n`;
const line = `\n${'-'.repeat(72)}\n\n`;
writeFileSync(join(import.meta.dirname, '../dist/site/licenses.txt'), ['The pages in this folder are built from, among others, the packages below, whose code was not changed.\n', ...found.values(), font].join(line));
