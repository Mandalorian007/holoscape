import type { Film } from '../../replay/film.ts';

const BAR = 3;
const GAP = 1;
const LABELS = 18;
const INK = { played: '#8fd0ff', ahead: '#33506e', text: '#9db6cc', seam: '#5d7c9b', head: '#ffffff' };

const month = (date: string, withYear: boolean) =>
  new Date(`${date.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString('en', {
    month: 'short',
    timeZone: 'UTC',
    ...(withYear && { year: 'numeric' }),
  });

/** How much was changed over the length of the film, with the months below and a seam at every long pause. */
export class Chart {
  private readonly context: CanvasRenderingContext2D;
  private bars: number[] = [];
  private labels: { x: number; text: string }[] = [];
  private width = 0;
  private height = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly film: Film,
    /** Pixels per CSS pixel. The screen's own when left out. */
    private readonly ratio?: number,
  ) {
    this.context = canvas.getContext('2d')!;
  }

  resize(): void {
    const { canvas, context } = this;
    const ratio = this.ratio ?? devicePixelRatio;
    [this.width, this.height] = [canvas.clientWidth, canvas.clientHeight];
    canvas.width = this.width * ratio;
    canvas.height = this.height * ratio;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.font = `11px ${getComputedStyle(canvas).fontFamily}`;
    this.bars = this.measure();
    this.labels = this.months();
  }

  private xOf(time: number): number {
    return (time / this.film.pace.seconds) * this.width;
  }

  private measure(): number[] {
    const { replay, pace } = this.film;
    const bars = new Array<number>(Math.max(1, Math.ceil(this.width / (BAR + GAP)))).fill(0);
    replay.steps.forEach(({ changes }, i) => {
      const lines = changes.reduce((sum, [, , added, removed]) => sum + added + removed, 0);
      const bar = Math.min(bars.length - 1, Math.floor(this.xOf(pace.starts[i]!) / (BAR + GAP)));
      bars[bar] = bars[bar]! + lines;
    });
    // A few commits are a hundred times the size of the rest.
    const sizes = bars.map((lines) => Math.sqrt(lines));
    const most = Math.max(1, ...sizes);
    return sizes.map((size) => size / most);
  }

  /** Names each month where it starts. Where they crowd, the ones that last longest on screen win. */
  private months(): { x: number; text: string }[] {
    const { replay, pace } = this.film;
    const months: { x: number; w: number; date: string; room: number }[] = [];
    replay.steps.forEach(({ date }, i) => {
      if (months.at(-1)?.date.slice(0, 7) !== date.slice(0, 7)) months.push({ x: this.xOf(pace.starts[i]!), w: 0, date, room: 0 });
    });
    months.forEach((m, i) => {
      m.room = (months[i + 1]?.x ?? this.width) - m.x;
      m.w = this.context.measureText(month(m.date, true)).width;
      m.x = Math.min(m.x, this.width - m.w);
    });
    const kept: typeof months = [];
    for (const m of months.toSorted((a, b) => b.room - a.room)) {
      if (kept.every((k) => m.x + m.w + 8 < k.x || k.x + k.w + 8 < m.x)) kept.push(m);
    }
    kept.sort((a, b) => a.x - b.x);
    return kept.map(({ x, date }, i) => ({ x, text: month(date, kept[i - 1]?.date.slice(0, 4) !== date.slice(0, 4)) }));
  }

  draw(time: number): void {
    const { context, width, height, film } = this;
    const base = height - LABELS;
    const now = this.xOf(time);
    context.clearRect(0, 0, width, height);
    this.bars.forEach((size, i) => {
      const x = i * (BAR + GAP);
      const h = size ? Math.max(2, size * (base - 6)) : 1;
      context.fillStyle = x <= now ? INK.played : INK.ahead;
      context.fillRect(x, base - h, BAR, h);
    });
    context.strokeStyle = INK.seam;
    context.setLineDash([2, 3]);
    context.beginPath();
    for (const step of film.gaps.keys()) {
      const x = Math.round(this.xOf(film.pace.starts[step]!)) + 0.5;
      context.moveTo(x, 0);
      context.lineTo(x, base);
    }
    context.stroke();
    context.fillStyle = INK.text;
    for (const { x, text } of this.labels) context.fillText(text, x, height - 4);
    context.fillStyle = INK.head;
    context.beginPath();
    context.roundRect(Math.min(width - 3, Math.max(0, now - 1.5)), 0, 3, base, 1.5);
    context.fill();
  }
}
