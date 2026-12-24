import './page.css';
import { renamesBetween, stateAt, stepAt, type About, type Replay, type ReplayState } from '../../replay/index.ts';
import { filmTheme as theme, mount } from '../../view/index.ts';
import { Chart } from './chart.ts';
import { Details } from './details.ts';
import { notesAt, notesDuring } from './edits.ts';
import { dayOf, filmOf, frameAt, pictureOf, revealAt, type Mark } from '../../replay/film.ts';
import { drawLegend } from './legend.ts';
import { offerVideo } from './save.ts';
import { BUILD, LEGEND, NOTES, READ } from './timing.ts';

const SPEEDS = [0.5, 1, 2, 4];
/** Below this width the details lie over the bottom of the picture and the legend starts closed. */
const NARROW = 760;
const THUMB = 44;
const ICONS = {
  play: 'M7 4v16l13-8z',
  pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  again: 'M12 5V1L6 6l6 5V7a5.5 5.5 0 1 1-5.5 5.5h-2A7.5 7.5 0 1 0 12 5z',
};

const find = <T extends Element>(selector: string) => document.querySelector(selector) as T;

function start(replay: Replay, tall: boolean): void {
  const film = filmOf(replay);
  const { starts, seconds } = film.pace;
  const { steps } = replay;
  const picture = find<HTMLElement>('#picture');
  const view = mount(picture, { onSelect: pick });
  const chart = new Chart(find('#chart'), film);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  const key = find<HTMLDetailsElement>('#legend');
  const roomy = innerWidth >= NARROW && innerHeight >= 600;
  /** Set once the viewer opens or closes the legend. Until then it folds away by itself when the map needs its corner. */
  let kept = false;

  let time = 0;
  let playing = false;
  let speed = 1;
  /** Whether this showing went through the opening. After a jump into the middle the camera takes in everything. */
  let opening = true;
  /** The step, framing and ending on show. The view only hears of it when one of these changes. */
  let shown = { step: -2, framed: 0, over: false, picked: null as string | null };
  let picked: string | null = null;
  let state: ReplayState | null = null;
  const details = new Details(find('#details'), replay, () => view.select(null));

  /** The camera goes to the domain of whatever was picked, and stays there while the film plays on. */
  function pick(key: string | null): void {
    picked = key;
    show(false);
    cover();
  }

  function cover(): void {
    const { offsetWidth, offsetHeight } = find<HTMLElement>('#details');
    const legend = find<HTMLElement>('#legend');
    const corner = { w: legend.offsetLeft + legend.offsetWidth, h: legend.offsetTop + legend.offsetHeight };
    // On a phone the map starts below the closed legend, which would hide names of edited files.
    const head = NOTES + find<HTMLElement>('#legend summary').offsetHeight;
    if (picture.clientWidth < NARROW) view.cover({ top: head, right: 0, bottom: offsetHeight, corner });
    else view.cover({ top: NOTES, right: offsetWidth, bottom: 0, corner });
  }

  // ---- The picture
  function show(jump: boolean): void {
    if (!kept) key.open = roomy && time <= LEGEND;
    const { step } = stepAt(film.pace, time);
    const was = shown;
    const renamed = jump ? undefined : renamesBetween(replay, was.step, step);
    if (picked && renamed) picked = Object.keys(renamed).find((now) => renamed[now] === picked) ?? null;
    if (jump) opening = time <= film.opening;
    const home = picked && ((state?.scene ?? replay.scene).items.find((i) => i.key === picked)?.island ?? picked);
    const near = state?.scene.islands.find((i) => i.id === home);
    const frame = near ? [near] : frameAt(film, step, opening ? revealAt(film, time) : 1);
    const over = time >= seconds;
    // Set first: the view may answer by dropping its selection, which ends up here again.
    shown = { step, framed: frame.length, over, picked };
    if (step !== was.step || frame.length !== was.framed || over !== was.over || picked !== was.picked) {
      if (state?.step !== step) state = stateAt(replay, step);
      view.update({ ...pictureOf(film, state, over, jump ? step : was.step), frame, jump, speed: BUILD * speed });
    }
    // Playback can pass several steps in one frame. None of their announcements is lost.
    if (jump || step !== was.step) announce(jump ? step : was.step + 1, step, jump);
    note();
    details.draw(picked, state);
    tell(step, jump);
    chart.draw(time);
  }

  function note(): void {
    const most = picture.clientWidth < NARROW ? 2 : 5;
    const { step, over } = shown;
    view.note(playing ? notesDuring(replay, film.pace, time, speed, most) : over ? [] : notesAt(replay, step, most));
  }

  // ---- The words
  const date = find<HTMLTimeElement>('time');
  const subject = find<HTMLElement>('#subject');
  const caption = find<HTMLElement>('#caption');
  const later = find<HTMLElement>('#later');
  const scrubber = find<HTMLElement>('#scrubber');
  const captions = new Map(film.marks.map((m) => [m.step, m.caption]));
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
  function announce(from: number, to: number, jump: boolean): void {
    const last = (of: Map<number, string>) => {
      for (let i = to; i >= from; i--) if (of.has(i)) return of.get(i);
      return undefined;
    };
    flash(caption, last(captions), READ.caption, jump);
    flash(later, last(film.gaps), READ.later, jump);
  }

  function tell(step: number, jump: boolean): void {
    const { date: iso, subject: words } = steps[Math.max(0, step)]!;
    const day = dayOf(iso);
    if (date.textContent !== day) date.textContent = day;
    const now = performance.now();
    if (subject.textContent !== words && (jump || !playing || now >= subjectUntil)) {
      subject.textContent = words;
      subjectUntil = now + READ.subject * 1000;
    }
    scrubber.setAttribute('aria-valuenow', String(step));
    scrubber.setAttribute('aria-valuetext', `${day}: ${words}`);
  }

  // ---- The clock
  let request = 0;
  let last = 0;

  function tick(now: number): void {
    if (last) time = Math.min(seconds, time + ((now - last) / 1000) * speed);
    last = now;
    show(false);
    if (time >= seconds) play(false);
    else request = requestAnimationFrame(tick);
  }

  function play(on: boolean): void {
    if (on && time >= seconds) go(0);
    playing = on;
    cancelAnimationFrame(request);
    last = 0;
    if (on) request = requestAnimationFrame(tick);
    const [icon, label] = on ? [ICONS.pause, 'Pause'] : time >= seconds ? [ICONS.again, 'Play again'] : [ICONS.play, 'Play'];
    find('#play path').setAttribute('d', icon);
    find('#play').setAttribute('aria-label', label);
    // At rest the words belong to the step on show, also when they were still waiting for their turn.
    if (!on) tell(shown.step, true);
    note();
  }

  function go(to: number): void {
    time = Math.min(seconds, Math.max(0, to));
    show(true);
    play(playing && time < seconds);
  }

  // Time spent in another tab is not time spent watching.
  document.addEventListener('visibilitychange', () => (last = 0));

  // ---- The controls
  find<HTMLElement>('#play').onclick = () => play(!playing);

  const speeds = SPEEDS.map((value) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = value === 0.5 ? '½×' : `${value}×`;
    button.onclick = () => {
      speed = value;
      for (const other of speeds) other.setAttribute('aria-pressed', String(other === button));
    };
    button.setAttribute('aria-pressed', String(value === speed));
    return button;
  });
  find('#speeds').append(...speeds);

  scrubber.setAttribute('aria-valuemin', '0');
  scrubber.setAttribute('aria-valuemax', String(steps.length - 1));
  let resume: boolean | null = null;
  const seek = (e: PointerEvent) => {
    const { left, width } = scrubber.getBoundingClientRect();
    go(((e.clientX - left) / width) * seconds);
  };
  scrubber.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    resume ??= playing;
    play(false);
    scrubber.setPointerCapture(e.pointerId);
    seek(e);
  });
  scrubber.addEventListener('pointermove', (e) => {
    if (resume !== null) seek(e);
  });
  scrubber.addEventListener('lostpointercapture', () => {
    if (resume && time < seconds) play(true);
    resume = null;
  });

  /** While playing, stops just short of the step, so its domain is seen being built. */
  const visit = ({ step }: Mark) => go(starts[step]! - (playing ? 0.001 : 0));
  const marks = film.marks.map((mark) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.title = mark.caption;
    button.setAttribute('aria-label', mark.caption);
    if (!mark.colors.length) button.append(Object.assign(document.createElement('i'), { className: 'tidy' }));
    button.append(
      ...mark.colors.map((slot) => {
        const dot = document.createElement('i');
        dot.style.background = theme.domains[slot]!;
        return dot;
      }),
    );
    button.onclick = () => visit(mark);
    return button;
  });
  find('#marks').append(...marks);

  /** Each mark can be hit within a thumb's width, or halfway to its neighbor. */
  function placeMarks(width: number): void {
    const at = film.marks.map(({ step }) => (starts[step]! / seconds) * width);
    marks.forEach((button, i) => {
      const dots = Math.max(1, film.marks[i]!.colors.length) * 10;
      const x = Math.max(dots / 2, Math.min(width - dots / 2, at[i]!));
      const room = Math.min(THUMB / 2, ...[at[i - 1], at[i + 1]].flatMap((o) => (o === undefined ? [] : [Math.abs(o - x) / 2])));
      const half = Math.max(room, 5);
      button.style.left = `${x - half}px`;
      button.style.width = `${half * 2}px`;
    });
  }

  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === ' ') {
      if (find('button:focus-visible')) return;
      e.preventDefault();
      if (!e.repeat) play(!playing);
      return;
    }
    const { step } = shown;
    const to = { ArrowLeft: step - 1, ArrowRight: step + 1, Home: 0, End: steps.length }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    play(false);
    go(to >= steps.length ? seconds : starts[Math.max(0, to)]!);
    play(false);
  });

  // A growing map uses kinds that may be gone by the end.
  drawLegend(find('#legend div'), {
    atlas: replay.frames
      ? { domains: replay.frames.flatMap((f) => f.atlas.domains), outside: replay.frames.flatMap((f) => f.atlas.outside), links: replay.frames.flatMap((f) => f.atlas.links) }
      : replay.atlas,
  });
  find<HTMLElement>('#legend summary').addEventListener('click', () => (kept = true));

  // A video is always wide, whatever screen it is made on.
  offerVideo(async () => (tall ? filmOf(await load('wide')) : film), {
    button: find('#save'),
    panel: find('#saving'),
    legend: key,
    title,
    speed: () => speed,
    onStart: () => play(false),
  });

  const covering = new ResizeObserver(cover);
  for (const part of [picture, key]) covering.observe(part);
  new ResizeObserver(() => {
    chart.resize();
    chart.draw(time);
    placeMarks(scrubber.clientWidth);
  }).observe(scrubber);

  // With reduced motion nothing starts by itself: the finished map waits, and Play starts from the beginning.
  go(calm.matches ? seconds : 0);
  play(!calm.matches);
}

