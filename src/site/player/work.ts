import { displayName } from '../../atlas/names.ts';
import type { Lane, Live, LiveFile } from '../../live/index.ts';
import { RECENT, STALE } from '../../live/picture.ts';
import { KINDS } from '../map/legend.ts';
import { make } from './details.ts';

/** Files listed at once in a worktree. */
const MOST = 30;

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
  /** The only worktree on show. */
  only: string | undefined;
  /** What was done to these parts before, when history is on show too. */
  past: (items: ReadonlySet<string>) => HTMLElement[];
}

/** The list beside the map: who works where, or all the work in the part that was picked. */
export class Work {
  private shown = '';
  /** Worktrees whose old files are unfolded. */
  private readonly unfolded = new Set<string>();
  private last: Showing | undefined;

  /** `folded` leaves only the heading of the list where the screen is small. What was picked is always shown. */
  constructor(
    private readonly element: HTMLElement,
    private readonly pick: (key: string | null) => void,
    private readonly choose: (lane: string | undefined) => void,
    public folded: boolean,
  ) {}

  /** Draws all of it the next time. */
  forget(): void {
    this.shown = '';
  }

  draw(showing: Showing): void {
    const { live, now, picked, only, past } = (this.last = showing);
    const nodes = picked === null ? this.lanes(live, now, only) : this.part(live, now, picked, past);
    // With nothing open the line at the top says so, and the map gets the room.
    this.element.hidden = picked === null && live.lanes.every((lane) => !lane.files.length);
    this.element.classList.toggle('folded', this.folded && picked === null);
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

  private lanes(live: Live, now: number, only: string | undefined): HTMLElement[] {
    const latest = (lane: Lane) => lane.files[0]?.at ?? lane.head.at;
    const lanes = live.lanes.toSorted((a, b) => Number(!a.files.length) - Number(!b.files.length) || latest(b) - latest(a));
    const head = make('header', '');
    const fold = make('button', 'unfold', this.folded ? 'Show' : 'Hide') as HTMLButtonElement;
    fold.type = 'button';
    fold.setAttribute('aria-expanded', String(!this.folded));
    fold.onclick = () => {
      this.folded = !this.folded;
      this.draw(this.last!);
    };
    head.append(make('h2', '', lanes.length === 1 ? 'Open work' : `${lanes.length} worktrees`), fold);
    return [head, ...lanes.map((lane) => this.lane(lane, now, only, lanes.length > 1))];
  }

  private lane(lane: Lane, now: number, only: string | undefined, several: boolean): HTMLElement {
    const box = make('div', 'lane');
    const title = make('button', 'title') as HTMLButtonElement;
    title.type = 'button';
    title.disabled = !several;
    if (several) title.setAttribute('aria-pressed', String(only === lane.id));
    title.append(make('b', '', lane.name), make('span', 'when', lane.files.length ? `${lane.files.length} ${lane.files.length === 1 ? 'file' : 'files'}` : 'No open work'));
    title.onclick = () => this.choose(only === lane.id ? undefined : lane.id);
    box.append(title, make('div', 'when', `Last commit ${ago(now - lane.head.at)} ago: ${lane.head.subject}`));
    if (only !== undefined && only !== lane.id) return box;
    const old = lane.files.filter((f) => now - f.at > STALE);
    const open = this.unfolded.has(lane.id);
    const listed = open ? lane.files : lane.files.filter((f) => !old.includes(f));
    const groups = [
      ['Uncommitted', listed.filter((f) => !f.committed)],
      ['Committed, not on the main branch', listed.filter((f) => f.committed)],
    ] as const;
    for (const [name, files] of groups) {
      if (!files.length) continue;
      box.append(make('p', 'group', name));
      box.append(...files.slice(0, MOST).map((file) => this.file(file, now)));
      if (files.length > MOST) box.append(make('div', 'when', `${files.length - MOST} more files`));
    }
    if (old.length) {
      const words = `${old.length} ${old.length === 1 ? 'file' : 'files'} untouched for over a day`;
      const fold = make('button', 'fold', open ? 'Hide old files' : words) as HTMLButtonElement;
      fold.type = 'button';
      fold.setAttribute('aria-expanded', String(open));
      fold.onclick = () => {
        if (!this.unfolded.delete(lane.id)) this.unfolded.add(lane.id);
        this.draw(this.last!);
      };
      box.append(fold);
    }
    return box;
  }

  private file(file: LiveFile, now: number, lane?: string): HTMLElement {
    const { path, added, removed, at, items, status } = file;
    const row = make('button', `file${now - at < RECENT && !file.committed ? ' fresh' : ''}${status === 'D' ? ' gone' : ''}`) as HTMLButtonElement;
    row.type = 'button';
    row.disabled = !items.length;
    row.title = items.length ? path : `${path} (not on the map)`;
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
    head.append(make('h2', '', displayName(item?.id ?? domain?.id ?? key)), shut, make('p', '', about.filter(Boolean).join(' · ')));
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
