import type { Atlas } from '../atlas/types.ts';

/** One file that differs from the main branch, or from the last commit when the work is on the main branch itself. */
export interface LiveFile {
  path: string;
  /** Added, modified, deleted or renamed. */
  status: 'A' | 'M' | 'D' | 'R';
  added: number;
  removed: number;
  /** When it last changed, in milliseconds since 1970. */
  at: number;
  /** In a commit already, but not on the main branch. Left out while there is uncommitted work in it. */
  committed?: true;
  /** The parts it belongs to. Several share one file when the map names definitions inside it. */
  items: string[];
}

/** One worktree: a place where someone is working. */
export interface Lane {
  /** Its folder name, made unique. */
  id: string;
  /** Its branch, or its folder when it is on none. */
  name: string;
  /** It has the main branch checked out. */
  main?: true;
  /** The last commit. */
  head: { hash: string; subject: string; at: number };
  /** Latest change first. */
  files: LiveFile[];
}

/** The work going on in a repo at one moment. Plain JSON, with paths and counts but no code. */
export interface Live {
  version: 1;
  /** When this was put together, by the clock of the machine that holds the repo. */
  now: number;
  /** The map, with what any worktree adds to it and a place for code that no line covers. */
  atlas: Atlas;
  /** Parts that are being worked on and are not on the map yet, with the path a line for them would need. */
  loose: Record<string, string>;
  /** Parts on the map that have no code yet. */
  planned: string[];
  /** Lines of code in each part. */
  lines: Record<string, number>;
  lanes: Lane[];
}
