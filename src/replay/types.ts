import type { Atlas } from '../atlas/types.ts';
import type { Lock } from '../layout/index.ts';
import type { PlacedIsland, Scene } from '../layout/types.ts';

/** From the step it appears to the step it is gone. No end means it is still there. */
export type Span = [born: number, gone?: number];

export type ChangeKind = 'born' | 'changed' | 'gone';

/** One file edited by a step, as named at that commit. */
export type FileChange = [path: string, added: number, removed: number];

/** One item touched by a step, with the lines added and removed in its files. The files run from most to least changed. */
export type ItemChange = [key: string, kind: ChangeKind, added: number, removed: number, files?: FileChange[]];

export interface Step {
  hash: string;
  /** When it landed, ISO 8601 with the original offset. */
  date: string;
  subject: string;
  changes: ItemChange[];
  /** How many files it touched that no item covers. */
  uncovered?: number;
  /** Not a commit: the map was named or regrouped here. */
  tidy?: {
    /** For each part and domain, what it was called before. Those left out are new. */
    renamed: Record<string, string>;
    /** Lines in each part from here on. */
    lines: Record<string, number>;
  };
}

export interface IslandLife {
  spans: Span[];
  /** Its size from a step on. It grows back and left as items arrive; the front right corner never moves. */
  sizes: ({ from: number } & Pick<PlacedIsland, 'x' | 'z' | 'w' | 'd'>)[];
}

/** What in the code showed a link to be real. */
export interface Proof {
  kind: 'import' | 'call' | 'route' | 'table' | 'service';
  /** The file it was found in, as named at that commit. */
  file: string;
}

export interface BridgeLife {
  spans: Span[];
  proof?: Proof;
  /** No evidence was found, so it appears as soon as both ends exist. */
  inferred?: true;
}

/** The map from a step on, for one that grows with the work. */
export interface Frame {
  from: number;
  atlas: Atlas;
  scene: Scene;
  renamed?: Record<string, string>;
}

/** A repo's history, ready to play. Plain JSON. */
export interface Replay {
  version: 1;
  /** Today's atlas, plus the parts that are gone. */
  atlas: Atlas;
  /** Holds a place for everything that ever existed. */
  lock: Lock;
  /** Everything that ever existed, at its place. Never drawn whole: ask `stateAt` for a frame. */
  scene: Scene;
  /** By island id, annexes and outside services included. */
  islands: Record<string, IslandLife>;
  /** By item key. */
  items: Record<string, Span[]>;
  /** By link key. */
  bridges: Record<string, BridgeLife>;
  /** Oldest first. */
  steps: Step[];
  /** For a map that grows with the work. Then `atlas` and `scene` are the last of these, and places may change between them. */
  frames?: Frame[];
}

/** What the library shows of a replay before opening it. */
export interface About {
  title: string;
  about: string;
  /** Dates of the first and last step. */
  from: string;
  to: string;
  steps: number;
  domains: number;
  /** Which way of drawing made it. A map that grows is drawn again when there is a newer one. */
  drawn?: number;
  /** Set when its map grows with the work. */
  grows?: {
    /** Claude model that names and groups it. Without one, it goes by folders alone. */
    model?: string;
    /** When the map is worth another look if nothing is committed before, ISO 8601. */
    next?: string;
  };
}
