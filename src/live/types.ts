import type { Atlas } from '../atlas/types.ts';
import type { Lock } from '../layout/index.ts';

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

/** Where things stand on the repo's replay, so that live work is drawn on the same map. */
export interface Places {
  /** Changes when the map was put in order. Until then, whoever draws it keeps the places they have. */
  id: string;
  /** The `id` before that, and what each part and domain was called then. */
  before?: string;
  renamed?: Record<string, string>;
  /** Most lines any part ever had, so that heights mean the same as in the replay. */
  largest?: number;
  /** For a wide screen, and for a tall one. */
  wide: Lock;
  tall: Lock;
}

/** The work going on in a repo at one moment. Plain JSON, with paths and counts but no code. */
export interface Live {
  version: 1;
  /** When this was put together, by the clock of the machine that holds the repo. */
  now: number;
  /** The main branch and its last commit, with the time in milliseconds since 1970. */
  main: { branch: string; hash: string; at: number };
  places?: Places;
  /** The map grows by itself. Nobody has to add lines to it. */
  grows?: true;
  /** The map, with what any worktree adds to it and a place for code that no line covers. */
  atlas: Atlas;
  /** Parts that only open work has so far, with the path that a line for them on the map would need. */
  loose: Record<string, string>;
  /** Parts on a written map that have no code yet. */
  planned: string[];
  /** Lines of code in each part. */
  lines: Record<string, number>;
  lanes: Lane[];
}
