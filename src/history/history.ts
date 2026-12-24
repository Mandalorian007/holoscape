import { execFileSync } from 'node:child_process';

/** Reads git history. Nothing here writes to the repo. */

export interface FileChange {
  /** Added, modified, deleted or renamed. */
  status: 'A' | 'M' | 'D' | 'R';
  path: string;
  /** The old path, for a rename. */
  from?: string;
  /** Empty for a deletion. */
  blob: string;
  /** Not text anyone writes: images and the like, and lock files. Its lines count as none. */
  binary: boolean;
  added: number;
  removed: number;
}

export interface Commit {
  hash: string;
  date: string;
  subject: string;
  files: FileChange[];
}

/** Written by package managers, often thousands of lines at a time. */
export const LOCK_FILE = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|bun\.lockb?|(yarn|Cargo|poetry|uv|Gemfile|composer|Pipfile)\.lock|go\.sum)$/;

const git = (repo: string, args: string[], input?: string): Buffer =>
  execFileSync('git', ['-C', repo, '-c', 'core.quotePath=false', '-c', 'log.showRoot=true', '-c', 'log.showSignature=false', ...args], {
    input,
    maxBuffer: 2 ** 30,
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1' },
  });

/** The branch everything ends up on: the one the remote names, else main or master, else whatever is checked out. */
export function mainBranch(repo: string): string {
  const exists = (ref: string) => {
    try {
      return !!git(repo, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).length;
    } catch {
      return false;
    }
  };
  let remote = '';
  try {
    remote = git(repo, ['rev-parse', '--abbrev-ref', 'origin/HEAD']).toString().trim().replace(/^origin\//, '');
  } catch {}
  const branch = [remote, 'main', 'master', 'HEAD'].find((b) => b && exists(b));
  if (!branch) throw new Error('There are no commits yet');
  return branch;
}

/** The branch's first-parent history, oldest first. A merge counts as one step holding everything it brought in. */
export function readHistory(repo: string, branch = mainBranch(repo)): Commit[] {
  const format = '--format=%x01%H%x00%cI%x00%s';
  const log = git(repo, ['log', '--first-parent', '-m', '--reverse', '-M', '--raw', '--numstat', '--no-abbrev', format, branch, '--']);
  return log.toString('utf8').split('\x01').slice(1).map((entry) => {
    const [head = '', ...lines] = entry.split('\n');
    const [hash = '', date = '', subject = ''] = head.split('\0');
    const raw = lines.filter((l) => l.startsWith(':'));
    // Git lists the same files in the same order, first raw and then counted.
    const counts = lines.filter((l) => /^(\d+|-)\t/.test(l)).map((l) => l.split('\t'));
    const files = raw.map((line, i): FileChange => {
      const [meta = '', first = '', second] = line.split('\t');
      const [, , , blob = '', status = ''] = meta.split(' ');
      const [added, removed] = LOCK_FILE.test(second ?? first) ? ['-', '-'] : (counts[i] ?? []);
      return {
        status: status.startsWith('R') ? 'R' : status === 'A' || status === 'D' ? status : 'M',
        path: second ?? first,
        ...(second !== undefined && { from: first }),
        blob: status === 'D' ? '' : blob,
        binary: added === '-',
        added: Number(added) || 0,
        removed: Number(removed) || 0,
      };
    });
    return { hash, date, subject, files };
  });
}

/** The text of each blob, read in one go. */
export function readBlobs(repo: string, blobs: Iterable<string>): Map<string, string> {
  const texts = new Map<string, string>();
  const wanted = [...new Set(blobs)];
  if (!wanted.length) return texts;
  const out = git(repo, ['cat-file', '--batch'], wanted.join('\n') + '\n');
  for (let at = 0; at < out.length; ) {
    const end = out.indexOf(10, at);
    const [id = '', type, size] = out.toString('utf8', at, end).split(' ');
    at = end + 1;
    if (size === undefined) continue; // "missing", such as a submodule
    if (type === 'blob') texts.set(id, out.toString('utf8', at, at + Number(size)));
    at += Number(size) + 1;
  }
  return texts;
}
