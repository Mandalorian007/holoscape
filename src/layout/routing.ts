import type { Atlas, Link } from '../atlas/types.ts';
import {
  AISLE, PITCH, PLOT_W, Rows, STREET_X, STREET_Z, footprint, isOutside, range, slotAt, type Place,
} from './grid.ts';
import type { Route, State } from './lock.ts';
import { nameLanes } from './world.ts';

const COST = { bend: 6, cross: 12, share: 60, shareSibling: 15, wrongFace: 10, backAtHome: 5 };

/** Directions: back, front, left, right. The axis is `dir >> 1`: 0 along y, 1 along x. */
const BACKWARD = 0;
const FORWARD = 1;
const LEFT = 2;
const RIGHT = 3;

/** What a lane may not be used for. */
const SOLID = 1;
/** Lies along an item's face: for arriving and leaving, not for passing. */
const NO_SIDEWAYS = 2;
/** Ends above an island's name. */
const NAME = 4;

const STREET = -1;
const EMPTY_PLOT = -2;

type Path = number[];

export interface Port {
  cell: number;
  /** The way a bridge leaves. */
  dir: number;
  cost: number;
}

/** Where an item stands. Outside services are their own single slot. */
export function placeOf(items: ReadonlyMap<string, Place>, key: string): Place {
  return isOutside(key) ? { plot: key, slot: 0 } : items.get(key)!;
}

/** The lanes between the plots, and which bridge is on each. */
export class Streets {
  readonly rows: Rows;
  readonly width: number;
  readonly height: number;
  private readonly x0: number;
  private readonly y0: number;
  private readonly plot: Int16Array;
  private readonly plotIndex = new Map<string, number>();
  private readonly flags: Uint8Array;
  /** Per axis: bridges on a lane, and the last one laid there. */
  private readonly count: [Uint8Array, Uint8Array];
  private readonly owner: [Int32Array, Int32Array];
  private readonly links: Link[] = [];
  private readonly search: Search;

  private readonly state: State;

  constructor(state: State) {
    this.state = state;
    const rows = (this.rows = new Rows(state.rows));
    const plots = [...state.plots];
    const corners = [...state.routes.values(), ...state.gone.routes.values()].flatMap((r) => r.points);
    const xs = [...plots.flatMap(([, p]) => [rows.left(p.row, p.col), rows.left(p.row, p.col) + PLOT_W - 1]), ...corners.map((c) => c[2])];
    const [left, right] = range([0, ...xs]);
    // Just one street beyond the outer rows: anything farther out would be in the way of the next row.
    const [back, front] = [rows.front(rows.first) - rows.depth(rows.first) + 1, rows.front(rows.last)];
    this.x0 = left - STREET_X;
    this.y0 = back - STREET_Z;
    this.width = right + STREET_X + 1 - this.x0;
    this.height = front + STREET_Z + 1 - this.y0;

    const size = this.width * this.height;
    this.plot = new Int16Array(size).fill(STREET);
    this.flags = new Uint8Array(size);
    this.count = [new Uint8Array(size), new Uint8Array(size)];
    this.owner = [new Int32Array(size), new Int32Array(size)];
    this.search = new Search(size);
    this.build(plots);
  }

  private build(plots: [string, { row: number; col: number }][]): void {
    const { rows } = this;
    for (let row = rows.first; row <= rows.last; row++) {
      const [front, depth] = [rows.front(row), rows.depth(row)];
      const start = rows.left(row, Math.floor((this.x0 - rows.left(row, 0)) / PITCH));
      for (let x = start; x < this.x0 + this.width; x += PITCH) this.fill(x, front - depth + 1, PLOT_W, depth, EMPTY_PLOT);
    }
    plots.forEach(([id, { row, col }], index) => {
      const [left, front, depth] = [rows.left(row, col), rows.front(row), rows.depth(row)];
      this.plotIndex.set(id, index);
      this.fill(left, front - depth + 1, PLOT_W, depth, index);
      const slots = isOutside(id) ? [0] : [...this.state.items.values()].filter((i) => i.plot === id).map((i) => i.slot);
      for (const slot of slots) {
        const { x, y, w, d } = footprint(id, slot);
        this.flag(left + x, front + y, w, d, SOLID);
        this.flag(left + x, front + y - 1, w, 1, NO_SIDEWAYS);
        this.flag(left + x, front + y + d, w, 1, NO_SIDEWAYS);
      }
      const name = nameLanes(id);
      this.flag(left + PLOT_W - name, front, name, 1, NAME);
    });
  }

