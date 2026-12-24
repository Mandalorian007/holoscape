import { expect, type Page } from '@playwright/test';

declare global {
  interface Window {
    /** The browser's own requestAnimationFrame, which is not counted. */
    frame: typeof requestAnimationFrame;
    /** Draw calls and frame requests so far. */
    work: number;
  }
}

/** Every page load counts its own drawing and reports any request that leaves this machine. */
export async function watch({ page, baseURL }: { page: Page; baseURL?: string }) {
  page.on('request', (request) => {
    const url = request.url();
    if (!/^(data|blob):/.test(url)) expect(url).toContain(baseURL!);
  });
  await page.addInitScript(() => {
    window.work = 0;
    window.frame = window.requestAnimationFrame.bind(window);
    const count = (owner: object, name: string) => {
      const target = owner as Record<string, (...args: unknown[]) => unknown>;
      const original = target[name]!;
      target[name] = function (...args) {
        window.work++;
        return original.apply(this, args);
      };
    };
    for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'clear']) {
      count(WebGL2RenderingContext.prototype, name);
    }
    count(window, 'requestAnimationFrame');
  });
}

/** Waits until nothing has been drawn for a second. */
export async function idle(page: Page): Promise<number> {
  let before = -1;
  await expect
    .poll(
      async () => {
        // On a busy machine a requested frame can take over a second to come, so let it come first.
        const now = await page.evaluate(() => new Promise<number>((done) => window.frame(() => window.frame(() => done(window.work)))));
        const still = now > 0 && now === before;
        before = now;
        return still;
      },
      { intervals: [1000], timeout: 60_000 },
    )
    .toBe(true);
  return before;
}
