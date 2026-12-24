import type { Atlas } from '../atlas/types.ts';

/**
 * World units match the film: x runs right, z runs toward the viewer, y is up.
 * An island's `y` is its top surface. Positions are centers.
 */
export interface PlacedIsland {
  /** Domain id, or `outside.x` for an outside service. */
  id: string;
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  /** Slot 0 to 7 in the theme's domain colors, kept for life. Ignored for outside services. */
  color: number;
}

export const COLOR_SLOTS = 8;

export interface PlacedItem {
  key: string;
  island: string;
  x: number;
  y: number;
  z: number;
}

export type Point = [x: number, y: number, z: number];

export interface PlacedBridge {
  /** The link's key. */
  key: string;
  /** Axis-aligned runs, first point at `from`, last at `to`. */
  points: Point[];
  /** Where the label's center sits, if the link has one. */
  label?: Point;
}

/** Everything the renderer needs. It never computes a position itself. */
export interface Scene {
  islands: PlacedIsland[];
  items: PlacedItem[];
  bridges: PlacedBridge[];
}

export interface LayoutResult<Lock> {
  scene: Scene;
  /** Opaque to everything but the layout. Plain JSON, saved beside the atlas. */
  lock: Lock;
}

/** Pure. Same atlas and same lock always give the same result. No lock means a fresh layout. */
export type LayoutFn<Lock> = (atlas: Atlas, previous?: Lock) => LayoutResult<Lock>;