const repo = new URLSearchParams(location.search).get('repo');
let title = repo ?? '';

/** Each replay is laid out twice: for a screen that is wide, and for one that is taller than wide. */
async function load(shape: 'wide' | 'tall'): Promise<Replay> {
  const response = await fetch(repo ? `replays/${encodeURIComponent(repo)}/${shape}.json` : 'replay.json');
  if (!response.ok) throw new Error(`${response.status}`);
  const replay = (await response.json()) as Replay;
  if (replay.version !== 1 || !replay.steps.length) throw new Error('nothing to play');
  return replay;
}

async function nameOf(name: string): Promise<string> {
  const response = await fetch('replays.json');
  const all = response.ok ? ((await response.json()) as (About & { name: string })[]) : [];
  return all.find((a) => a.name === name)?.title ?? name;
}

try {
  const tall = innerHeight > innerWidth;
  const [replay, name] = await Promise.all([load(tall ? 'tall' : 'wide'), repo ? nameOf(repo).catch(() => repo) : '']);
  title = name;
  if (title) document.title = `${title} · Holoscape`;
  find('#home span').textContent = title || 'Holoscape';
  start(replay, tall);
} catch (error) {
  console.error(error);
  const trouble = document.createElement('p');
  trouble.id = 'trouble';
  trouble.textContent = 'This replay could not be loaded.';
  find('main').replaceWith(trouble);
  find('footer').remove();
}
