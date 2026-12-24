import './page.css';
import { stateAt, type About, type Replay } from '../replay/index.ts';
import { dayOf, filmOf, pictureOf } from '../player/film.ts';
import { mount } from '../view/index.ts';

type Entry = About & { name: string; version: number };

const WIDTH = 640;
const HEIGHT = 360;

const make = (tag: string, className: string, text = ''): HTMLElement => {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
};

/** The finished map, drawn once. Browsers allow only a few live 3D pictures, so the view goes as soon as it is copied. */
async function draw(poster: HTMLElement, entry: Entry): Promise<void> {
  const response = await fetch(`replays/${encodeURIComponent(entry.name)}/wide.json`);
  if (!response.ok) throw new Error(`${response.status}`);
  const replay = (await response.json()) as Replay;
  const set = document.createElement('div');
  set.style.cssText = `position:fixed;left:-${WIDTH * 2}px;top:0;width:${WIDTH}px;height:${HEIGHT}px;contain:strict`;
  set.inert = true;
  document.body.append(set);
  const view = mount(set, { ratio: 2 });
  try {
    view.update({ ...pictureOf(filmOf(replay), stateAt(replay, replay.steps.length - 1), true), jump: true });
    const { canvas } = await view.advance(1 / 30);
    const copy = document.createElement('canvas');
    Object.assign(copy, { width: canvas.width, height: canvas.height });
    copy.getContext('2d')!.drawImage(canvas, 0, 0);
    poster.replaceChildren(copy);
  } finally {
    view.dispose();
    set.remove();
  }
}

try {
  const response = await fetch('replays.json');
  if (!response.ok) throw new Error(`${response.status}`);
  const entries = ((await response.json()) as Entry[]).sort((a, b) => Date.parse(b.to) - Date.parse(a.to));
  const posters = entries.map((entry) => {
    const link = document.createElement('a');
    link.href = `player.html?repo=${encodeURIComponent(entry.name)}`;
    const poster = make('div', 'poster');
    const words = make('div', 'words');
    words.append(
      make('h2', '', entry.title),
      make('p', '', entry.about),
      make('p', 'facts', `${dayOf(entry.from)} to ${dayOf(entry.to)} · ${entry.steps.toLocaleString('en')}\u00a0steps · ${entry.domains}\u00a0domains`),
    );
    link.append(poster, words);
    const item = document.createElement('li');
    item.append(link);
    document.querySelector('#library')!.append(item);
    return { poster, entry };
  });
  if (!entries.length) tell('No replays yet. Add a repo with: node scripts/holoscape.ts <repo>');
  // One after another: each needs the graphics card to itself for a moment.
  for (const { poster, entry } of posters) await draw(poster, entry).catch(console.error);
} catch (error) {
  console.error(error);
  tell('The list of replays could not be loaded.');
}

function tell(words: string): void {
  const trouble = document.querySelector<HTMLElement>('#trouble')!;
  trouble.textContent = words;
  trouble.hidden = false;
}
