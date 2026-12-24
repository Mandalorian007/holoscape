import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { filmGrown, type Moves } from '../grow/film.ts';
import { formatGround } from '../grow/format.ts';
import { grow, type Ask, type Grown, type Named } from '../grow/grow.ts';
import { readPast, SHAPES } from '../history/build.ts';
import type { About } from '../replay/types.ts';
import { namer, type Naming } from './names.ts';

export interface GrowRepoOptions {
  home: string;
  name: string;
  /** Title on the library page. */
  title: string;
  /** Claude model that names things. Without one, folders name the map. */
  model?: string;
  say?: (words: string) => void;
}

/** Replays a repo on a map that had to grow with it, step by step, with no knowledge of what comes later. The repo is only read. */
export async function growRepo(repo: string, { home, name, title, model, say = () => {} }: GrowRepoOptions): Promise<{ grown: Grown; namings: Naming[]; moves: { wide: Moves[]; tall: Moves[] }; about: About }> {
  const past = readPast(repo);
  const folder = join(home, name);
  const answers = join(folder, 'answers');
  mkdirSync(answers, { recursive: true });
  const namings: Naming[] = [];
  const readme = ({ after }: Ask): string | undefined => {
    try {
      return execFileSync('git', ['-C', repo, 'show', `${past.commits[after - 1]!.hash}:README.md`], { stdio: ['ignore', 'pipe', 'ignore'] }).toString();
    } catch {
      return undefined;
    }
  };
  const ask = model && namer(model, readme, (n, reply) => {
    namings.push(n);
    writeFileSync(join(answers, `${n.after}.atlas`), reply);
  });
  // The same question is never paid for twice.
  const asked = async (question: Ask): Promise<Named | undefined> => {
    const { files, uses, ...rest } = question;
    const key = createHash('sha256').update(JSON.stringify([model, rest, [...files.keys()], [...uses]])).digest('hex').slice(0, 16);
    const kept = join(answers, `${key}.json`);
    if (existsSync(kept)) {
      const { named, naming } = JSON.parse(readFileSync(kept, 'utf8')) as { named: Named; naming: Naming };
      namings.push(naming);
      return named;
    }
    const named = await (ask as Exclude<typeof ask, '' | undefined>)(question);
    const naming = namings.at(-1)!;
    if (named) writeFileSync(kept, JSON.stringify({ named, naming }));
    say(`After step ${naming.after}: ${naming.files} code files, ${named?.map.length} domains, ${named?.map.flatMap((d) => d.parts).length} parts, ${naming.seconds} s, $${naming.cost.toFixed(2)}`);
    return named;
  };
  const grown = await grow(past.commits, past.blobs, model ? { name: asked, until: new Date().toISOString() } : {});
  const [wide, tall] = [filmGrown(grown, SHAPES.wide), filmGrown(grown, SHAPES.tall)];
  const { steps } = grown;
  const about: About = {
    title,
    about: 'The same repo, on a map that grew with the work',
    from: past.commits[0]!.date,
    to: past.commits.at(-1)!.date,
    steps: past.commits.length,
    domains: wide.replay.atlas.domains.length,
    grows: true,
  };
  const files = { 'replay.json': wide.replay, 'tall.json': tall.replay, 'about.json': about };
  for (const [file, content] of Object.entries(files)) writeFileSync(join(folder, file), JSON.stringify(content));
  writeFileSync(join(folder, `${name}.atlas`), formatGround(grown.map, wide.replay.atlas.links, title));
  writeFileSync(join(folder, 'repo.txt'), `${repo}\n`);
  say(`${steps.length} steps, ${namings.length} times put in order`);
  return { grown, namings, moves: { wide: wide.moves, tall: tall.moves }, about };
}
