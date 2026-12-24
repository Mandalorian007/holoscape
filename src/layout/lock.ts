import { COLOR_SLOTS } from './types.ts';
import { COLS, MAX_CAP, SPARE, isOutside, type Cell, type Place, type Plot, type Row } from './grid.ts';

export interface Route {
  /** Corners, starting at `from`. */
  points: Cell[];
  label?: Cell;
  /** Found no lane of its own, so it runs on another bridge's. */
  shared?: true;
}

export interface Places<T extends 'map' | 'json'> {
  plots: T extends 'map' ? Map<string, Plot> : Record<string, Plot>;
  items: T extends 'map' ? Map<string, Place> : Record<string, Place>;
  routes: T extends 'map' ? Map<string, Route> : Record<string, Route>;
}

/** Saved beside the atlas. Outside services have a plot but no item entry. */
export interface Lock extends Places<'json'> {
  version: 1;
  rows: Record<string, Row>;
  /** The last place of removed things, kept until something else takes it. */
  gone: Places<'json'>;
}

/** The lock while it is being worked on. */
export interface State extends Places<'map'> {
  rows: Map<number, Row>;
  gone: Places<'map'>;
}

/** Numbers beyond this can only be damage, and would ask for an enormous grid. */
const FAR = 32;
const FAR_LANES = 1024;

export const byId = (a: [unknown, unknown], b: [unknown, unknown]) => (String(a[0]) < String(b[0]) ? -1 : 1);
const int = (v: unknown, low: number, high: number): v is number => Number.isInteger(v) && low <= (v as number) && (v as number) <= high;
const fields = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

function read<T>(table: unknown, entry: (v: Record<string, unknown>, id: string) => T | undefined): Map<string, T> {
  const out = new Map<string, T>();
  for (const [id, value] of Object.entries(fields(table)).sort(byId)) {
    const good = entry(fields(value), id);
    if (good) out.set(id, good);
  }
  return out;
}

function readCell(v: unknown): Cell | undefined {
  if (!Array.isArray(v) || v.length !== 3) return undefined;
  const [row, dy, x] = v as unknown[];
  return int(row, -FAR, FAR) && int(dy, -FAR_LANES, FAR_LANES) && int(x, -FAR_LANES, FAR_LANES) ? [row, dy, x] : undefined;
}

function readPlaces(raw: Record<string, unknown>): Places<'map'> {
  return {
    plots: read(raw.plots, ({ row, col, color }) =>
      int(row, -FAR, FAR) && int(col, -FAR, FAR) && int(color, 0, COLOR_SLOTS - 1) ? { row, col, color } : undefined,
    ),
    items: read(raw.items, ({ plot, slot }) =>
      typeof plot === 'string' && int(slot, 0, MAX_CAP * COLS - 1) ? { plot, slot } : undefined,
    ),
    routes: read(raw.routes, ({ points, label, shared }) => {
      const cells = Array.isArray(points) ? points.map(readCell) : [];
      if (cells.length < 2 || !cells.every((c) => c !== undefined)) return undefined;
      const at = readCell(label);
      return { points: cells, ...(at && { label: at }), ...(shared === true && { shared }) };
    }),
  };
}

/** Keeps every entry that has the right shape. Whether they fit together is checked where they are used. */
export function open(lock: unknown): State {
  const raw = fields(lock);
  const rows = new Map<number, Row>();
  for (const [id, row] of read(raw.rows, ({ cap, shift }): Row | undefined =>
    int(cap, 1, MAX_CAP) && (shift === 0 || shift === 1) ? { cap, shift } : undefined,
  )) {
    if (int(Number(id), -FAR, FAR)) rows.set(Number(id), row);
  }
  const state = { rows, ...readPlaces(raw), gone: readPlaces(fields(raw.gone)) };

  // A lost row would shift everything beyond it, so guess it back from what stood there.
  const used = [0, ...rows.keys(), ...[...state.plots.values()].map((p) => p.row)];
  for (let r = Math.min(...used); r <= Math.max(...used); r++) if (!rows.has(r)) rows.set(r, guessRow(state, r));
  return state;
}

