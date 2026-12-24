#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { addRepo, serve } from './node/index.ts';

const USAGE = `holoscape add <repo>    Adds a git repo to your library, or brings it up to date
holoscape open          Serves your library to this machine: every replay, and every repo live

add
  The map grows with the history of the repo. At quiet moments, Claude Code names and groups
  it, from file names, line counts, commit subjects and the README. It is sent no code.

  --no-ai          Go by folders alone, now and later. Nothing is sent anywhere
  --model=<model>  Claude model that names the map (opus)
  --redraw         Let the map grow anew. The old one is kept beside it
  --name=<name>    Name in the library (the name of the repo's folder)

  --map=<file>     Use a map you wrote, on which nothing is ever renamed. holoscape.atlas in
                   the repo is used by itself
  --retired=<file> Map of the parts that are gone, to go with --map

open
  --port=<port>    Port on 127.0.0.1 (4620)

both
  --home=<folder>  Where the library is kept (~/.holoscape, or $HOLOSCAPE_HOME)

Your repo is only ever read.`;

const text = { type: 'string' } as const;
const flag = { type: 'boolean' } as const;

async function run(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { map: text, retired: text, redraw: flag, 'no-ai': flag, model: text, name: text, port: text, home: text, help: { ...flag, short: 'h' }, version: { ...flag, short: 'v' } },
  });
  const [command, where, ...rest] = positionals;
  if (values.version) {
    console.log((JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }).version);
  } else if (values.help) console.log(USAGE);
  else if (command === 'add' && where && !rest.length) await add(where, { ...values, ...(values['no-ai'] && { ai: false }) });
  else if (command === 'open' && !where) await open(values.port ?? '4620', values.home);
  else {
    console.error(USAGE);
    process.exitCode = 1;
  }
}

async function add(where: string, options: { map?: string; retired?: string; redraw?: boolean; model?: string; ai?: boolean; name?: string; home?: string }): Promise<void> {
  if (options.ai === false && options.model !== undefined) throw new Error('--no-ai and --model exclude each other');
  const { about, grows, named, placed, problems, inferred, unseen, missed, mapFile } = await addRepo(where, { ...options, say: console.log });
  console.log(`${about.title}: ${about.steps} steps, ${about.domains} domains, ${placed} of code changes placed`);
  if (named?.trouble) console.error(`\nThe map goes by folders from step ${named.trouble.after} on. ${named.trouble.message}\nRun this again to go on from there, or add --no-ai to leave it at that.`);
  else if (named?.spent) console.log(`Naming took $${named.spent.toFixed(2)} at API prices. The answers are kept, so this is paid once.`);
  const list = (heading: string, lines: string[]) => lines.length && console.log(`\n${heading}\n${lines.map((l) => `  ${l}`).join('\n')}`);
  list('Lines to fix:', problems);
  list('Connections the code does not show:', inferred);
  list('Connections in the code that are not on the map:', unseen.slice(0, 8).map((u) => `${u.from} -> ${u.to} (${u.uses} uses)`));
  list('Most changed files on no item:', missed.slice(0, 12).map((m) => `${m.touches} ${m.path}${m.gone ? ' (gone)' : ''}`));
  console.log(`\nMap: ${mapFile}${grows ? '' : '\nSomeone wrote this map. To let it grow by itself instead: --redraw'}\nWatch it with: holoscape open`);
}

async function open(port: string, home?: string): Promise<void> {
  if (!/^\d+$/.test(port)) throw new Error(`Not a port: ${port}`);
  const { url } = await serve({ port: Number(port), ...(home && { home }) });
  console.log(url);
}

run().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
