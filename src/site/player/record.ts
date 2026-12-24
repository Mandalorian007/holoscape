import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, Quality, WebMOutputFormat, getFirstEncodableVideoCodec } from 'mediabunny';
import { stateAt, stepAt, type ReplayState } from '../../replay/index.ts';
import { filmTheme as theme, mount } from '../../view/index.ts';
import { Chart } from './chart.ts';
import { notesDuring } from './edits.ts';
import { dayOf, frameAt, lengthOf, pictureOf, type Film } from '../../replay/film.ts';
import { paint, shorten } from './paint.ts';
import { BUILD, LEGEND, NOTES, READ } from './timing.ts';

/** Laid out at this size and drawn larger, so that small words stay readable in a video. */
const W = 1280;
const H = 720;
const RATIO = 1.5;
const RATE = 30;
const SIDE = 24;
const PICTURE = { top: 72, height: 552 };
const DOTS = 636;
const CHART = { top: 650, height: 62 };
const FONT = "-apple-system, 'SF Pro Text', Inter, 'Segoe UI', Roboto, sans-serif";

export interface Recording {
  blob: Blob;
  extension: 'mp4' | 'webm';
}

export interface RecordOptions {
  speed: number;
  /** The page's own legend. A copy of it goes into the picture. */
  legend: HTMLElement;
  signal: AbortSignal;
  /** Told how much is done, 0 to 1. */
  progress: (part: number) => void;
}

/**
 * Makes a video of the whole film, one frame after another, as fast as this machine can. Nothing is
 * captured from the screen, so a slow machine only takes longer: no frame is ever dropped.
 * Gives null when this browser has no way to make a video.
 */
export async function record(film: Film, { speed, legend, signal, progress }: RecordOptions): Promise<Recording | null> {
  const size = { width: W * RATIO, height: H * RATIO };
  const quality = new Quality('high');
  const codec =
    'VideoEncoder' in window ? await getFirstEncodableVideoCodec(['avc', 'vp9', 'av1', 'vp8'], { ...size, quality }) : null;
  if (!codec) return null;
  const extension = codec === 'avc' ? 'mp4' : 'webm';

  // Outside the window, but laid out like any other part of the page: the name tags are measured.
  const set = document.createElement('div');
  set.style.cssText = `position:fixed;left:-${W * 2}px;top:0;width:${W}px;height:${H}px;contain:strict`;
  set.inert = true;
  set.setAttribute('aria-hidden', 'true');
  const picture = document.createElement('div');
  picture.style.cssText = `position:absolute;left:0;top:${PICTURE.top}px;width:${W}px;height:${PICTURE.height}px`;
  const key = legend.cloneNode(true) as HTMLElement;
  key.removeAttribute('id');
  key.hidden = false;
  key.style.cssText = `position:absolute;left:${SIDE}px;bottom:${H - PICTURE.top - PICTURE.height}px;width:${W - 2 * SIDE}px`;
  const bars = document.createElement('canvas');
  bars.style.cssText = `position:absolute;left:${SIDE}px;top:${CHART.top}px;width:${W - 2 * SIDE}px;height:${CHART.height}px;font-family:${FONT}`;
  set.append(picture, key, bars);
  document.body.append(set);

  const view = mount(picture, { ratio: RATIO });
  const output = new Output({ format: extension === 'mp4' ? new Mp4OutputFormat() : new WebMOutputFormat(), target: new BufferTarget() });
  try {
    await Promise.all([...key.querySelectorAll('img')].map((image) => image.decode()));
    const chart = new Chart(bars, film, RATIO);
    chart.resize();
    const free = { top: NOTES, right: 0, bottom: 0 };
    view.cover({ ...free, bottom: key.offsetHeight });

    const sheet = document.createElement('canvas');
    Object.assign(sheet, size);
    const context = sheet.getContext('2d', { alpha: false })!;
    context.scale(RATIO, RATIO);
    const source = new CanvasSource(sheet, { codec, quality });
    output.addVideoTrack(source, { frameRate: RATE });
    await output.start();

    const { starts, seconds } = film.pace;
    const words = wordsOf(film, speed);
    const frames = Math.ceil(lengthOf(film, speed) * RATE);
    let state: ReplayState | undefined;
    let shown = '';
    for (let i = 0; i < frames; i++) {
      signal.throwIfAborted();
      const time = Math.min(seconds, (i / RATE) * speed);
      const over = time >= seconds;
      const { step } = stepAt(film.pace, time);
      const frame = frameAt(film, step);
      const now = `${step} ${over}`;
      if (now !== shown) {
        const before = state?.step;
        if (state?.step !== step) state = stateAt(film.replay, step);
        view.update({ ...pictureOf(film, state, over, before), frame, jump: i === 0, speed: BUILD * speed });
        shown = now;
      }
      view.note(over ? [] : notesDuring(film.replay, film.pace, time, speed, 5));
      const legendLeft = LEGEND - i / RATE;
      if (legendLeft <= 0 && key.isConnected) {
        key.remove();
        view.cover(free);
      }
      key.style.opacity = String(Math.min(1, Math.max(0, legendLeft / 0.5)));
      const { canvas, overlay } = await view.advance(1 / RATE);

      context.fillStyle = theme.background;
      context.fillRect(0, 0, W, H);
      context.drawImage(canvas, 0, PICTURE.top, W, PICTURE.height);
      const origin = set.getBoundingClientRect();
      for (const tag of overlay.children) paint(context, tag as HTMLElement, origin);
      if (key.isConnected) {
        // Like the bar on the page, it is never drawn over the map, not even while the map is on the move.
        context.globalAlpha = Number(key.style.opacity);
        context.fillStyle = theme.background;
        context.fillRect(0, PICTURE.top + PICTURE.height - key.offsetHeight, W, key.offsetHeight);
        context.globalAlpha = 1;
        paint(context, key, origin);
      }
      drawWords(context, words(step, time));
      for (const { step: at, colors } of film.marks) {
        const middle = SIDE + (starts[at]! / seconds) * (W - 2 * SIDE);
        const left = Math.min(W - SIDE - colors.length * 10 + 2, Math.max(SIDE, middle - colors.length * 5 + 1));
        colors.forEach((slot, n) => {
          context.fillStyle = theme.domains[slot]!;
          context.beginPath();
          context.arc(left + n * 10 + 4, DOTS, 4, 0, Math.PI * 2);
          context.fill();
        });
      }
      chart.draw(time);
      context.drawImage(bars, SIDE, CHART.top, W - 2 * SIDE, CHART.height);

      await source.add(i / RATE, 1 / RATE);
      progress((i + 1) / frames);
      await breathe();
    }
    await output.finalize();
    return { blob: new Blob([output.target.buffer!], { type: `video/${extension}` }), extension };
  } catch (error) {
    if (output.state !== 'finalized') await output.cancel().catch(() => {});
    throw error;
  } finally {
    view.dispose();
    set.remove();
  }
}

