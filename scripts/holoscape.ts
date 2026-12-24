import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { About } from '../src/replay/types.ts';
import { draft, draftGone, percent } from './map/draft.ts';
import { build, readPast, type Built } from './replay/build.ts';

const USAGE = `node scripts/holoscape.ts <repo> [--redraw] [--model=opus] [--home=local]

Adds a repo to the library, or brings it up to date. The first time, an agent reads the code and
draws the map. After that the map is yours to edit, and running this again only rebuilds the replay.
--redraw has the agent start over and keeps the old maps beside the new ones. The repo is only read.`;

const args = process.argv.slice(2);
const option = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const [where] = args.filter((a) => !a.startsWith('--'));
if (!where) {
  console.error(USAGE);
  process.exit(1);
}

try {
  const repo = execFileSync('git', ['-C', where, 'rev-parse', '--show-toplevel'], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  const name = basename(repo).replace(/[^\w.-]+/g, '-').replace(/^\.+/, '');
  const folder = join(option('home') ?? fileURLToPath(new URL('../local', import.meta.url)), name);
  const [atlasFile, retiredFile] = [join(folder, `${name}.atlas`), join(folder, 'retired.atlas')];
  mkdirSync(folder, { recursive: true });

  const past = readPast(repo);
  const model = option('model') ?? 'opus';
  const redraw = args.includes('--redraw');
  let retired = !redraw && existsSync(retiredFile) ? readFileSync(retiredFile, 'utf8') : undefined;
  const check = (atlas: string) => build(past, atlas, retired);
  let text = existsSync(atlasFile) ? readFileSync(atlasFile, 'utf8') : undefined;
  let built: Built;
  if (text === undefined || redraw) {
    console.log(`Reading ${name}: ${past.commits.length} steps, ${past.today.size} files. Drawing the map takes some minutes.`);
    const made = await draft(repo, past, model, check, console.log);
    for (const file of [atlasFile, retiredFile]) if (existsSync(file)) renameSync(file, `${file}.old`);
    ({ atlas: text, built } = made);
    writeFileSync(atlasFile, text);
  } else built = check(text);
  if (retired === undefined) {
    const map = text;
    retired = await draftGone(repo, past, model, map, built, (gone) => build(past, map, gone), console.log);
    if (retired) built = check(map);
    // Written even when empty, so that the question is asked once.
    writeFileSync(retiredFile, retired ?? '# Parts that existed and are gone. Nothing yet.\n');
  }

  const { wide, tall, report, problems, inferred, unseen } = built;
  const [title = '', about = ''] = /^#\s*([^:\n]+):?\s*(.*)/.exec(text)?.slice(1) ?? [];
  const summary: About = {
    title: title.trim() || name,
    about: about.trim().replace(/\.$/, '').replace(/^./, (c) => c.toUpperCase()),
    from: wide.steps[0]!.date,
    to: wide.steps.at(-1)!.date,
    steps: wide.steps.length,
    domains: wide.atlas.domains.length,
  };
  for (const [file, content] of Object.entries({ 'replay.json': wide, 'tall.json': tall, 'about.json': summary })) {
    // Written aside and then moved, so that a visitor never gets half a file.
    writeFileSync(join(folder, `${file}.new`), JSON.stringify(content));
    renameSync(join(folder, `${file}.new`), join(folder, file));
  }

  console.log(`${summary.title}: ${summary.steps} steps, ${summary.domains} domains, ${percent(report.code)} of code changes placed`);
  const list = (heading: string, lines: string[]) => lines.length && console.log(`\n${heading}\n${lines.map((l) => `  ${l}`).join('\n')}`);
  list('Lines to fix:', problems);
  list('Connections the code does not show:', inferred);
  list('Connections in the code that are not on the map:', unseen.slice(0, 8).map((u) => `${u.from} -> ${u.to} (${u.uses} uses)`));
  list('Most changed files on no item:', report.missed.slice(0, 12).map((m) => `${m.touches} ${m.path}${past.today.has(m.path) ? '' : ' (gone)'}`));
  console.log(`\nMap: ${atlasFile}`);
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
