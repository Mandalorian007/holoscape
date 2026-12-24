import { displayName, itemName } from '../../atlas/names.ts';
import type { Live, LiveFile } from '../../live/index.ts';
import { RECENT } from '../../live/picture.ts';
import { KINDS } from '../map/legend.ts';
import { make } from './details.ts';

/** `4s`, `12m`, `3h`, `5d`. */
export function ago(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  return seconds < 86_400 ? `${Math.floor(seconds / 3600)}h` : `${Math.floor(seconds / 86_400)}d`;
}

export interface Showing {
  live: Live;
  now: number;
  /** The part or island that was picked. */
  picked: string | null;
  /** What was done to these parts before, when history is on show too. */
  past: (items: ReadonlySet<string>) => HTMLElement[];
}

/** All the open work in the part that was picked. With nothing picked, the map tells it alone. */
export class Work {
  private shown = '';

  constructor(
    private readonly element: HTMLElement,
    private readonly pick: (key: string | null) => void,
  ) {}

  /** Draws all of it the next time. */
  forget(): void {
    this.shown = '';
  }

  draw(showing: Showing): void {
    const { live, now, picked, past } = showing;
    this.element.hidden = picked === null;
    const nodes = picked === null ? [] : this.part(live, now, picked, past);
    // Buttons that are replaced under a finger lose the click.
    const words = nodes.map((n) => n.outerHTML).join('');
    if (words === this.shown) return;
    this.shown = words;
    const top = this.element.scrollTop;
    const focused = [...this.element.querySelectorAll('button')].indexOf(document.activeElement as HTMLButtonElement);
    this.element.replaceChildren(...nodes);
    this.element.scrollTop = top;
    if (focused >= 0) this.element.querySelectorAll('button')[focused]?.focus();
  }

  private file(file: LiveFile, now: number, lane?: string): HTMLElement {
    const { path, added, removed, at, items, status } = file;
    const row = make('button', `file${now - at < RECENT && !file.committed ? ' fresh' : ''}${status === 'D' ? ' gone' : ''}`) as HTMLButtonElement;
    row.type = 'button';
    row.title = path;
    const name = make('span', 'path');
    const cut = path.lastIndexOf('/') + 1;
    name.append(make('span', 'folder', path.slice(0, cut)), make('span', 'name', path.slice(cut)));
    row.append(name, make('span', 'added', added ? `+${added}` : ''), make('span', 'removed', removed ? `−${removed}` : ''), make('span', 'ago', ago(now - at)));
    row.setAttribute('aria-label', [path, lane, `${added} added`, `${removed} removed`, `${ago(now - at)} ago`].filter(Boolean).join(', '));
    row.onclick = () => this.pick(items[0]!);
    return row;
  }

  private part(live: Live, now: number, key: string, past: Showing['past']): HTMLElement[] {
    const { atlas } = live;
    const id = key.split('#')[0]!;
    const domain = atlas.domains.find((d) => d.id === key || d.id === id);
    const item = [...atlas.domains.flatMap((d) => d.items), ...atlas.outside].find((i) => i.key === key);
    const keys = new Set(item ? [key] : (domain?.items.map((i) => i.key) ?? []));
    const lines = [...keys].reduce((sum, k) => sum + (live.lines[k] ?? 0), 0);
    const about = item ? [item.kind === 'outside' ? '' : displayName(item.domain), KINDS[item.kind].name] : ['Domain'];
    if (lines) about.push(`${lines.toLocaleString('en')} lines`);

    const head = make('header', '');
    const shut = make('button', 'close', '×') as HTMLButtonElement;
    shut.type = 'button';
    shut.setAttribute('aria-label', 'Close details');
    shut.onclick = () => this.pick(null);
    head.append(make('h2', '', item ? itemName(key) : displayName(domain?.id ?? key)), shut, make('p', '', about.filter(Boolean).join(' · ')));
    const nodes = [head];

    const path = live.loose[key];
    if (path !== undefined && live.grows) nodes.push(make('p', '', 'New. It is only in open work so far, and gets its place on the map with the commit.'));
    else if (path !== undefined && item) {
      nodes.push(make('p', '', 'Not on the map yet. To keep it, add a line like this under its domain, with the kind that fits:'), make('code', '', `page ${item.id}  ${path}`));
    }
    if (live.planned.includes(key) && item?.kind !== 'outside') nodes.push(make('p', '', 'On the map, with no code yet.'));
    let any = false;
    for (const lane of live.lanes) {
      const files = lane.files.filter((f) => f.items.some((k) => keys.has(k)));
      if (!files.length) continue;
      any = true;
      const box = make('div', 'lane');
      box.append(make('b', '', lane.name), ...files.map((f) => this.file(f, now, lane.name)));
      nodes.push(box);
    }
    if (!any) nodes.push(make('p', '', item?.kind === 'outside' ? 'An outside service. It has no files here.' : 'No open work here.'));
    return [...nodes, ...past(keys)];
  }
}