function guessRow({ plots, items }: State, row: number): Row {
  const here = [...plots].filter(([, p]) => p.row === row).map(([id]) => id);
  if (here.length && here.every(isOutside)) return { cap: 1, shift: 0 };
  const slots = [...items.values()].filter((i) => here.includes(i.plot)).map((i) => i.slot);
  return { cap: Math.min(MAX_CAP, Math.floor(Math.max(0, ...slots) / COLS) + 1 + SPARE), shift: 0 };
}

const table = <T>(map: Map<string, T>): Record<string, T> => Object.fromEntries([...map].sort(byId));

const closePlaces = (p: Places<'map'>): Places<'json'> => ({
  plots: table(p.plots),
  items: table(p.items),
  routes: table(p.routes),
});

export function close(state: State): Lock {
  const rows = Object.fromEntries([...state.rows].sort((a, b) => a[0] - b[0]));
  return { version: 1, rows, ...closePlaces(state), gone: closePlaces(state.gone) };
}

const HEADER = '# holoscape layout, version 1. Generated: do not edit. Delete to lay out again.';

/** One entry per line, sorted, so branches that touch different things merge cleanly. */
export function formatLock(lock: Lock): string {
  const cell = (c: Cell) => c.join(',');
  const places = (p: Places<'json'>, prefix: string) => [
    ...Object.entries(p.plots).map(([id, { row, col, color }]) => `${prefix}plot ${id} ${row} ${col} ${color}`),
    ...Object.entries(p.items).map(([id, { plot, slot }]) => `${prefix}item ${id} ${plot} ${slot}`),
    ...Object.entries(p.routes).map(([id, { points, label, shared }]) =>
      [`${prefix}route`, id, ...points.map(cell), ...(label ? [`label=${cell(label)}`] : []), ...(shared ? ['shared'] : [])].join(' '),
    ),
  ];
  const rows = Object.entries(lock.rows)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([id, { cap, shift }]) => `row ${id} ${cap} ${shift}`);
  return [HEADER, ...rows, ...places(lock, '').sort(), ...places(lock.gone, 'gone ').sort(), ''].join('\n');
}

/** Never throws. Lines it cannot read, such as conflict markers, are skipped; of two lines for one thing the first wins. */
export function parseLock(text: string): Lock {
  const empty = () => ({ plots: new Map<string, unknown>(), items: new Map<string, unknown>(), routes: new Map<string, unknown>() });
  const rows = new Map<string, unknown>();
  const [live, gone] = [empty(), empty()];
  const cell = (s: string) => s.split(',').map(Number);
  for (const line of text.split(/\r?\n/)) {
    const words = line.trim().split(/\s+/);
    const into = words[0] === 'gone' ? gone : live;
    if (into === gone) words.shift();
    const [type, id, ...rest] = words;
    if (!type || !id) continue;
    const add = (map: Map<string, unknown>, value: unknown) => map.has(id) || map.set(id, value);
    const [a, b, c] = rest.map(Number);
    if (type === 'row') add(rows, { cap: a, shift: b });
    else if (type === 'plot') add(into.plots, { row: a, col: b, color: c });
    else if (type === 'item') add(into.items, { plot: rest[0], slot: b });
    else if (type === 'route') {
      const label = rest.find((w) => w.startsWith('label='));
      const points = rest.filter((w) => w !== label && w !== 'shared').map(cell);
      add(into.routes, { points, label: label && cell(label.slice(6)), shared: rest.includes('shared') });
    }
  }
  const json = (p: ReturnType<typeof empty>) => ({
    plots: Object.fromEntries(p.plots),
    items: Object.fromEntries(p.items),
    routes: Object.fromEntries(p.routes),
  });
  return close(open({ rows: Object.fromEntries(rows), ...json(live), gone: json(gone) }));
}
