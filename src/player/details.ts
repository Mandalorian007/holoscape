import type { Item } from '../atlas/types.ts';
import type { Replay, ReplayState } from '../replay/index.ts';
import { displayName } from '../view/names.ts';
import { KINDS } from './legend.ts';
import { editsOf } from './edits.ts';

/** Edits listed at once. */
const MOST = 40;

const make = (tag: string, className: string, text = ''): HTMLElement => {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
};

const day = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
};

/** What the picked domain or item is, and which of its files were edited up to the step on show. */
export class Details {
  private shown = '';

  constructor(private readonly element: HTMLElement, private readonly replay: Replay, private readonly close: () => void) {}

  draw(key: string | null, state: ReplayState | null): void {
    const signature = key && state ? `${key} ${state.step}` : '';
    if (signature === this.shown) return;
    const sameKey = this.shown.split(' ')[0] === key;
    this.shown = signature;
    this.element.hidden = !signature;
    if (!key || !state) return;

    const { atlas, scene } = this.replay;
    const domain = atlas.domains.find((d) => d.id === scene.islands.find((i) => i.id === key)?.domain);
    const item: Item | undefined = [...atlas.domains.flatMap((d) => d.items), ...atlas.outside].find((i) => i.key === key);
    const items = new Set(domain ? domain.items.map((i) => i.key) : [key]);
    const lines = [...items].reduce((sum, k) => sum + (state.items.get(k)?.lines ?? 0), 0);
    const edits = editsOf(this.replay, items, state.step);
    const part = (k: string) => displayName(k.slice(k.indexOf('.') + 1));

    const head = make('header', '');
    const about = item && !domain ? [item.kind === 'outside' ? '' : displayName(key.split('.')[0]!), KINDS[item.kind].name] : ['Domain'];
    if (lines > 0) about.push(`${lines.toLocaleString('en')} lines`);
    const shut = make('button', 'close', '×') as HTMLButtonElement;
    shut.type = 'button';
    shut.setAttribute('aria-label', 'Close details');
    shut.onclick = this.close;
    head.append(make('h2', '', domain ? displayName(domain.id) : part(key)), shut, make('p', '', about.filter(Boolean).join(' · ')));

    const list = make('ol', '');
    for (const { step, item: of, files } of edits.slice(0, MOST)) {
      const { date, subject } = this.replay.steps[step]!;
      const entry = make('li', step === state.step ? 'now' : '');
      entry.append(make('div', 'when', domain ? `${day(date)} · ${part(of)}` : day(date)), make('div', 'why', subject));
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
    const nothing = item?.kind === 'outside' ? 'An outside service. It has no files here.' : 'No edits yet.';
    const top = sameKey ? this.element.scrollTop : 0;
    this.element.replaceChildren(head, edits.length ? list : make('p', 'when', nothing));
    this.element.scrollTop = top;
  }
}
