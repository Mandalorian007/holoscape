import './page.css';
import type { Lock } from '../../layout/index.ts';
import { livePictures, type Live } from '../../live/index.ts';
import { STALE } from '../../live/picture.ts';
import { mount } from '../../view/index.ts';
import { drawLegend } from '../player/legend.ts';
import { ago, Work } from './work.ts';

const NARROW = 760;
/** Pixels kept free above the map for the names of files. */
const NOTES = 44;
/** Seconds the legend stays open by itself. A large map needs its corner. */
const LEGEND = 15;

const find = <T extends Element>(selector: string) => document.querySelector(selector) as T;
const repo = new URLSearchParams(location.search).get('repo') ?? '';
const picture = find<HTMLElement>('#picture');
const details = find<HTMLElement>('#details');
const legend = find<HTMLDetailsElement>('#legend');
const state = find<HTMLElement>('#state');
const subject = find<HTMLElement>('#subject');

const view = mount(picture, {
  onSelect(key) {
    picked = key;
    show();
  },
});
const work = new Work(details, view.select, (lane) => {
  only = lane;
  show();
});

let pictures: ReturnType<typeof livePictures> | undefined;
let live: Live | undefined;
/** How far the clock of the machine with the repo is ahead of this one. */
let ahead = 0;
let picked: string | null = null;
let only: string | undefined;
let connected = false;
let trouble = '';
let drawn = '';
let explained = '';

function show(jump = false): void {
  state.className = connected && !trouble ? 'on' : '';
  state.textContent = trouble ? 'Trouble' : connected ? 'Live' : live ? 'Reconnecting' : 'Connecting';
  if (!live || !pictures) {
    subject.textContent = trouble;
    return;
  }
  if (only !== undefined && !live.lanes.some((l) => l.id === only)) only = undefined;
  const now = Date.now() + ahead;
  const { update, notes } = pictures(live, now, only, picture.clientWidth < NARROW ? 2 : 5);
  const home = picked && (update.scene.items.find((i) => i.key === picked)?.island ?? picked);
  const near = update.scene.islands.find((i) => i.id === home);
  const signature = JSON.stringify([[...update.activity!], live.atlas, live.lines, live.planned, near?.id]);
  if (signature !== drawn) {
    drawn = signature;
    view.update({ ...update, ...(near && { frame: [near] }), jump });
  }
  // On a phone the names of the parts need the room.
  view.note(picture.clientWidth < NARROW ? notes.map(({ by: _, ...note }) => note) : notes);
  work.draw({ live, now, picked, only });

  const latest = live.lanes.flatMap((lane) => lane.files.map((file) => ({ lane, file }))).sort((a, b) => b.file.at - a.file.at)[0];
  const quiet = latest && now - latest.file.at > STALE ? 'Quiet. ' : '';
  const words = latest ? `${quiet}${latest.file.path} changed ${ago(now - latest.file.at)} ago on ${latest.lane.name}` : 'No open work: everything is committed on the main branch.';
  subject.textContent = trouble || words;
  const kinds = JSON.stringify(live.atlas);
  if (kinds !== explained) {
    explained = kinds;
    drawLegend(find('#legend div'), live, live.planned.length ? ['Only an outline: planned, no code yet.'] : []);
  }
}

function cover(): void {
  const corner = { w: legend.offsetLeft + legend.offsetWidth, h: legend.offsetTop + legend.offsetHeight };
  if (picture.clientWidth < NARROW) view.cover({ top: NOTES + find<HTMLElement>('#legend summary').offsetHeight, right: 0, bottom: details.offsetHeight, corner });
  else view.cover({ top: NOTES, right: details.offsetWidth, bottom: 0, corner });
}

legend.open = innerWidth >= NARROW && innerHeight >= 600;
const folding = setTimeout(() => (legend.open = false), LEGEND * 1000);
find<HTMLElement>('#legend summary').addEventListener('click', () => clearTimeout(folding));
const covering = new ResizeObserver(cover);
for (const part of [picture, legend, details]) covering.observe(part);

find<HTMLAnchorElement>('#replay').href = `player.html?repo=${encodeURIComponent(repo)}`;
const feed = new EventSource(`live/${encodeURIComponent(repo)}`);
feed.addEventListener('hello', ({ data }) => {
  const { title, locks } = JSON.parse(data) as { title: string; locks: { wide: Lock; tall: Lock } };
  find('#home span').textContent = title;
  document.title = `${title}, live · Holoscape`;
  // After a break the map stays as it is on this screen.
  pictures ??= livePictures({ lock: innerHeight > innerWidth ? locks.tall : locks.wide });
  connected = true;
  show();
});
feed.addEventListener('live', ({ data }) => {
  const first = !live;
  live = JSON.parse(data) as Live;
  ahead = live.now - Date.now();
  trouble = '';
  show(first);
});
feed.addEventListener('trouble', ({ data }) => {
  trouble = JSON.parse(data) as string;
  show();
});
feed.onerror = () => {
  connected = false;
  if (feed.readyState === EventSource.CLOSED) trouble = 'This repo cannot be watched. Is it still where it was when you added it?';
  show();
};
// Work cools down and ages on its own.
setInterval(() => show(), 1000);
