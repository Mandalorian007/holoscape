import './page.css';
import { renamesBetween, stateAt, type About, type Replay, type ReplayState } from '../../replay/index.ts';
import { boxesOf, dayOf, filmOf, frameAt, pictureOf, type Film } from '../../replay/film.ts';
import { livePictures, playback, type Live, type Moment } from '../../live/index.ts';
import { STALE } from '../../live/picture.ts';
import { shortName } from '../../atlas/names.ts';
import type { Atlas } from '../../atlas/types.ts';
import { mount } from '../../view/index.ts';
import { mapBar } from '../map/bar.ts';
import { layerButtons, layersIn, layersKept, type Layers } from '../map/layers.ts';
import { drawLegend } from '../map/legend.ts';
import { Details, pastOf } from './details.ts';
import { notesAt, notesDuring } from './edits.ts';
import { offerVideo } from './save.ts';
import { Timeline } from './timeline.ts';
import { BUILD, READ } from './timing.ts';
import { ago, Work } from './work.ts';

/** Below this width there is room for the names of fewer edited files. */
const NARROW = 760;
/** Pixels kept free above the map for the names of edited files. */
const NOTES = 44;

/** Seconds between two edits when they are played, and for all of them together when many wait. */
const PACE = { most: 1.1, least: 0.3, all: 14 };
/** Milliseconds an edit that was just played stands out. */
const JUST = 5000;

const find = <T extends Element>(selector: string) => document.querySelector(selector) as T;
const query = new URLSearchParams(location.search);
const repo = query.get('repo');
const portrait = matchMedia('(orientation: portrait)');

/** Each replay is laid out twice: for a screen that is wide, and for one that is taller than wide. */
async function load(shape: 'wide' | 'tall'): Promise<Film> {
  const response = await fetch(repo ? `replays/${encodeURIComponent(repo)}/${shape}.json` : 'replay.json');
  if (!response.ok) throw new Error(`${response.status}`);
  const replay = (await response.json()) as Replay;
  if (replay.version !== 1 || !replay.steps.length) throw new Error('nothing to play');
  return filmOf(replay);
}
const loadForScreen = () => load(portrait.matches ? 'tall' : 'wide');

/** What the library knows of this repo. A replay also plays without a library around it. */
async function entryOf(name: string): Promise<Partial<About> & { live?: true }> {
  try {
    const response = await fetch('replays.json');
    const all = response.ok ? ((await response.json()) as (About & { name: string; live?: true })[]) : [];
    return all.find((a) => a.name === name) ?? {};
  } catch {
    return {};
  }
}