  private each(x: number, y: number, w: number, d: number, act: (cell: number) => void): void {
    for (let j = Math.max(y, this.y0); j < Math.min(y + d, this.y0 + this.height); j++) {
      for (let i = Math.max(x, this.x0); i < Math.min(x + w, this.x0 + this.width); i++) act(this.at(i, j));
    }
  }

  private fill(x: number, y: number, w: number, d: number, plot: number): void {
    this.each(x, y, w, d, (cell) => (this.plot[cell] = plot));
  }

  private flag(x: number, y: number, w: number, d: number, flag: number): void {
    this.each(x, y, w, d, (cell) => (this.flags[cell]! |= flag));
  }

  private at(x: number, y: number): number {
    return (y - this.y0) * this.width + x - this.x0;
  }

  x(cell: number): number {
    return (cell % this.width) + this.x0;
  }

  y(cell: number): number {
    return Math.floor(cell / this.width) + this.y0;
  }

  /** Front and back faces of an item, middle first. */
  ports(key: string): Port[] {
    const { plot, slot } = placeOf(this.state.items, key);
    const { row, col } = this.state.plots.get(plot)!;
    const { x, front, back } = slotAt(plot, slot);
    const [left, base] = [this.rows.left(row, col) + x, this.rows.front(row)];
    return [3, 4, 2, 5, 1, 6].flatMap((i, n) => [
      { cell: this.at(left + i, base + front + 1), dir: FORWARD, cost: n >> 1 },
      { cell: this.at(left + i, base + back - 1), dir: BACKWARD, cost: n >> 1 },
    ]);
  }

  /** Joins an island to its annex. It may pass under bridges, so nothing about it needs remembering. */
  causeway(from: Port[], to: Port[], plots: string[]): Path {
    return this.find(from, to, plots, () => 0) ?? [];
  }

  sidePort(plot: string, dx: number, dir: typeof LEFT | typeof RIGHT): Port {
    const { row, col } = this.state.plots.get(plot)!;
    return { cell: this.at(this.rows.left(row, col) + dx, this.rows.front(row) - (AISLE >> 1)), dir, cost: 0 };
  }

  private find(from: Port[], to: Port[], plots: string[], enter: (cell: number, axis: number, turning: boolean) => number): Path | undefined {
    const own = plots.map((p) => this.plotIndex.get(p)!);
    const step = [-this.width, this.width, -1, 1];
    const { flags, plot, width } = this;
    return this.search.run(from, to, width, (cell, dir, came) => {
      const axis = dir >> 1;
      const next = cell + step[dir]!;
      if (next < 0 || next >= flags.length) return undefined;
      if (axis === 1 && (flags[cell]! & NO_SIDEWAYS || Math.abs((next % width) - (cell % width)) > 1)) return undefined;
      if (flags[next]! & SOLID) return undefined;
      const land = plot[next]!;
      if (land !== STREET && !own.includes(land)) return undefined;
      // The front lane is fine to walk along. Only stepping over the edge covers the name.
      if (dir === FORWARD && flags[cell]! & NAME) return undefined;
      if (dir === BACKWARD && flags[next]! & NAME) return undefined;
      const toll = enter(cell, axis, dir !== came);
      return toll < 0 ? undefined : 1 + toll;
    });
  }

