import { expect, type Page } from '@playwright/test';

declare global {
  interface Window {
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
        const now = await page.evaluate(() => window.work);
        const still = now > 0 && now === before;
        before = now;
        return still;
      },
      { intervals: [1000], timeout: 60_000 },
    )
    .toBe(true);
  return before;
}