function start(first: Film | undefined, title: string, canLive: boolean, wanted: Layers): void {
  let layers = wanted;
  const picture = find<HTMLElement>('#picture');
  const panel = find<HTMLElement>('#details');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const view = mount(picture, { onSelect: pick });
  const timeline = new Timeline({
    onShow: show,
    onPlay() {
      // At rest the words belong to the step on show, also when they were still waiting for their turn.
      if (!timeline.playing && shown.layer === 'history' && !isNow()) tell(shown.step, true);
      note();
    },
  });

  /** What is on the map. The view only hears of it when one of these changes. */
  let shown = { layer: '' as '' | 'history' | 'live', step: -2, over: false };
  let picked: string | null = null;
  let state: ReplayState | null = null;

  /** Lights what was picked. The camera keeps showing everything, in the room the details leave. */
  function pick(key: string | null): void {
    picked = key;
    show(false);
  }

  /** The timeline ends in the present. Without one, it is always now. */
  const isNow = () => layers.live && (!layers.history || !timeline.film || timeline.over);

  function show(jump: boolean): void {
    const now = isNow();
    // The film of the past runs on into the work of today.
    if (now && shown.layer === 'history' && film.live && !film.waiting && !jump && !calm.matches) {
      film.rewind();
      live = film.live;
      play();
    }
    document.body.classList.toggle('now', now);
    find('#now').setAttribute('aria-pressed', String(now));
    if (now && live) showLive(jump);
    else if (timeline.film && layers.history) showHistory(timeline.film, jump);
    if (now) tellNow();
    timeline.draw();
  }

  // ---- History
  const details = new Details(panel, () => view.select(null));

  function showHistory(film: Film, jump: boolean): void {
    const { step } = timeline;
    const over = timeline.over;
    const was = shown;
    if (was.layer !== 'history') details.forget();
    const steps = jump || was.layer !== 'history' ? step : was.step;
    const renamed = renamesBetween(film.replay, steps, step);
    if (picked && renamed) picked = nowCalled(renamed, picked);
    // Set first: the view may answer by dropping its selection, which ends up here again.
    shown = { layer: 'history', step, over };
    if (step !== was.step || over !== was.over || was.layer !== 'history') {
      if (state?.step !== step) state = stateAt(film.replay, step);
      view.update({ ...pictureOf(film, state, over, steps), frame: frameAt(film, step), jump, speed: BUILD * timeline.speed });
    }
    // Playback can pass several steps in one frame. None of their announcements is lost.
    if (jump || step !== was.step) announce(film, jump ? step : was.step + 1, step, jump);
    note();
    details.draw(film.replay, picked, state);
    if (!isNow()) tell(step, jump);
  }

  // ---- Live
  /** The work as far as it has been played. */
  let live: Live | undefined;
  const film = playback();
  /** How far the clock of the machine with the repo is ahead of this one. */
  let ahead = 0;
  let connected = false;
  let trouble = '';
  let drawn = '';
  let pictures = livePictures({ shape: innerWidth / innerHeight });
  let order: string | undefined;
  const work = new Work(panel, view.select);

  /** When each part was last played, by this machine's clock. */
  const just = new Map<string, number>();
  let last: { moment: Moment; at: number } | undefined;
  let turn = 0;

  /** Lets what waits happen one by one. In the past, or out of sight, it waits until someone looks. */
  function play(): void {
    if (turn || !film.waiting || !isNow() || document.hidden) return;
    if (calm.matches) {
      while (film.next());
      live = film.live;
      return show(false);
    }
    const wait = Math.min(PACE.most, Math.max(PACE.least, PACE.all / film.waiting));
    turn = window.setTimeout(() => {
      turn = 0;
      if (!isNow() || document.hidden) return;
      const moment = film.next();
      live = film.live;
      if (moment) {
        last = { moment, at: Date.now() };
        for (const item of moment.items) just.set(item, last.at);
        if (moment.commit) flash(caption, `Committed: ${moment.commit}`, READ.caption, true);
      }
      show(false);
      if (moment) view.pulse(moment.items);
      play();
    }, wait * 1000);
  }
  document.addEventListener('visibilitychange', play);

  function rewind(): void {
    clearTimeout(turn);
    turn = 0;
    last = undefined;
    just.clear();
    film.rewind();
    live = film.live;
    show(false);
    play();
  }

  function showLive(jump: boolean): void {
    if (!live) return;
    const narrow = picture.clientWidth < NARROW;
    const now = Date.now() + ahead;
    const { update, notes } = pictures(live, now, undefined, narrow ? 2 : 5);
    const activity = new Map(update.activity);
    const working = new Set(update.working);
    for (const [item, at] of just) {
      const left = 1 - (Date.now() - at) / JUST;
      if (left <= 0) just.delete(item);
      else {
        activity.set(item, Math.max(activity.get(item) ?? 0, Math.round(left * 20) / 20));
        working.add(item);
      }
    }
    Object.assign(update, { activity, working });
    for (const note of notes) if (just.has(note.item)) note.opacity = 1;
    const { renamed, ...rest } = update;
    const was = shown.layer;
    if (was !== 'live') work.forget();
    shown = { layer: 'live', step: -2, over: true };
    // New names only mean something to a map that still has the old ones.
    const follows = was === 'live' && renamed;
    if (follows && picked) picked = nowCalled(renamed, picked);
    if (order !== undefined && live.places && live.places.id !== order && was === 'live') flash(caption, 'Map put in order', READ.caption, true);
    order = live.places?.id;
    const signature = JSON.stringify([[...activity], [...working], live.atlas, live.lines, live.planned, order]);
    if (signature !== drawn || was !== 'live') {
      drawn = signature;
      view.update({ ...rest, ...(follows && { renamed }), frame: boxesOf(update.scene), jump: jump || !was });
    }
    // On a phone the names of the parts need the room.
    view.note(narrow ? notes.map(({ by: _, ...note }) => note) : notes);
    work.draw({ live, now, picked, past });
    find<HTMLElement>('#again').hidden = !live.lanes.some((l) => l.files.some((f) => !f.committed && now - f.at < STALE));
    explain();
  }

  let pastShown: { film: Film; items: string; nodes: HTMLElement[] } | undefined;
  /** What was done before to the parts that were picked, when history is on too. */
  function past(items: ReadonlySet<string>): HTMLElement[] {
    const { film } = timeline;
    if (!film || !layers.history) return [];
    const names = [...items].join();
    if (pastShown?.film !== film || pastShown.items !== names) pastShown = { film, items: names, nodes: pastOf(film.replay, items) };
    return pastShown.nodes;
  }

  function tellNow(): void {
    const status = find<HTMLElement>('#state');
    const say = trouble ? 'Trouble' : connected ? 'Live' : live ? 'Reconnecting' : 'Connecting';
    if (status.textContent !== say) status.textContent = say;
    status.classList.toggle('on', connected && !trouble);
    let words = trouble;
    if (!words && live) {
      const now = Date.now() + ahead;
      const playing = last && (film.waiting || Date.now() - last.at < JUST) ? last.moment : undefined;
      const latest = live.lanes.flatMap((lane) => lane.files.map((file) => ({ lane, file }))).sort((a, b) => b.file.at - a.file.at)[0];
      const quiet = latest && now - latest.file.at > STALE ? 'Quiet. ' : '';
      const at = live.lanes.filter((l) => l.files.some((f) => !f.committed && now - f.at < STALE)).length;
      const where = at > 1 ? ` · ${at} worktrees at work` : '';
      if (playing?.file) {
        const { path, added, removed, status } = playing.file;
        const what = { A: 'New', D: 'Deleted', R: 'Moved', M: 'Edited' }[status];
        words = `${what}: ${shortName(path)}${added ? ` +${added}` : ''}${removed ? ` −${removed}` : ''} on ${playing.lane.name}`;
      } else if (playing) words = `Committed on ${playing.lane.name}: ${playing.commit}`;
      else words = latest ? `${quiet}${latest.file.path} changed ${ago(now - latest.file.at)} ago on ${latest.lane.name}${where}` : film.waiting ? 'Open work' : 'No open work: everything is committed on the main branch.';
    }
    if (subject.textContent !== words) subject.textContent = words;
    if (timeline.film) scrubber.setAttribute('aria-valuenow', String(timeline.film.replay.steps.length - 1));
    scrubber.setAttribute('aria-valuetext', 'Now');
  }

  let feed: EventSource | undefined;
  function connect(): void {
    if (feed || !repo) return;
    feed = new EventSource(`live/${encodeURIComponent(repo)}`);
    const hear = <T>(event: string, then: (what: T) => void) => feed!.addEventListener(event, ({ data }) => then(JSON.parse(data as string) as T));
    hear<Partial<About>>('hello', ({ steps }) => {
      connected = true;
      // The replay went on while nobody listened.
      if (timeline.film && steps && steps !== timeline.film.replay.steps.length) void refresh();
      show(false);
    });
    hear<Live>('live', (next) => {
      film.take(next);
      live = film.live;
      ahead = next.now - Date.now();
      trouble = '';
      show(false);
      play();
    });
    hear<string>('trouble', (words) => {
      trouble = words;
      show(false);
    });
    hear('history', () => void refresh());
    feed.onerror = () => {
      connected = false;
      if (feed?.readyState === EventSource.CLOSED) trouble = 'This repo cannot be watched. Is it still where it was when you added it?';
      show(false);
    };
  }
  function disconnect(): void {
    feed?.close();
    feed = undefined;
    live = undefined;
    connected = false;
    trouble = '';
  }
  // Work cools down and ages on its own.
  setInterval(() => isNow() && (show(false), play()), 1000);

  // ---- Both
  let asked = 0;
  /** Fetches the replay, for the first time or because there is a newer one. What is on show stays on show. */
  async function refresh(): Promise<void> {
    if (!layers.history) {
      // Fetched again when history comes back on.
      timeline.film = undefined;
      return;
    }
    const mine = ++asked;
    try {
      const film = await loadForScreen();
      if (mine === asked) take(film);
    } catch (error) {
      console.error(error);
      if (mine === asked && !timeline.film && !isNow()) flash(caption, 'The history could not be loaded.', READ.caption, true);
    }
  }

  function take(film: Film): void {
    const fresh = !timeline.film;
    timeline.load(film);
    if (fresh) timeline.time = layers.live || calm.matches ? film.pace.seconds : 0;
    state = null;
    if (shown.layer === 'history') shown = { layer: 'history', step: -2, over: false };
    show(true);
    explain();
    if (fresh) timeline.play(!layers.live && !calm.matches);
  }

  function setLayers(next: Layers): void {
    const wasNow = isNow();
    layers = next;
    document.body.classList.toggle('history', layers.history);
    timeline.active = layers.history;
    timeline.leadsToNow = layers.live;
    find<HTMLElement>('#now').hidden = !layers.live;
    timeline.play(timeline.playing && layers.history);
    // When it comes back, history is there up to now, not at some moment of long ago.
    if (!layers.history && timeline.film) timeline.time = timeline.film.pace.seconds;
    if (layers.live) connect();
    else disconnect();
    // Whoever switches Live on wants to see it.
    if (layers.live && !wasNow && timeline.film) timeline.end();
    if (layers.history && !timeline.film) void refresh();
    show(false);
    explain();
  }

  let explained = '';
  /** The legend covers every kind on show at any time, so that it keeps its size while the film runs. */
  function explain(): void {
    const { replay } = (layers.history && timeline.film) || {};
    // A growing map uses kinds that may be gone by the end.
    const maps: Atlas[] = [...(replay ? (replay.frames?.map((f) => f.atlas) ?? [replay.atlas]) : []), ...(live ? [live.atlas] : [])];
    const atlas: Atlas = { domains: maps.flatMap((m) => m.domains), outside: maps.flatMap((m) => m.outside), links: maps.flatMap((m) => m.links) };
    const extra = live?.planned.length ? ['Only an outline: planned, no code yet.'] : [];
    const kinds = JSON.stringify([[...new Set([...atlas.domains.flatMap((d) => d.items), ...atlas.outside].map((i) => i.kind))].sort(), atlas.links.some((l) => l.type === 'event'), extra]);
    if (kinds === explained) return;
    explained = kinds;
    drawLegend(find('#legend'), { atlas }, extra);
  }

  function note(): void {
    const { film, time, speed, playing } = timeline;
    if (!film || shown.layer !== 'history') return;
    const most = picture.clientWidth < NARROW ? 2 : 5;
    view.note(playing ? notesDuring(film.replay, film.pace, time, speed, most) : shown.over ? [] : notesAt(film.replay, shown.step, most));
  }

  // ---- The words
  const date = find<HTMLTimeElement>('time');
  const subject = find<HTMLElement>('#subject');
  const caption = find<HTMLElement>('#caption');
  const later = find<HTMLElement>('#later');
  const scrubber = find<HTMLElement>('#scrubber');
  let subjectUntil = 0;
  const hiding = new Map<HTMLElement, number>();

  function flash(element: HTMLElement, text: string | undefined, hold: number, now: boolean): void {
    if (!text && !now) return;
    clearTimeout(hiding.get(element));
    element.classList.toggle('off', !text);
    if (!text) return;
    element.textContent = text;
    hiding.set(element, window.setTimeout(() => element.classList.add('off'), hold * 1000));
  }

  /** Shows the last caption and the last long pause between two steps. A jump also clears what was up. */
  function announce(film: Film, from: number, to: number, jump: boolean): void {
    const last = (at: (step: number) => string | undefined) => {
      for (let i = to; i >= Math.max(0, from); i--) if (at(i)) return at(i);
      return undefined;
    };
    flash(caption, last((i) => film.marks.find((m) => m.step === i)?.caption), READ.caption, jump);
    flash(later, last((i) => film.gaps.get(i)), READ.later, jump);
  }

  function tell(step: number, jump: boolean): void {
    if (!timeline.film) return;
    const { date: iso, subject: words } = timeline.film.replay.steps[Math.max(0, step)]!;
    const day = dayOf(iso);
    if (date.textContent !== day) date.textContent = day;
    const now = performance.now();
    if (subject.textContent !== words && (jump || !timeline.playing || now >= subjectUntil)) {
      subject.textContent = words;
      subjectUntil = now + READ.subject * 1000;
    }
    scrubber.setAttribute('aria-valuenow', String(step));
    scrubber.setAttribute('aria-valuetext', `${day}: ${words}`);
  }

  // ---- The controls
  mapBar(view, NOTES);
  find<HTMLElement>('#layers').hidden = !canLive;
  layerButtons(find('#layers'), layers, setLayers);
  find<HTMLElement>('#now').onclick = () => timeline.end();
  find<HTMLElement>('#again').onclick = () => {
    timeline.end();
    rewind();
  };
  // A video is always wide, whatever screen it is made on.
  offerVideo(async () => (portrait.matches && repo) || !timeline.film ? load('wide') : timeline.film, {
    button: find('#save'),
    panel: find('#saving'),
    legend: find('#legend'),
    title,
    speed: () => timeline.speed,
    onStart: () => timeline.play(false),
  });
  portrait.addEventListener('change', () => {
    if (!repo) return;
    pictures = livePictures({ shape: innerWidth / innerHeight });
    if (isNow() && live) shown = { layer: '', step: -2, over: false };
    void refresh();
    show(true);
  });

  if (first) take(first);
  setLayers(layers);
}

/** What a part or domain is called now that the map was put in order. */
const nowCalled = (renamed: Readonly<Record<string, string>>, before: string): string | null => Object.keys(renamed).find((now) => renamed[now] === before) ?? null;

try {
  const { title = repo ?? '', live = false } = repo ? await entryOf(repo) : {};
  document.title = title ? `${title} · Holoscape` : 'Holoscape';
  find('#home span').textContent = title || 'Holoscape';
  const chosen = query.has('layers') ? layersIn(query.get('layers')) : layersKept();
  const layers = live ? chosen : { history: true, live: false };
  start(layers.history ? await loadForScreen() : undefined, title, live, layers);
} catch (error) {
  console.error(error);
  const trouble = document.createElement('p');
  trouble.id = 'trouble';
  trouble.textContent = 'This replay could not be loaded.';
  find('main').replaceWith(trouble);
  find('footer').remove();
}
