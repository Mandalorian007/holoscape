import type { Atlas } from '../atlas/types.ts';
import { COLOR_SLOTS } from './types.ts';
import {
  BACK, COLS, ITEM_PITCH, MAX_CAP, PITCH, SPARE, Rows, STREET_Z, depthOf, domainOf, footprint, isOutside, partOf, range, type Plot, type Row,
} from './grid.ts';
import type { State } from './lock.ts';
import { DROP, LANE } from './world.ts';

/** One island to place: a domain or an outside service. */
interface Node {
  id: string;
  items: string[];
}

/** Bridges from one domain to another. */
type Flow = [from: string, to: string, count: number];
type Spot = { row: number; col: number };

const COST = { rowApart: 1, columnApart: 1.2, upward: 3, sameRow: 5, passing: 1, newEdge: 2, spread: 0.1 };
/** Screen width ÷ height to aim for: between a laptop pane and a phone. */
export const SHAPE = 1;
const WIDEST = 6;
/** How much a poor fit to the screen counts against good order. Off by half is cheap, off by double is not. */
const FIT = 1.5;

/** Gives every domain, outside service and item a place. Whatever has a valid one keeps it. */
export function place(state: State, atlas: Atlas, shape = SHAPE): void {
  const nodes: Node[] = [
    ...atlas.domains.map((d) => ({ id: d.id, items: d.items.map((i) => i.key) })),
    ...atlas.outside.map((o) => ({ id: o.key, items: [] })),
  ];
  const flows = flowsOf(atlas);
  retire(state, nodes);

  if (!state.plots.size) placeAll(state, nodes, flows, shape);
  for (const { id } of nodes) if (!state.plots.has(id)) restore(state, id) || addIsland(state, id, flows, shape);
  const paved = pavedSlots(state);
  for (const node of nodes) placeItems(state, node, paved);
}

/** Tells whether a remembered bridge lies where an item would go. Bridges use an island's spare room, and never move. */
function pavedSlots({ rows: table, plots, routes }: State): (plot: string, slot: number) => boolean {
  const rows = new Rows(table);
  const runs = [...routes.values()].flatMap(({ points }) =>
    points.slice(1).map((b, i) => {
      const a = points[i]!;
      return { x: range([a[2], b[2]]), y: range([rows.y(a), rows.y(b)]) };
    }),
  );
  return (id, slot) => {
    const { row, col } = plots.get(id)!;
    const { x, y, w, d } = footprint(id, slot);
    const [left, back] = [rows.left(row, col) + x, rows.front(row) + y];
    // The lanes along both faces must be clear too, or the bridge would block the way in.
    return runs.some((r) => r.x[0] < left + w && r.x[1] >= left && r.y[0] <= back + d && r.y[1] >= back - 1);
  };
}

function flowsOf(atlas: Atlas): Flow[] {
  const flows = new Map<string, Flow>();
  for (const link of atlas.links) {
    const [a, b] = [domainOf(link.from), domainOf(link.to)];
    if (a === b) continue;
    const flow = flows.get(`${a}>${b}`) ?? [a, b, 0];
    flow[2]++;
    flows.set(`${a}>${b}`, flow);
  }
  return [...flows.values()];
}

// ---- Keeping and forgetting