  /** Lays one bridge along the cheapest lanes that are left. */
  lay(link: Link): Route | undefined {
    const plots = [link.from, link.to].map((key) => placeOf(this.state.items, key).plot);
    // Bridges read downward: out of a front and into a back. At home both use the front, which is in plain sight.
    const ends = (key: string, other: number, toll: number) =>
      this.ports(key).map((p) => (p.dir === other ? { ...p, cost: p.cost + toll } : p));
    const home = plots[0] === plots[1];
    const from = ends(link.from, BACKWARD, home ? COST.backAtHome : COST.wrongFace);
    const to = home ? ends(link.to, BACKWARD, COST.backAtHome) : ends(link.to, FORWARD, COST.wrongFace);
    const [along, over] = this.count;
    const free = (p: Port) => !along[p.cell] && !over[p.cell];

    let shared = false;
    let path = this.find(from.filter(free), to.filter(free), plots, (cell, axis, turning) => {
      if (this.count[axis]![cell]) return -1;
      if (!this.count[1 - axis]![cell]) return 0;
      return turning ? -1 : COST.cross;
    });
    if (!path) {
      shared = true;
      const toll = (cell: number, axis: number) => {
        const other = this.links[this.owner[axis]![cell]!]!;
        return other.from === link.from || other.to === link.to ? COST.shareSibling : COST.share;
      };
      path = this.find(from, to, plots, (cell, axis, turning) => {
        if (this.count[axis]![cell]) return toll(cell, axis);
        if (!this.count[1 - axis]![cell]) return 0;
        return turning ? toll(cell, 1 - axis) : COST.cross;
      });
    }
    if (!path) return undefined;
    const route: Route = { points: corners(path, this.width).map((c) => this.rows.cell(this.x(c), this.y(c))) };
    if (shared) route.shared = true;
    this.occupy(link, path);
    return route;
  }

  /** Puts a remembered bridge back, if it still fits between its two items. */
  keep(link: Link, route: Route): boolean {
    const path = this.trace(link, route);
    if (!path || (!route.shared && this.clashes(path))) return false;
    this.occupy(link, path);
    return true;
  }

  lift(route: Route): void {
    this.mark(this.expand(route.points.map((p) => this.at(p[2], this.rows.y(p))))!, -1);
  }

  private occupy(link: Link, path: Path): void {
    this.links.push(link);
    this.mark(path, 1);
  }

  private mark(path: Path, by: 1 | -1): void {
    eachLane(path, this.width, (cell, axis) => {
      this.count[axis]![cell]! += by;
      if (by > 0) this.owner[axis]![cell] = this.links.length - 1;
    });
  }

  private clashes(path: Path): boolean {
    let clash = false;
    const bends = new Set(corners(path, this.width));
    eachLane(path, this.width, (cell, axis) => {
      clash ||= !!this.count[axis]![cell] || (bends.has(cell) && !!this.count[1 - axis]![cell]);
    });
    return clash;
  }

