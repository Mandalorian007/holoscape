import type { Item } from '../../atlas/types.ts';
import type { Replay, ReplayState } from '../../replay/index.ts';
import { displayName } from '../../atlas/names.ts';
import { KINDS } from '../map/legend.ts';
import { editsOf, type Edit } from './edits.ts';
import { dayOf } from '../../replay/film.ts';

/** Edits listed at once. */
const MOST = 40;

export const make = (tag: string, className: string, text = ''): HTMLElement => {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
};

/** Edits as a list, the latest first. `several` names the part each one was in. */
function listOf(replay: Replay, edits: Edit[], several: boolean, now?: number): HTMLElement {
  const list = make('ol', '');
  for (const { step, item: of, files } of edits.slice(0, MOST)) {
    const { date, subject } = replay.steps[step]!;
    const entry = make('li', step === now ? 'now' : '');
    entry.append(make('div', 'when', several ? `${dayOf(date)} · ${nameOf(of)}` : dayOf(date)), make('div', 'why', subject));
    for (const [path, added, removed] of files.slice(0, 5)) {
      const row = make('div', 'file');
      const name = make('span', 'path');
      const cut = path.lastIndexOf('/') + 1;
      name.title = path;
      name.append(make('span', 'folder', path.slice(0, cut)), make('span', 'name', path.slice(cut)));
      row.append(name, make('span', 'added', added ? `+${added}` : ''), make('span', 'removed', removed ? `−${removed}` : ''));
      entry.append(row);
    }
    if (files.length > 5) entry.append(make('div', 'when', `${files.length - 5} more files`));
    list.append(entry);
  }
  if (edits.length > MOST) list.append(make('li', 'when', `${edits.length - MOST} earlier edits`));
  return list;
}

const nameOf = (key: string) => displayName(key.slice(key.indexOf('.') + 1));

/** What was done to these parts in all of history, to go below the open work in them. */
export function pastOf(replay: Replay, items: ReadonlySet<string>): HTMLElement[] {
  const edits = editsOf(replay, items, replay.steps.length - 1);
  return edits.length ? [make('p', 'group', 'Before that'), listOf(replay, edits, items.size > 1)] : [];
}

/** What the picked domain or item is, and which of its files were edited up to the step on show. */
export class Details {
  /** Undefined when something else was in its place. */
  private shown: string | undefined;

  constructor(private readonly element: HTMLElement, private readonly close: () => void) {}

  /** Draws all of it the next time. */
  forget(): void {
    this.shown = undefined;
  }

  draw(replay: Replay, key: string | null, state: ReplayState | null): void {
    const signature = key && state ? `${key} ${state.step}` : '';
    if (signature === this.shown) return;
    const sameKey = this.shown?.split(' ')[0] === key;
    this.shown = signature;
    this.element.hidden = !signature;
    if (!key || !state) return;

    const { atlas, scene } = state;
    const domain = atlas.domains.find((d) => d.id === scene.islands.find((i) => i.id === key)?.domain);
    const item: Item | undefined = [...atlas.domains.flatMap((d) => d.items), ...atlas.outside].find((i) => i.key === key);
    const items = new Set(domain ? domain.items.map((i) => i.key) : [key]);
    const lines = [...items].reduce((sum, k) => sum + (state.items.get(k)?.lines ?? 0), 0);
    const edits = editsOf(replay, items, state.step);

    const head = make('header', '');
    const about = item && !domain ? [item.kind === 'outside' ? '' : displayName(key.split('.')[0]!), KINDS[item.kind].name] : ['Domain'];
    if (lines > 0) about.push(`${lines.toLocaleString('en')} lines`);
    const shut = make('button', 'close', '×') as HTMLButtonElement;
    shut.type = 'button';
    shut.setAttribute('aria-label', 'Close details');
    shut.onclick = this.close;
    head.append(make('h2', '', domain ? displayName(domain.id) : nameOf(key)), shut, make('p', '', about.filter(Boolean).join(' · ')));

    const nothing = item?.kind === 'outside' ? 'An outside service. It has no files here.' : 'No edits yet.';
    const top = sameKey ? this.element.scrollTop : 0;
    this.element.replaceChildren(head, edits.length ? listOf(replay, edits, !!domain, state.step) : make('p', 'when', nothing));
    this.element.scrollTop = top;
  }
}
