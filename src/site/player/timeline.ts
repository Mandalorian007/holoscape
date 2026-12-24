import type { Film, Mark } from '../../replay/film.ts';
import { stepAt } from '../../replay/index.ts';
import { filmTheme as theme } from '../../view/index.ts';
import { Chart } from './chart.ts';

const SPEEDS = [0.5, 1, 2, 4];
const THUMB = 44;
const ICONS = {
  play: 'M7 4v16l13-8z',
  pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  again: 'M12 5V1L6 6l6 5V7a5.5 5.5 0 1 1-5.5 5.5h-2A7.5 7.5 0 1 0 12 5z',
};

const find = <T extends Element>(selector: string) => document.querySelector(selector) as T;

export interface TimelineOptions {
  /** The moment on show is another one. With `jump`, it was not reached by playing. */
  onShow: (jump: boolean) => void;
  /** Playing started or stopped. */
  onPlay: () => void;
}

/** The clock of a film, and everything in the footer that sets it: the scrubber with its marks, the buttons and the keys. */
export class Timeline {
  film: Film | undefined;
  time = 0;
  playing = false;
  speed = 1;
  /** The present follows after the last step, so there is nothing to play again there. */
  leadsToNow = false;
  /** Keys only work while the timeline is on show. */
  active = false;

  private chart: Chart | undefined;
  private marks: HTMLButtonElement[] = [];
  private request = 0;
  private last = 0;
  private readonly scrubber = find<HTMLElement>('#scrubber');

  constructor(private readonly options: TimelineOptions) {
    // Time spent in another tab is not time spent watching.
    document.addEventListener('visibilitychange', () => (this.last = 0));
    find<HTMLElement>('#play').onclick = () => this.play(!this.playing);
    this.offerSpeeds();
    this.scrub();
    addEventListener('keydown', (e) => this.press(e));
    new ResizeObserver(() => this.fit()).observe(this.scrubber);
  }

  private get seconds(): number {
    return this.film?.pace.seconds ?? 0;
  }

  /** The film is at its end. */
  get over(): boolean {
    return this.time >= this.seconds;
  }

  get step(): number {
    return this.film ? stepAt(this.film.pace, this.time).step : -1;
  }

  /** Takes a film, or a newer one of the same repo. That one goes on at the same commit, or at the end if it was there. */
  load(film: Film): void {
    const { film: before, over, step, time } = this;
    this.film = film;
    const { starts, seconds } = film.pace;
    if (before) {
      const was = before.replay.steps[step];
      const same = was ? film.replay.steps.findIndex((s) => s.hash === was.hash && !s.tidy === !was.tidy) : step;
      const now = same < 0 && was ? Math.min(step, starts.length - 1) : same;
      this.time = over ? seconds : now < 0 ? 0 : Math.min((starts[now + 1] ?? seconds) - 0.001, starts[now]! + Math.max(0, time - before.pace.starts[step]!));
    }
    this.chart = new Chart(find('#chart'), film);
    this.scrubber.setAttribute('aria-valuemin', '0');
    this.scrubber.setAttribute('aria-valuemax', String(film.replay.steps.length - 1));
    this.marks = film.marks.map((mark) => this.markOf(mark));
    find('#marks').replaceChildren(...this.marks);
    this.fit();
  }

  draw(): void {
    this.chart?.draw(this.time);
  }

  play(on: boolean): void {
    if (on && !this.film) return;
    if (on && this.over) this.go(0);
    this.playing = on;
    cancelAnimationFrame(this.request);
    this.last = 0;
    if (on) this.request = requestAnimationFrame(this.tick);
    const [icon, label] = on ? [ICONS.pause, 'Pause'] : this.over && !this.leadsToNow ? [ICONS.again, 'Play again'] : [ICONS.play, 'Play'];
    find('#play path').setAttribute('d', icon);
    find('#play').setAttribute('aria-label', label);
    this.options.onPlay();
  }

  go(to: number): void {
    this.time = Math.min(this.seconds, Math.max(0, to));
    this.options.onShow(true);
    this.play(this.playing && !this.over);
  }

  end(): void {
    this.play(false);
    this.go(this.seconds);
  }

  private readonly tick = (now: number): void => {
    if (this.last) this.time = Math.min(this.seconds, this.time + ((now - this.last) / 1000) * this.speed);
    this.last = now;
    this.options.onShow(false);
    if (this.over) this.play(false);
    else this.request = requestAnimationFrame(this.tick);
  };

  private offerSpeeds(): void {
    const speeds = SPEEDS.map((value) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = value === 0.5 ? '½×' : `${value}×`;
      button.onclick = () => {
        this.speed = value;
        for (const other of speeds) other.setAttribute('aria-pressed', String(other === button));
      };
      button.setAttribute('aria-pressed', String(value === this.speed));
      return button;
    });
    find('#speeds').append(...speeds);
  }

  private scrub(): void {
    const { scrubber } = this;
    let resume: boolean | null = null;
    const seek = (e: PointerEvent) => {
      const { left, width } = scrubber.getBoundingClientRect();
      this.go(((e.clientX - left) / width) * this.seconds);
    };
    scrubber.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      resume ??= this.playing;
      this.play(false);
      scrubber.setPointerCapture(e.pointerId);
      seek(e);
    });
    scrubber.addEventListener('pointermove', (e) => {
      if (resume !== null) seek(e);
    });
    scrubber.addEventListener('lostpointercapture', () => {
      if (resume && !this.over) this.play(true);
      resume = null;
    });
  }

  private press(e: KeyboardEvent): void {
    if (!this.active || !this.film || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === ' ') {
      if (find('button:focus-visible')) return;
      e.preventDefault();
      if (!e.repeat) this.play(!this.playing);
      return;
    }
    const { starts } = this.film.pace;
    const { step } = this;
    const to = { ArrowLeft: step - 1, ArrowRight: step + 1, Home: 0, End: starts.length }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    this.play(false);
    this.go(to >= starts.length ? this.seconds : starts[Math.max(0, to)]!);
  }

  private markOf(mark: Mark): HTMLButtonElement {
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
    // While playing, stops just short of the step, so its domain is seen being built.
    button.onclick = () => this.go(this.film!.pace.starts[mark.step]! - (this.playing ? 0.001 : 0));
    return button;
  }

  private fit(): void {
    const { film, scrubber, seconds } = this;
    if (!film || !scrubber.clientWidth) return;
    this.chart!.resize();
    this.draw();
    // Each mark can be hit within a thumb's width, or halfway to its neighbor.
    const width = scrubber.clientWidth;
    const at = film.marks.map(({ step }) => (film.pace.starts[step]! / seconds) * width);
    this.marks.forEach((button, i) => {
      const dots = Math.max(1, film.marks[i]!.colors.length) * 10;
      const x = Math.max(dots / 2, Math.min(width - dots / 2, at[i]!));
      const room = Math.min(THUMB / 2, ...[at[i - 1], at[i + 1]].flatMap((o) => (o === undefined ? [] : [Math.abs(o - x) / 2])));
      const half = Math.max(room, 5);
      button.style.left = `${x - half}px`;
      button.style.width = `${half * 2}px`;
    });
  }
}