  private expand(points: number[]): Path | undefined {
    const path = [points[0]!];
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1]!, points[i]!];
      const sameLine = Math.floor(a / this.width) === Math.floor(b / this.width);
      if (a === b || (!sameLine && a % this.width !== b % this.width)) return undefined;
      const step = Math.sign(b - a) * (sameLine ? 1 : this.width);
      for (let cell = a; cell !== b; ) path.push((cell += step));
    }
    return path;
  }

  /** The lanes of a remembered route, or nothing if any rule is broken. */
  trace(link: Link, { points }: Route): Path | undefined {
    if (!points.every((p) => this.state.rows.has(p[0]) && this.covers(p[2], this.rows.y(p)))) return undefined;
    const path = this.expand(points.map((p) => this.at(p[2], this.rows.y(p))));
    if (!path || path.length < 2) return undefined;
    const dirs = path.slice(1).map((cell, i) => dirOf(path[i]!, cell, this.width));
    const fits = (key: string, cell: number, dir: number) => this.ports(key).some((p) => p.cell === cell && p.dir === dir);
    if (!fits(link.from, path[0]!, dirs[0]!) || !fits(link.to, path.at(-1)!, dirs.at(-1)! ^ 1)) return undefined;
    const own = [link.from, link.to].map((key) => this.plotIndex.get(placeOf(this.state.items, key).plot));
    const legal = dirs.every((dir, i) => {
      const [cell, next] = [path[i]!, path[i + 1]!];
      const [f, g, land] = [this.flags[cell]!, this.flags[next]!, this.plot[next]!];
      if (g & SOLID || (dir > 1 && f & NO_SIDEWAYS) || (i > 0 && dir === (dirs[i - 1]! ^ 1))) return false;
      if ((dir === FORWARD && f & NAME) || (dir === BACKWARD && g & NAME)) return false;
      return land === STREET || own.includes(land);
    });
    return legal ? path : undefined;
  }

  private covers(x: number, y: number): boolean {
    return x >= this.x0 && x < this.x0 + this.width && y >= this.y0 && y < this.y0 + this.height;
  }

  /** Bridges on each lane, as [along y, along x]. For metrics and tests. */
  load(cell: number): [number, number] {
    return [this.count[0][cell]!, this.count[1][cell]!];
  }
}

const dirOf = (a: number, b: number, width: number) => (b - a === -width ? BACKWARD : b - a === width ? FORWARD : b < a ? LEFT : RIGHT);

export function corners(path: Path, width: number): Path {
  return path.filter((cell, i) => !path[i - 1] || !path[i + 1] || dirOf(path[i - 1]!, cell, width) !== dirOf(cell, path[i + 1]!, width));
}

/** Calls `act` for each lane and axis a path uses. A bend uses both. */
export function eachLane(path: Path, width: number, act: (cell: number, axis: 0 | 1) => void): void {
  path.forEach((cell, i) => {
    const before = i > 0 ? dirOf(path[i - 1]!, cell, width) >> 1 : -1;
    const after = i < path.length - 1 ? dirOf(cell, path[i + 1]!, width) >> 1 : -1;
    if (before >= 0) act(cell, before as 0 | 1);
    if (after >= 0 && after !== before) act(cell, after as 0 | 1);
  });
}

/**
 * A* over (cell, direction). Costs are integers and ties go to the lower state, so the
 * result is the same on every machine.
 */
class Search {
  private readonly cost: Int32Array;
  private readonly via: Int32Array;
  private readonly seen: Int32Array;
  private readonly done: Int32Array;
  private round = 0;

  constructor(cells: number) {
    this.cost = new Int32Array(cells * 4);
    this.via = new Int32Array(cells * 4);
    this.seen = new Int32Array(cells * 4);
    this.done = new Int32Array(cells * 4);
  }

  run(from: Port[], to: Port[], width: number, step: (cell: number, dir: number, came: number) => number | undefined): Path | undefined {
    if (!from.length || !to.length) return undefined;
    const { cost, via, seen, done } = this;
    const round = ++this.round;
    const goals = new Map(to.map((p) => [p.cell * 4 + (p.dir ^ 1), p.cost]));
    const [x0, x1] = range(to.map((p) => p.cell % width));
    const [y0, y1] = range(to.map((p) => Math.floor(p.cell / width)));
    const left = (state: number) => {
      const cell = state >> 2;
      const [x, y] = [cell % width, Math.floor(cell / width)];
      const [dx, dy] = [Math.max(0, x0 - x, x - x1), Math.max(0, y0 - y, y - y1)];
      return dx + dy + (dx && dy ? COST.bend : 0);
    };
    const heap = new Heap(cost.length);
    const reach = (state: number, g: number, before: number) => {
      if (seen[state] === round && cost[state]! <= g) return;
      seen[state] = round;
      cost[state] = g;
      via[state] = before;
      heap.push(g + left(state), state);
    };
    for (const p of from) reach(p.cell * 4 + p.dir, p.cost, -1);

    let [best, least] = [-1, Infinity];
    while (heap.size) {
      const [f, state] = heap.pop();
      if (f >= least) break;
      if (done[state] === round) continue;
      done[state] = round;
      const goal = goals.get(state);
      if (goal !== undefined && cost[state]! + goal < least) [best, least] = [state, cost[state]! + goal];
      const [cell, came] = [state >> 2, state & 3];
      for (let dir = 0; dir < 4; dir++) {
        if (dir === (came ^ 1) || (via[state] === -1 && dir !== came)) continue;
        const price = step(cell, dir, came);
        if (price === undefined) continue;
        const next = cell + (dir === 0 ? -width : dir === 1 ? width : dir === 2 ? -1 : 1);
        reach(next * 4 + dir, cost[state]! + price + (dir === came ? 0 : COST.bend), state);
      }
    }
    if (best < 0) return undefined;
    const path: Path = [];
    for (let state = best; state >= 0; state = via[state]!) path.push(state >> 2);
    return path.reverse();
  }
}