/** Moves whatever left the atlas to `gone`, and drops entries that clash. The lower id keeps its place. */
function retire(state: State, nodes: Node[]): void {
  const { plots, items, gone } = state;
  const domains = new Set(nodes.map((n) => n.id));
  const live = new Set(nodes.flatMap((n) => n.items));
  const taken = new Set<string>();
  const claim = (spot: string) => !taken.has(spot) && !!taken.add(spot);

  for (const [id, plot] of plots) {
    const valid = /^[^#]+(#([2-9]|[1-9]\d+))?$/.test(id) && !(isOutside(id) && id.includes('#'));
    if (!domains.has(domainOf(id))) gone.plots.set(id, plot);
    if (!valid || !domains.has(domainOf(id)) || !claim(`${plot.row},${plot.col}`)) plots.delete(id);
  }
  for (const [key, at] of items) {
    if (!live.has(key)) gone.items.set(key, at);
    const plot = plots.get(at.plot);
    const fits = plot && domainOf(at.plot) === domainOf(key) && at.slot < state.rows.get(plot.row)!.cap * COLS;
    if (!live.has(key) || !fits || !claim(`${at.plot}/${at.slot}`)) items.delete(key);
  }
  const used = new Set([...items.values()].map((i) => i.plot));
  for (const [id, plot] of plots) {
    if (partOf(id) === 1 || used.has(id)) continue;
    gone.plots.set(id, plot);
    plots.delete(id);
  }
}

/** Forgets the last place of anything that is back, or whose place is taken. */
export function forget({ rows, plots, items, routes, gone }: State): void {
  const spots = new Set([...plots.values()].map((p) => `${p.row},${p.col}`));
  const slots = new Set([...items.values()].map((i) => `${i.plot}/${i.slot}`));
  for (const [id, p] of gone.plots) if (plots.has(id) || spots.has(`${p.row},${p.col}`) || !rows.has(p.row)) gone.plots.delete(id);
  for (const [key, { plot, slot }] of gone.items) {
    if (items.has(key) || slots.has(`${plot}/${slot}`) || !(plots.has(plot) || gone.plots.has(plot))) gone.items.delete(key);
  }
  const known = (key: string) => items.has(key) || gone.items.has(key) || plots.has(key) || gone.plots.has(key);
  for (const key of gone.routes.keys()) {
    const [from = '', to = ''] = key.split(/[-~]>/);
    if (routes.has(key) || !known(from) || !known(to)) gone.routes.delete(key);
  }
}

function restore(state: State, id: string): boolean {
  const last = state.gone.plots.get(id);
  if (!last || !state.rows.has(last.row) || spotTaken(state, last)) return false;
  state.plots.set(id, last);
  return true;
}

const spotTaken = ({ plots }: State, spot: Spot) =>
  [...plots.values()].some((p) => p.row === spot.row && p.col === spot.col);

// ---- Items

function placeItems(state: State, { id, items: keys }: Node, paved: ReturnType<typeof pavedSlots>): void {
  const { plots, items, rows, gone } = state;
  const taken = new Set([...items.values()].map((i) => `${i.plot}/${i.slot}`));
  const free = (plot: string, slot: number) => !taken.has(`${plot}/${slot}`) && !paved(plot, slot);
  const roomOn = (plot: string) => rows.get(plots.get(plot)!.row)!.cap * COLS;
  const put = (key: string, plot: string, slot: number) => {
    items.set(key, { plot, slot });
    taken.add(`${plot}/${slot}`);
  };

  const missing = keys.filter((key) => {
    if (items.has(key)) return false;
    const last = gone.items.get(key);
    if (!last || domainOf(last.plot) !== id) return true;
    if (!plots.has(last.plot) && !restore(state, last.plot)) return true;
    if (last.slot >= roomOn(last.plot) || !free(last.plot, last.slot)) return true;
    put(key, last.plot, last.slot);
    return false;
  });

  // Items that arrive together on an empty island read left to right, front row first.
  if (![...items.values()].some((i) => i.plot === id)) {
    const room = roomOn(id);
    const batch = missing.some((_, i) => i < room && paved(id, i)) ? [] : missing.splice(0, room);
    batch.forEach((key, i) => {
      const line = i - (i % COLS);
      const across = Math.min(COLS, batch.length - line);
      put(key, id, line + across - 1 - (i % COLS));
    });
  }

  for (const key of missing) {
    const islands = [...plots.keys()].filter((p) => domainOf(p) === id).sort((a, b) => partOf(a) - partOf(b));
    const open = islands.flatMap((p) => Array.from({ length: roomOn(p) }, (_, slot) => ({ p, slot }))).find((s) => free(s.p, s.slot));
    if (open) put(key, open.p, open.slot);
    else put(key, addAnnex(state, id), 0);
  }
}

// ---- New islands on an existing map

/** Every empty plot, including one ring around the map. */
function openSpots(state: State): (Spot & { edge: boolean })[] {
  const at = [...state.plots.values()];
  const [rows, cols] = [at.map((p) => p.row), at.map((p) => p.col)];
  const [r0, r1, c0, c1] = [Math.min(...rows) - 1, Math.max(...rows) + 1, Math.min(...cols) - 1, Math.max(...cols) + 1];
  const spots = [];
  for (let row = r0; row <= r1; row++) {
    for (let col = c0; col <= c1; col++) {
      if (!spotTaken(state, { row, col })) spots.push({ row, col, edge: row === r0 || row === r1 || col === c0 || col === c1 });
    }
  }
  return spots;
}

function cheapest<T>(options: T[], cost: (option: T) => number): T {
  let best = options[0] as T;
  let least = Infinity;
  for (const option of options) {
    const c = cost(option);
    if (c < least - 1e-9) [best, least] = [option, c];
  }
  return best;
}

function settle(state: State, id: string, { row, col }: Spot, color: number): void {
  if (!state.rows.has(row)) state.rows.set(row, { cap: 1 + SPARE, shift: rowNear(state, row).shift });
  state.plots.set(id, { row, col, color });
}

/** A row past the edge of the map takes after the last real one. */
function rowNear({ rows }: State, row: number): Row {
  const known = [...rows.keys()];
  return rows.get(Math.min(Math.max(row, Math.min(...known)), Math.max(...known)))!;
}

const across = (state: State, { row, col }: Spot) => col + rowNear(state, row).shift / 2;

function addIsland(state: State, id: string, flows: Flow[], target: number): void {
  const at = new Map([...state.plots].filter(([k]) => partOf(k) === 1).map(([k, p]) => [k, { y: p.row, x: across(state, p) }]));
  const all = [...at.values()];
  const middle = (of: 'x' | 'y') => all.reduce((sum, p) => sum + p[of], 0) / Math.max(1, all.length);
  const [mx, my] = [middle('x'), middle('y')];
  const mine = flows.filter(([a, b]) => a === id || b === id);
  const islands = [...state.plots.values()];
  const shapeWith = (s: Spot): number => {
    const lefts = [...islands, s].map((p) => across(state, p));
    const [r0, r1] = range([...islands, s].map((p) => p.row));
    const caps = Array.from({ length: r1 - r0 + 1 }, (_, i) => state.rows.get(r0 + i)?.cap ?? 1 + SPARE);
    return shapeOf(Math.max(...lefts) - Math.min(...lefts) + 1, caps);
  };
  const spot = cheapest(openSpots(state), (s) => {
    const p = { y: s.row, x: across(state, s) };
    // A row of outside services has no room behind it for a domain to grow into.
    const cramped = !isOutside(id) && rowNear(state, s.row).cap === 1 && state.rows.has(s.row);
    return (
      flowCost(new Map([...at, [id, p]]), mine) +
      (s.edge ? COST.newEdge : 0) +
      (cramped ? COST.newEdge : 0) +
      // Nothing pulls at a domain without links, so it goes where it helps the map fit the screen.
      (mine.length ? 0 : islands.length * misfit(shapeWith(s), target)) +
      COST.spread * (Math.abs(p.x - mx) + Math.abs(p.y - my))
    );
  });
  settle(state, id, spot, pickColor(state, id, spot));
}

function addAnnex(state: State, domain: string): string {
  let part = 2;
  while (state.plots.has(`${domain}#${part}`)) part++;
  const id = `${domain}#${part}`;
  const home = state.plots.get(domain)!;
  const spot = cheapest(
    openSpots(state).filter((s) => !state.rows.has(s.row) || rowNear(state, s.row).cap > 1),
    (s) => Math.abs(s.row - home.row) * 1.5 + Math.abs(across(state, s) - across(state, home)) + (s.edge ? 0.5 : 0),
  );
  settle(state, id, spot, home.color);
  return id;
}

/** The least used color, not one next door. */
function pickColor(state: State, id: string, spot: Spot): number {
  if (isOutside(id)) return 0;
  const others = [...state.plots].filter(([k]) => !isOutside(k) && domainOf(k) !== id).map(([, p]) => p);
  return cheapest([...Array(COLOR_SLOTS).keys()], (color) => {
    const same = others.filter((p) => p.color === color);
    const near = same.filter((p) => Math.abs(p.row - spot.row) <= 1 && Math.abs(across(state, p) - across(state, spot)) <= 1);
    return same.length + 10 * near.length;
  });
}

// ---- A fresh map

type Point = { x: number; y: number };

function flowCost(at: ReadonlyMap<string, Point>, flows: Flow[]): number {
  let sum = 0;
  for (const [from, to, count] of flows) {
    const [a, b] = [at.get(from), at.get(to)];
    if (!a || !b) continue;
    const [down, over] = [b.y - a.y, Math.abs(b.x - a.x)];
    sum += count * (Math.abs(down) * COST.rowApart + over * COST.columnApart);
    if (down < 0) sum += count * COST.upward;
    if (down === 0) sum += count * COST.sameRow;
    if (down === 0 ? over > 1 : Math.abs(down) > 1 && over < 0.75) sum += count * COST.passing;
  }
  return sum;
}

/** Width ÷ height in the picture of rows with these depths, the widest holding `widest` islands. */
function shapeOf(widest: number, caps: number[]): number {
  const depth = caps.reduce((sum, cap) => sum + depthOf(cap) + STREET_Z, 0) * LANE;
  return (widest * PITCH * LANE) / (depth * 0.65 + caps.length * DROP * 0.75);
}

const misfit = (shape: number, target: number) => FIT * Math.log(shape / target) ** 2;

function placeAll(state: State, nodes: Node[], flows: Flow[], target: number): void {
  state.rows.clear();
  if (!nodes.length) return void state.rows.set(0, { cap: 1 + SPARE, shift: 0 });
  const size = new Map(nodes.map((n) => [n.id, n.items.length]));
  const linked = new Set(flows.flat());
  const loose = nodes.filter(({ id }) => !linked.has(id)).length;
  // A row is as deep as its biggest domain, so those that may stand anywhere stand with others of their size.
  const layers = layersOf(nodes, flows).map((layer) => [
    ...layer.filter((id) => linked.has(id)),
    ...layer.filter((id) => !linked.has(id)).sort((a, b) => size.get(b)! - size.get(a)!),
  ]);
  // Long rows make for long bridges, which matters little where few are.
  const most = loose > nodes.length / 2 ? WIDEST + 3 : WIDEST;
  const plans = Array.from({ length: most }, (_, i) => i + 1).flatMap((width) => [
    arrange(pack(layers, width, false), flows),
    arrange(pack(layers, width, true), flows),
  ]);
  const capOf = (row: string[]) =>
    row.every(isOutside) ? 1 : Math.min(MAX_CAP, Math.max(1, ...row.map((id) => Math.ceil(size.get(id)! / COLS))) + SPARE);

  const { rows, at } = cheapest(plans, ({ rows, at }) => {
    const widest = Math.max(...rows.map((r) => r.length));
    const off = misfit(shapeOf(widest, rows.map(capOf)), target);
    // Domains without links count for the fit too, or a map of them would become one long column.
    return flowCost(at, flows) * (1 + off) + loose * off + 0.8 * rows.length * widest;
  });
  rows.forEach((row, y) => state.rows.set(y, { cap: capOf(row), shift: at.get(row[0]!)!.x % 1 ? 1 : 0 }));
  // Colors are handed out in file order, so the first eight domains never share one.
  for (const { id } of nodes) {
    const { x, y } = at.get(id)!;
    const spot = { row: y, col: Math.floor(x) };
    settle(state, id, spot, pickColor(state, id, spot));
  }
}

/** Layer = longest path from a start, after dropping links that close a cycle. Outside services come last. */
function layersOf(nodes: Node[], flows: Flow[]): string[][] {
  const next = new Map(nodes.map((n) => [n.id, [] as string[]]));
  const entered = new Set<string>();
  for (const [from, to] of flows) {
    if (isOutside(from)) continue;
    next.get(from)!.push(to);
    entered.add(to);
  }
  const state = new Map<string, 'open' | 'done'>();
  const finished: string[] = [];
  const kept = new Map<string, string[]>();
  const visit = (id: string) => {
    state.set(id, 'open');
    const forward = next.get(id)!.filter((to) => state.get(to) !== 'open');
    kept.set(id, forward);
    for (const to of forward) if (!state.has(to)) visit(to);
    state.set(id, 'done');
    finished.push(id);
  };
  for (const { id } of nodes) if (!entered.has(id)) visit(id);
  for (const { id } of nodes) if (!state.has(id)) visit(id);

  const depth = new Map(nodes.map((n) => [n.id, 0]));
  for (const id of finished.reverse()) for (const to of kept.get(id)!) depth.set(to, Math.max(depth.get(to)!, depth.get(id)! + 1));
  const inside = nodes.filter((n) => !isOutside(n.id));
  const last = Math.max(0, ...inside.map((n) => depth.get(n.id)!));
  // A domain with no links at all belongs neither at the top nor among the services.
  const linked = new Set(flows.flat());
  for (const { id } of inside) if (!linked.has(id)) depth.set(id, last);
  for (const { id } of nodes) if (isOutside(id)) depth.set(id, last + 1);
  return Array.from({ length: last + 2 }, (_, d) => nodes.filter((n) => depth.get(n.id) === d).map((n) => n.id)).filter((l) => l.length);
}

/** Splits layers into rows. With `join`, a row may be topped up from the next layer. */
function pack(layers: string[][], width: number, join: boolean): string[][] {
  const rows: string[][] = [];
  for (const layer of layers) {
    const last = rows.at(-1);
    const open = last && join && !isOutside(layer[0]!) ? width - last.length : 0;
    const rest = [...layer];
    if (open > 0) last!.push(...rest.splice(0, open));
    // Even rows look composed; one full row and a straggler do not.
    for (let left = Math.ceil(rest.length / width); left > 0; left--) rows.push(rest.splice(0, Math.ceil(rest.length / left)));
  }
  return rows;
}

/** Centers each row, then lets any two islands trade places while that helps. Outside services stay in their rows. */
function arrange(rows: string[][], flows: Flow[]): { rows: string[][]; at: Map<string, Point> } {
  const widest = Math.max(...rows.map((r) => r.length));
  const at = new Map<string, Point>();
  rows.forEach((row, y) => row.forEach((id, i) => at.set(id, { y, x: i + (widest - row.length) / 2 })));
  const ids = rows.flat();
  let cost = flowCost(at, flows);
  for (let better = true; better; ) {
    better = false;
    for (const [i, one] of ids.entries()) {
      for (const two of ids.slice(i + 1)) {
        const [a, b] = [at.get(one)!, at.get(two)!];
        if (a.y !== b.y && isOutside(one) !== isOutside(two)) continue;
        at.set(one, b).set(two, a);
        const next = flowCost(at, flows);
        if (next < cost - 1e-9) [cost, better] = [next, true];
        else at.set(one, a).set(two, b);
      }
    }
  }
  return { rows: rows.map((_, y) => ids.filter((id) => at.get(id)!.y === y).sort((a, b) => at.get(a)!.x - at.get(b)!.x)), at };
}