/** Lets the page react. A timer would be slowed to one a second while the tab is in the background. */
function breathe(): Promise<void> {
  return new Promise((done) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      done();
    };
    port2.postMessage(null);
  });
}

interface Words {
  date: string;
  subject: string;
  caption?: { text: string; opacity: number };
  later?: { text: string; opacity: number };
}

/** The words at each moment. They stay up as long as on the page, counted in seconds of video. */
function wordsOf({ replay, pace: { starts }, marks, gaps }: Film, speed: number): (step: number, time: number) => Words {
  const captions = new Map(marks.map((m) => [m.step, m.caption]));
  let subject = '';
  let until = 0;
  const latest = (of: Map<number, string>, step: number, time: number, hold: number) => {
    for (let i = step; i >= 0; i--) {
      const age = (time - starts[i]!) / speed;
      if (age > hold) return undefined;
      if (of.has(i)) return { text: of.get(i)!, opacity: Math.min(1, (hold - age) / 0.3) };
    }
    return undefined;
  };
  return (step, time) => {
    const at = Math.max(0, step);
    const now = replay.steps[at]!;
    const last = at === replay.steps.length - 1;
    if (now.subject !== subject && (last || time / speed >= until)) {
      subject = now.subject;
      until = time / speed + READ.subject;
    }
    return { date: dayOf(now.date), subject, caption: latest(captions, step, time, READ.caption), later: latest(gaps, step, time, READ.later) };
  };
}

function drawWords(context: CanvasRenderingContext2D, { date, subject, caption, later }: Words): void {
  const half = W / 2 - SIDE - 12;
  const write = (words: string, x: number, y: number, font: string, color: string, width: number, opacity = 1) => {
    context.font = `${font} ${FONT}`;
    context.fillStyle = color;
    context.globalAlpha = opacity;
    context.fillText(shorten(context, words, width), x, y);
    const { width: wide } = context.measureText(words);
    context.globalAlpha = 1;
    return wide;
  };
  const wide = write(date, SIDE, 38, '600 28px', '#fff', half);
  if (later) write(later.text, SIDE + wide + 12, 38, '500 14px', '#ffc46b', half - wide, later.opacity);
  write(subject, SIDE, 61, '400 14px', '#9db6cc', half);
  if (caption) {
    context.textAlign = 'right';
    write(caption.text, W - SIDE, 46, '500 20px', '#fff', half, caption.opacity);
    context.textAlign = 'left';
  }
}