/** A binary heap ordered by cost, then state. */
class Heap {
  private readonly keys: number[] = [];

  private readonly states: number;

  constructor(states: number) {
    this.states = states;
  }

  get size(): number {
    return this.keys.length;
  }

  push(cost: number, state: number): void {
    const { keys } = this;
    const key = cost * this.states + state;
    let i = keys.length;
    keys.push(key);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (keys[up]! <= key) break;
      keys[i] = keys[up]!;
      i = up;
    }
    keys[i] = key;
  }

  pop(): [cost: number, state: number] {
    const { keys } = this;
    const top = keys[0]!;
    const key = keys.pop()!;
    const n = keys.length;
    if (n) {
      let i = 0;
      for (;;) {
        let down = 2 * i + 1;
        if (down >= n) break;
        if (down + 1 < n && keys[down + 1]! < keys[down]!) down++;
        if (keys[down]! >= key) break;
        keys[i] = keys[down]!;
        i = down;
      }
      keys[i] = key;
    }
    return [Math.floor(top / this.states), top % this.states];
  }
}

/** Gives every bridge a route. Whatever still has a valid one keeps it. */
export function route(state: State, atlas: Atlas): Streets {
  const { routes, gone } = state;
  const links = new Map(atlas.links.map((l) => [l.key, l]));
  for (const [key, old] of routes) {
    if (links.has(key)) continue;
    gone.routes.set(key, old);
    routes.delete(key);
  }
  const fresh = !routes.size;
  const streets = new Streets(state);

  // Sharers go last: they may lie on another bridge, but nothing may lie on a bridge unasked.
  for (const sharing of [false, true]) {
    for (const [key, old] of [...routes]) if (!!old.shared === sharing && !streets.keep(links.get(key)!, old)) routes.delete(key);
  }
  const missing = atlas.links.filter((l) => {
    const last = !routes.has(l.key) && gone.routes.get(l.key);
    if (last && streets.keep(l, last)) routes.set(l.key, last);
    return !routes.has(l.key);
  });

  const reach = (l: Link) => {
    const [a, b] = [streets.ports(l.from)[0]!.cell, streets.ports(l.to)[0]!.cell];
    return Math.abs(streets.x(a) - streets.x(b)) + Math.abs(streets.y(a) - streets.y(b));
  };
  const order = missing.map((l) => ({ l, far: reach(l) })).sort((a, b) => a.far - b.far || (a.l.key < b.l.key ? -1 : 1));
  const lay = (l: Link) => {
    const found = streets.lay(l);
    if (found) routes.set(l.key, found);
  };
  for (const { l } of order) lay(l);
  if (!fresh) return streets;
  // The first bridges were laid without knowing the rest, so give each one a second look.
  for (const { l } of order) {
    const old = routes.get(l.key);
    if (!old) continue;
    streets.lift(old);
    lay(l);
  }
  return streets;
}
