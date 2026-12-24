import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import type { Atlas } from '../atlas/types.ts';

export const ORDERED = '# Shop: sells things\nstore\n  page front  src/shop/*\nmoney\n  api cards  src/pay/*\n\nstore.front -> money.cards\n';

/** For tests: a small repo with one commit of five hours ago, a library, and a stand-in for Claude Code. */
export function shop() {
  const PATH = process.env['PATH'];
  const away = realpathSync(mkdtempSync(join(tmpdir(), 'holoscape-library-')));
  const [repo, home] = [join(away, 'shop'), join(away, 'home')];
  const put = (path: string, text: string) => {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  const git = (minutesAgo: number, ...args: string[]) => {
    const date = new Date(Date.now() - minutesAgo * 60_000).toISOString();
    return execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.com', ...args], { cwd: repo, stdio: 'pipe', env: { ...process.env, GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date } }).toString();
  };
  const commit = (minutesAgo: number, subject: string) => {
    git(minutesAgo, 'add', '.');
    git(minutesAgo, 'commit', '-qm', subject);
  };
  /** Stands in for Claude Code: notes what it was asked, and answers with `reply`. */
  const claude = (reply: string | undefined) => {
    const bin = join(away, 'bin');
    mkdirSync(bin, { recursive: true });
    const answer = reply === undefined ? { is_error: true, result: 'You have reached your limit' } : { result: `\`\`\`atlas\n${reply}\`\`\``, total_cost_usd: 0.25 };
    writeFileSync(join(bin, 'claude'), `#!/usr/bin/env node\nconst fs = require('fs');\nfs.appendFileSync(${JSON.stringify(join(away, 'asked'))}, fs.readFileSync(0, 'utf8') + '\\n=====\\n');\nconsole.log(${JSON.stringify(JSON.stringify(answer))});\n`);
    chmodSync(join(bin, 'claude'), 0o755);
    process.env['PATH'] = `${bin}${delimiter}${PATH}`;
  };
  const asked = () => (existsSync(join(away, 'asked')) ? readFileSync(join(away, 'asked'), 'utf8').split('\n=====\n').length - 1 : 0);
  const domains = () => (JSON.parse(readFileSync(join(home, 'shop/replay.json'), 'utf8')) as { atlas: Atlas }).atlas.domains.map((d) => d.id).sort();
  for (let i = 0; i < 7; i++) {
    put(`src/shop/s${i}.ts`, `import '../pay/p${i}.ts'; // SECRET CODE\n`);
    put(`src/pay/p${i}.ts`, 'export {};\n');
  }
  git(0, 'init', '-q', '-b', 'main');
  commit(300, 'Start');
  const clean = () => {
    process.env['PATH'] = PATH;
    rmSync(away, { recursive: true, force: true });
  };
  return { away, repo, home, put, git, commit, claude, asked, domains, clean };
}
