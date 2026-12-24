import { readFileSync, writeFileSync } from 'node:fs';
import { aliveAt, captionAt } from '../../src/replay/state.ts';
import { assemble } from './assemble.ts';
import { readBlobs, readHistory } from './history.ts';

// node scripts/replay/build.ts [--shape=<width ÷ height>] <repo> <atlas> [<retired>] <out.json>

const args = process.argv.slice(2);
const shape = args[0]?.startsWith('--shape=') ? Number(args.shift()!.slice(8)) : undefined;
const out = args.pop();
const [repo, atlas, retired] = args;
if (!((shape ?? 1) > 0) || !repo || !atlas || !out?.endsWith('.json')) {
  console.error('Usage: node scripts/replay/build.ts [--shape=<width ÷ height>] <repo> <atlas> [<retired>] <out.json>');
  process.exit(1);
}

const start = performance.now();
const commits = readHistory(repo);
// Only code can show a link. Secrets are never read.
const readable = commits.flatMap((c) => c.files).filter((f) => f.blob && !f.binary && !/(^|\/)\.env|\.(md|json|lock|ya?ml|svg|csv)$/i.test(f.path));
const { replay, report } = assemble({
  commits,
  blobs: readBlobs(repo, readable.map((f) => f.blob)),
  atlas: readFileSync(atlas, 'utf8'),
  ...(shape && { shape }),
  ...(retired && { retired: readFileSync(retired, 'utf8') }),
});
const json = JSON.stringify(replay);
writeFileSync(out, json);

const last = replay.steps.length - 1;
const bridges = Object.entries(replay.bridges);
const inferred = bridges.filter(([, b]) => b.inferred).map(([key]) => key);
const gone = Object.entries(replay.items).filter(([, spans]) => !aliveAt(spans, last)).map(([key]) => key);
console.log(`${replay.steps.length} steps, ${(json.length / 1024).toFixed(0)} KB, ${((performance.now() - start) / 1000).toFixed(1)} s`);
console.log(`${replay.atlas.domains.length} domains, ${Object.keys(replay.items).length} items (gone: ${gone.join(', ') || 'none'})`);
console.log(`${bridges.length - inferred.length} bridges proven, ${inferred.length} inferred${inferred.map((k) => `\n  ${k}`).join('')}`);
console.log(`${((100 * report.covered) / report.touches).toFixed(0)}% of ${report.touches} file changes covered. Most touched outside the map:`);
for (const { path, touches } of report.missed.slice(0, 20)) console.log(`  ${touches} ${path}`);
for (const problem of report.problems) console.log(`! ${problem}`);
replay.steps.forEach(({ date, subject }, i) => {
  const caption = captionAt(replay, i);
  if (caption) console.log(`${i} ${date.slice(0, 10)} ${caption} (${subject})`);
});
