import type { ItemKind } from '../../atlas/types.ts';
import type { Atlas } from '../../atlas/types.ts';
import { kindPictures } from '../../view/index.ts';

export const KINDS: Record<ItemKind, { name: string; about: string }> = {
  page: { name: 'Page', about: 'a screen people see' },
  api: { name: 'API', about: 'answers requests' },
  db: { name: 'Database', about: 'stored data' },
  cache: { name: 'Cache', about: 'quick copies of data' },
  auth: { name: 'Sign-in', about: 'who gets in' },
  rules: { name: 'Rules', about: 'the logic' },
  engine: { name: 'Engine', about: 'runs all the time' },
  asset: { name: 'Content', about: 'art, sound, words, levels' },
  tool: { name: 'Tool', about: 'run by hand or in checks' },
  live: { name: 'Live', about: 'an open connection' },
  job: { name: 'Job', about: 'work in the background' },
  outside: { name: 'Outside', about: 'someone else’s service' },
  unknown: { name: 'Other', about: 'no kind given' },
};
const SIZE = 26;

/** Explains the shapes this map uses, and what height, light and lines mean. */
export function drawLegend(element: HTMLElement, { atlas }: { atlas: Atlas }, extra: string[] = []): void {
  const used = new Set<ItemKind>([...atlas.domains.flatMap((d) => d.items), ...atlas.outside].map((i) => i.kind));
  const kinds = (Object.keys(KINDS) as ItemKind[]).filter((kind) => used.has(kind));
  const pictures = kindPictures(kinds, SIZE);
  const list = document.createElement('ul');
  const more = document.createElement('p');
  const meanings = ['Taller: more code.', 'Moving: being worked on. Glowing: not committed yet.', 'A line takes the color of what it uses.']
    .concat(atlas.links.some((l) => l.type === 'event') ? ['Dashed: an event.'] : [], extra)
    .join(' ');
  for (const kind of kinds) {
    const { name, about } = KINDS[kind];
    const entry = document.createElement('li');
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.title = `${name}: ${about}`;
    const picture = new Image(SIZE, SIZE);
    picture.src = pictures.get(kind)!;
    picture.alt = '';
    chip.append(picture, name);
    // Pointing at a kind explains it on the line below, so the names alone can stay on one row.
    const explain = () => {
      // The line keeps its height, or the map would move to make room.
      if (more.textContent === meanings) more.style.minHeight = `${more.offsetHeight}px`;
      more.textContent = `${name}: ${about}.`;
    };
    const back = () => {
      more.style.minHeight = '';
      more.textContent = meanings;
    };
    chip.addEventListener('pointerenter', explain);
    chip.addEventListener('focus', explain);
    chip.addEventListener('click', explain);
    chip.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && back());
    chip.addEventListener('blur', back);
    entry.append(chip);
    list.append(entry);
  }
  more.textContent = meanings;
  element.replaceChildren(list, more);
}
