import type { Atlas } from '../atlas/types.ts';
import { AISLE, COLS, ITEM_PITCH, ITEM_W, PLOT_W, Rows, domainOf, isOutside, partOf, slotAt, type Cell } from './grid.ts';
import { byId, type State } from './lock.ts';
import { placeOf, type Streets } from './routing.ts';
import type { PlacedCauseway, PlacedIsland, PlacedItem, Point } from './types.ts';

// World units: sizes from the film (docs/visual-language.md).
export const LANE = 0.94 / ITEM_W;
export const DROP = 0.4;
export const SLAB = 0.34;
export const ITEM = { w: 0.86, h: 0.28, d: 0.62 };
const SLOT = ITEM_W * LANE;
/** Glass to the side of, behind and, for an outside service, in front of the items. */
const EDGE = { side: 0.065, back: 0.195, outside: 0.09 };
/** Holds a falling bridge just clear of the island's front face. */
const CLEAR = 0.015;

/** Island names sit on the front face, against its right end. */
export const NAME = { size: 0.25, perLetter: 0.15, inset: 0.13 };
export const nameWidth = (id: string, w: number) => (isOutside(id) ? 0 : Math.min(id.length * NAME.perLetter, w - 2 * NAME.inset));

/** Lanes along the front edge that a bridge may not drop over, because the name is there. */
export const nameLanes = (id: string) =>
  isOutside(id) ? 0 : Math.min(PLOT_W, Math.ceil((id.length * NAME.perLetter + NAME.inset + 0.1) / LANE));

const middle = (lane: number) => (lane + 0.5) * LANE;
const top = (row: number) => 0 - DROP * row;

export function placeOnMap(rows: Rows, cell: Cell): Point {
  const y = rows.y(cell);
  return [middle(cell[2]), top(rows.terrace(y)), middle(y)];
}

export function islandsOf(state: State, rows: Rows): PlacedIsland[] {
  return [...state.plots].sort(byId).map(([id, { row, col, color }]) => {
    const slots = [...state.items.values()].filter((i) => i.plot === id).map((i) => i.slot);
    const deep = Math.floor(Math.max(0, ...slots) / COLS);
    // The view shrinks a name that is a little too long, so only a much longer one widens its island.
    const forName = Math.ceil((id.length * NAME.perLetter * 0.85 + 2 * NAME.inset - 2 * EDGE.side) / SLOT);
    const wide = isOutside(id) ? 1 : Math.min(COLS, Math.max(1, forName, ...slots.map((s) => (s % COLS) + 1)));
    const w = wide * SLOT + 2 * EDGE.side;
    const { x, front: lane } = slotAt(id, 0);
    const itemZ = middle(rows.front(row) + lane) + LANE / 2 - 3 * LANE;
    const front = isOutside(id) ? itemZ + ITEM.d / 2 + EDGE.outside : (rows.front(row) + 1) * LANE;
    const back = itemZ - deep * ITEM_PITCH * LANE - ITEM.d / 2 - (isOutside(id) ? EDGE.outside : EDGE.back);
    const right = (rows.left(row, col) + x + ITEM_W) * LANE + EDGE.side;
    const outside = isOutside(id);
    return { id, domain: outside ? 'outside' : domainOf(id), part: partOf(id), x: right - w / 2, y: top(row), z: (front + back) / 2, w, d: front - back, color };
  });
}

export function itemsOf(state: State, rows: Rows, atlas: Atlas): PlacedItem[] {
  return [...atlas.domains.flatMap((d) => d.items), ...atlas.outside].map(({ key }) => {
    const { plot, slot } = placeOf(state.items, key);
    const { row, col } = state.plots.get(plot)!;
    const { x, back } = slotAt(plot, slot);
    return { key, island: plot, x: (rows.left(row, col) + x) * LANE + SLOT / 2, y: top(row), z: (rows.front(row) + back + 3) * LANE };
  });
}

/** Follows the lanes, falling straight down the front of each terrace it leaves. */
function overTerraces(rows: Rows, cells: Cell[]): Point[] {
  const points: Point[] = [];
  cells.forEach((cell, i) => {
    const [x, y, z] = placeOnMap(rows, cell);
    if (i > 0) {
      let row = rows.terrace(rows.y(cells[i - 1]!));
      const last = rows.terrace(rows.y(cell));
      while (row !== last) {
        const next = row + Math.sign(last - row);
        const edge = (rows.front(Math.min(row, next)) + 1) * LANE + CLEAR;
        points.push([x, top(row), edge], [x, top(next), edge]);
        row = next;
      }
    }
    points.push([x, y, z]);
  });
  return points;
}

/** Leaves an item's front at its foot, or climbs its back and plugs in on top. */
function plug(item: PlacedItem, [x, , z]: Point): Point[] {
  if (z > item.z) return [[x, item.y, item.z + ITEM.d / 2]];
  const [back, lid] = [item.z - ITEM.d / 2 - CLEAR, item.y + ITEM.h];
  return [[x, lid, item.z - 0.2], [x, lid, back], [x, item.y, back]];
}

export function bridgePoints(rows: Rows, cells: Cell[], from: PlacedItem, to: PlacedItem): Point[] {
  const middle = overTerraces(rows, cells);
  return straighten([...plug(from, middle[0]!), ...middle, ...plug(to, middle.at(-1)!).reverse()]);
}

/** Drops points in the middle of a straight run. */
function straighten(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const [a, b] = [out.at(-2), out.at(-1)];
    const moves = (from: Point, to: Point) => [0, 1, 2].filter((k) => Math.abs(from[k]! - to[k]!) > 1e-9).join();
    if (b && !moves(b, p)) continue;
    if (a && b && moves(a, b) === moves(b, p)) out.pop();
    out.push(p);
  }
  return out;
}

/** Walkways from each main island to its annexes, side to side. */
export function causewaysOf(state: State, streets: Streets, islands: PlacedIsland[]): PlacedCauseway[] {
  const { rows } = streets;
  const byId = new Map(islands.map((i) => [i.id, i]));
  return islands.flatMap((annex) => {
    const main = byId.get(annex.domain);
    if (annex.part === 1 || !main) return [];
    const cells = streets.causeway(sides(main), sides(annex), [main.id, annex.id]);
    if (cells.length < 2) return [];
    const points = overTerraces(rows, cells.map((c) => rows.cell(streets.x(c), streets.y(c))));
    points[0]![0] = edgeOf(main, points[0]!);
    points.at(-1)![0] = edgeOf(annex, points.at(-1)!);
    return [{ key: annex.id, points: straighten(points) }];
  });

  function sides(island: PlacedIsland) {
    const left = Math.round((PLOT_W * LANE - EDGE.side - island.w) / LANE);
    return [streets.sidePort(island.id, PLOT_W - 1, 3), streets.sidePort(island.id, Math.max(0, left), 2)];
  }
}

const edgeOf = ({ x, w }: PlacedIsland, [px]: Point) => (px > x ? x + w / 2 : x - w / 2);
