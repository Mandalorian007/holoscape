/**
 * The integer world the layout thinks in. One lane is about three bridge widths.
 * x runs right and y runs toward the viewer. Row 0's front lane is y = 0 and column 0
 * starts at x = 0, so adding a row or column anywhere never renumbers a lane.
 */

/** A lane cell as the lock stores it: row, lanes in front of that row's front lane, x. */
export type Cell = [row: number, dy: number, x: number];

export interface Row {
  /** Item rows each plot in this row has room for. Fixed for life. */
  cap: number;
  /** 1 when the row sits half a plot to the right, so short rows can be centered. */
  shift: 0 | 1;
}

export interface Plot {
  row: number;
  col: number;
  color: number;
}

export interface Place {
  plot: string;
  /** Slots count from the front right corner, leftward and then backward. */
  slot: number;
}

export const COLS = 3;
export const MAX_CAP = 4;
export const SPARE = 1;

export const ITEM_W = 8;
export const ITEM_D = 6;
export const RIM = 1;
/** Between item rows. Wide enough that machinery in front does not hide the names behind it. */
export const AISLE = 5;
export const BACK = 2;
export const PLOT_W = COLS * ITEM_W + 2 * RIM;
export const STREET_X = 6;
export const STREET_Z = 6;
export const PITCH = PLOT_W + STREET_X;
/** From one item row to the one behind it. */
export const ITEM_PITCH = ITEM_D + AISLE;

export const range = (values: Iterable<number>): [low: number, high: number] => {
  let [low, high] = [Infinity, -Infinity];
  for (const v of values) [low, high] = [Math.min(low, v), Math.max(high, v)];
  return [low, high];
};

export const isOutside = (id: string) => id.startsWith('outside.');
export const domainOf = (id: string) => (isOutside(id) ? id : id.replace(/[.#].*$/, ''));
export const partOf = (id: string) => Number(id.split('#')[1] ?? 1);

export const depthOf = (cap: number) => cap * ITEM_PITCH + BACK;

/** Where a slot's item starts, in lanes from its plot's left edge and front lane. */
export function slotAt(id: string, slot: number): { x: number; back: number; front: number } {
  const col = COLS - 1 - (slot % COLS);
  const front = -AISLE - Math.floor(slot / COLS) * ITEM_PITCH;
  return { x: isOutside(id) ? (PLOT_W - ITEM_W) / 2 : RIM + col * ITEM_W, front, back: front - ITEM_D + 1 };
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  d: number;
}

/** The lanes an item needs: its own and the island's rim beside it. */
export function footprint(id: string, slot: number): Rect {
  const { x, back } = slotAt(id, slot);
  if (isOutside(id)) return { x, y: back, w: ITEM_W, d: ITEM_D };
  const [left, right] = [slot % COLS === COLS - 1 ? RIM : 0, slot % COLS === 0 ? RIM : 0];
  return { x: x - left, y: back, w: ITEM_W + left + right, d: ITEM_D };
}

/** Turns rows into lanes. */
export class Rows {
  readonly first: number;
  readonly last: number;
  private readonly fronts = new Map<number, number>([[0, 0]]);

  private readonly rows: ReadonlyMap<number, Row>;

  constructor(rows: ReadonlyMap<number, Row>) {
    this.rows = rows;
    this.first = Math.min(...rows.keys());
    this.last = Math.max(...rows.keys());
    for (let r = 1; r <= this.last; r++) this.fronts.set(r, this.front(r - 1) + STREET_Z + this.depth(r));
    for (let r = -1; r >= this.first; r--) this.fronts.set(r, this.front(r + 1) - this.depth(r + 1) - STREET_Z);
  }

  depth(row: number): number {
    return depthOf(this.rows.get(row)!.cap);
  }

  /** The front lane of a row's plots. */
  front(row: number): number {
    return this.fronts.get(row)!;
  }

  left(row: number, col: number): number {
    return col * PITCH + (this.rows.get(row)!.shift * PITCH) / 2;
  }

  /** The terrace a lane lies on: a row's plots and the street behind them. */
  terrace(y: number): number {
    let row = this.first;
    while (row <= this.last && this.front(row) < y) row++;
    return row;
  }

  y([row, dy]: Cell): number {
    return this.front(row) + dy;
  }

  cell(x: number, y: number): Cell {
    const row = Math.min(this.last, this.terrace(y));
    return [row, y - this.front(row), x];
  }
}
