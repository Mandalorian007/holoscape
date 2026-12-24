import type { PlacedIsland } from '../layout/types.ts';

/** A flat place on the map, by its center. */
export type Box = Pick<PlacedIsland, 'x' | 'y' | 'z' | 'w' | 'd'>;

export interface Edges {
  top: number;
  right: number;
  bottom: number;
}

/** A file being edited, shown above its item. */
export interface Note {
  item: string;
  file: string;
  added: number;
  removed: number;
  /** Files besides this one. */
  more: number;
  /** Whose edit it is, when that is worth saying. */
  by?: string;
  opacity: number;
}
