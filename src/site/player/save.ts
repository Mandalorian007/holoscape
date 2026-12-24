import { lengthOf, type Film } from '../../replay/film.ts';

const NAMES = { video: 'Save as video', stop: 'Cancel' };

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** `Food Delivery` becomes `food-delivery-replay`. */
const fileName = (title: string) =>
  [title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, ''), 'replay'].filter(Boolean).join('-');

export interface SaveOptions {
  button: HTMLButtonElement;
  panel: HTMLElement;
  legend: HTMLElement;
  title: string;
  speed: () => number;
  /** Called when a video is started, so that playing does not compete with it. */
  onStart: () => void;
}

/** The button that makes a video, and the panel that tells how far it is. */
export function offerVideo(load: () => Promise<Film>, { button, panel, legend, title, speed, onStart }: SaveOptions): void {
  const words = panel.querySelector('p')!;
  const bar = panel.querySelector('progress')!;
  const link = panel.querySelector('a')!;
  const close = panel.querySelector('button')!;
  let running: AbortController | null = null;

  const clear = () => {
    if (link.href) URL.revokeObjectURL(link.href);
    link.removeAttribute('href');
  };
  const rest = (text: string) => {
    running = null;
    button.disabled = false;
    words.textContent = text;
    bar.hidden = true;
    link.hidden = !link.href;
    close.textContent = 'Close';
  };

  button.setAttribute('aria-label', NAMES.video);
  button.title = NAMES.video;
  close.onclick = () => {
    running?.abort();
    clear();
    panel.hidden = true;
  };
  button.onclick = async () => {
    if (running) return;
    const mine = (running = new AbortController());
    clear();
    onStart();
    button.disabled = true;
    words.textContent = 'Getting ready';
    bar.hidden = false;
    bar.value = 0;
    link.hidden = true;
    close.textContent = NAMES.stop;
    panel.hidden = false;
    try {
      // Fetched only now: most visits never make a video.
      const [film, { record }] = await Promise.all([load(), import('./record.ts')]);
      mine.signal.throwIfAborted();
      const pace = speed();
      const length = clock(lengthOf(film, pace));
      words.textContent = `Making a ${length} video`;
      const made = await record(film, {
        speed: pace,
        legend,
        signal: mine.signal,
        progress: (part) => {
          bar.value = part;
        },
      });
      // Cancelled during the very last step.
      mine.signal.throwIfAborted();
      if (!made) return rest('This browser cannot make videos. A current Chrome, Edge or Safari can.');
      const { blob, extension } = made;
      link.href = URL.createObjectURL(blob);
      link.download = `${fileName(title)}.${extension}`;
      rest(`${link.download}, ${length}, ${(blob.size / 1e6).toFixed(1)} MB`);
      // Some browsers only save on a click of the user's own. The link stays for them.
      link.click();
    } catch (error) {
      if (mine.signal.aborted) {
        running = null;
        button.disabled = false;
        return;
      }
      console.error(error);
      rest('The video could not be made.');
    }
  };
}
