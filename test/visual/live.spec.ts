import { expect, test, type Page } from '@playwright/test';
import { assembleLive, type RawLane } from '../../src/live/assemble.ts';
import type { Live } from '../../src/live/types.ts';
import { madeUpReplay } from '../replay.ts';
import { idle, watch } from './watch.ts';

const ATLAS = 'shop\n  page cart  app/cart/*\n  page wishes  app/wishes/*\n  db orders  db/*\nbank\n  api pay  pay/*\n\nshop.cart -> bank.pay\n';

function madeUpLive(cooled = 0): Live {
  const now = Date.parse('2026-06-12T10:00:00Z');
  const lane = (id: string, files: RawLane['files']): RawLane => ({ id, name: id, head: { hash: 'abc', subject: 'Sell <b id="injected">things</b>', at: now - 7_200_000 }, files, read: () => undefined });
  return assembleLive({
    now: now + cooled,
    main: { branch: 'main', hash: 'abc', at: now - 7_200_000 },
    places: { id: 'start', wide: madeUpReplay().lock, tall: madeUpReplay().lock },
    atlas: ATLAS,
    files: new Map([['app/cart/page.tsx', 90], ['db/orders.ts', 40], ['pay/route.ts', 60]]),
    read: () => undefined,
    lanes: [
      { ...lane('main', []), main: true },
      lane('photos', [
        { path: 'app/cart/page.tsx', status: 'M', added: 12, removed: 3, at: now - 2000 },
        { path: 'app/photos/upload.ts', status: 'A', added: 30, removed: 0, at: now - 20_000 },
      ]),
      lane('refunds', [{ path: 'pay/route.ts', status: 'M', added: 5, removed: 1, at: now - 600_000, committed: true }]),
    ],
  });
}

/** The feed of these tests ends after its first words, so the page soon tries to connect again. */
const NOW = /^(Live|Reconnecting)$/;
const PHONE = { width: 390, height: 760 };
const replay = madeUpReplay();

async function open(page: Page, baseURL: string | undefined, { live = madeUpLive(), size = { width: 1440, height: 900 }, layers = '', path = 'player.html', more = '' } = {}) {
  await watch({ page, baseURL });
  await page.route('**/replays.json', (route) => route.fulfill({ json: [{ name: 'my shop', title: 'My Shop', about: '', from: replay.steps[0]!.date, to: replay.steps.at(-1)!.date, steps: 10, domains: 3, version: 1, live: true }] }));
  await page.route('**/replays/**', (route) => route.fulfill({ json: replay }));
  const say = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  await page.route('**/live/**', (route) =>
    route.request().resourceType() === 'eventsource'
      ? route.fulfill({ contentType: 'text/event-stream', body: `retry: 100000\n\n${say('hello', { title: 'My Shop', steps: 10 })}${say('live', live)}${more}` })
      : route.fallback(),
  );
  await page.setViewportSize(size);
  await page.goto(`/${path}?repo=my%20shop${layers && `&layers=${layers}`}`);
  await expect(page.locator('#state')).toHaveText(NOW);
}

/** Picks the part that a tag is about: it is straight below the tag. */
async function pick(page: Page, file: string): Promise<void> {
  const note = page.locator('#picture').getByText(file, { exact: true });
  await expect(note).toBeVisible();
  await expect(page.locator('#subject')).toContainText('changed');
  await idle(page);
  const beam = (await note.locator('xpath=..').locator('i').boundingBox())!;
  await page.mouse.click(beam.x + 1, beam.y + beam.height + 22);
}

test('open work happens on the map, one edit after another, with nothing beside it', async ({ page, baseURL }) => {
  await open(page, baseURL);
  await expect(page).toHaveTitle('My Shop · Holoscape');
  await expect(page.locator('#subject')).toHaveText('New: upload.ts +30 on photos');
  await expect(page.locator('#picture')).toContainText('upload.ts');
  await expect(page.locator('#subject')).toHaveText('Edited: cart/page.tsx +12 −3 on photos');
  await expect(page.locator('#picture')).toContainText('cart/page.tsx');
  await expect(page.locator('#subject')).toContainText('app/cart/page.tsx changed');
  await expect(page.locator('canvas').first()).toHaveAttribute('aria-label', 'Architecture map: 2 domains, 5 items');
  await expect(page.locator('#details')).toBeHidden();
  await expect(page.locator('#injected')).toHaveCount(0);

  await button(page, 'Replay work').click();
  await expect(page.locator('#picture')).not.toContainText('cart/page.tsx');
  await expect(page.locator('#subject')).toHaveText('Edited: cart/page.tsx +12 −3 on photos');

  await pick(page, 'upload.ts');
  await expect(page.locator('#details h2')).toHaveText('Photos');
  await expect(page.locator('#details code')).toHaveText('page photos  app/photos/*');
  await button(page, 'Close details').click();
  await expect(page.locator('#details')).toBeHidden();
});

test('with reduced motion all work is there at once', async ({ page, baseURL }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, baseURL);
  await expect(page.locator('#picture')).toContainText('cart/page.tsx');
  await expect(page.locator('#picture')).toContainText('upload.ts');
  await page.keyboard.press('Home');
  await expect(page.locator('#state')).toBeHidden();
  await button(page, 'Go to now').click();
  await expect(page.locator('#picture')).toContainText('cart/page.tsx');
});

test('old work is not played', async ({ page, baseURL }) => {
  await open(page, baseURL, { live: madeUpLive(90_000_000) });
  await expect(page.locator('#subject')).toHaveText(/^Quiet\./);
  await expect(button(page, 'Replay work')).toBeHidden();
});

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('the timeline ends at now, and leads back to it', async ({ page, baseURL }) => {
  await open(page, baseURL);
  await expect(button(page, 'Go to now')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('slider')).toHaveAttribute('aria-valuetext', 'Now');
  await expect(page.locator('time')).toBeHidden();

  // In the past there is no work of today.
  await page.keyboard.press('Home');
  await expect(page.locator('time')).toHaveText('Jan 5, 2026');
  await expect(page.locator('#subject')).toHaveText('Start the shop');
  await expect(page.locator('#state')).toBeHidden();
  await expect(page.locator('#details')).toBeHidden();
  await expect(page.locator('#picture')).not.toContainText('cart/page.tsx');
  await button(page, 'Go to now').click();
  await expect(page.locator('#picture')).toContainText('cart/page.tsx');

  // Playing runs from the start into the present.
  await button(page, '4×').click();
  await button(page, 'Play').click();
  await expect(page.locator('#state')).toBeHidden();
  await expect(page.locator('#state')).toBeVisible();
  await expect(page.locator('#picture')).toContainText('cart/page.tsx');
  await expect(button(page, 'Play')).toBeVisible();
});

for (const [name, size] of Object.entries({ laptop: { width: 1440, height: 900 }, phone: PHONE, 'small phone': { width: 320, height: 568 }, 'phone on its side': { width: 760, height: 360 } })) {
  test(`nothing overlaps with both layers: ${name}`, async ({ page, baseURL }) => {
    await open(page, baseURL, { size });
    for (const moment of ['now', 'past']) {
      if (moment === 'past') await page.keyboard.press('Home');
      // Hidden, it would have no box to compare.
      else await expect(button(page, 'Replay work')).toBeVisible();
      const parts = ['#when', '#subject', '#free', '#layers', '#key', '#marks', '#scrubber', '#now', '#play', '#save', '#speeds', ...(moment === 'now' ? ['#again'] : [])];
      const boxes = await Promise.all(parts.map(async (part) => ({ part, ...(await page.locator(part).boundingBox())! })));
      for (const a of boxes) {
        expect(a.x, a.part).toBeGreaterThanOrEqual(0);
        expect(a.x + a.width, a.part).toBeLessThanOrEqual(size.width);
        expect(a.y + a.height, a.part).toBeLessThanOrEqual(size.height);
        for (const b of boxes.slice(boxes.indexOf(a) + 1)) {
          const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
          expect(apart, `${moment}: ${a.part} and ${b.part}`).toBe(true);
        }
      }
      const box = (part: string) => boxes.find((b) => b.part === part)!;
      expect(box('#scrubber').width).toBeGreaterThan(size.width * 0.3);
      expect(box('#free').height).toBeGreaterThan(size.height * 0.3);
    }
    if (size.width < 760)
      for (const thumb of await page.locator('#now, #layers button').all()) expect((await thumb.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });
}

test('a part shows its open work, and what was done before', async ({ page, baseURL }) => {
  await open(page, baseURL);
  await pick(page, 'cart/page.tsx');
  const details = page.locator('#details');
  await expect(details.locator('h2')).toHaveText('Cart');
  await expect(details).toContainText('Before that');
  await expect(details.getByRole('listitem')).toHaveCount(3);
  await button(page, 'Live').click();
  await expect(details).not.toContainText('Before that');
  await expect(details.getByRole('listitem')).toHaveCount(3);
});

test('each layer can be switched off, and the choice is kept', async ({ page, baseURL }) => {
  await open(page, baseURL);
  const [history, live] = [button(page, 'History'), button(page, 'Live')];
  await history.click();
  await expect(page.locator('footer')).toBeHidden();
  await expect(page.locator('#state')).toHaveText(NOW);
  await page.reload();
  await expect(page.locator('#state')).toHaveText(NOW);
  await expect(page.locator('footer')).toBeHidden();

  // The last one going off brings the other back.
  await live.click();
  await expect(history).toHaveAttribute('aria-pressed', 'true');
  await expect(live).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('footer')).toBeVisible();
  await expect(page.locator('#state')).toBeHidden();
  await expect(page.locator('#details')).toBeHidden();
  await expect(button(page, 'Go to now')).toBeHidden();
  await live.click();
  await expect(page.locator('#state')).toHaveText(NOW);
  await expect(history).toHaveAttribute('aria-pressed', 'true');
});

test('without open work the map has the room', async ({ page, baseURL }) => {
  const live = madeUpLive();
  live.lanes = live.lanes.slice(0, 1).map((lane) => ({ ...lane, files: [] }));
  await page.addInitScript(() => localStorage.setItem('holoscape.layers', 'live'));
  await watch({ page, baseURL });
  await page.route('**/replays.json', (route) => route.fulfill({ json: [{ name: 'x', title: 'X', live: true }] }));
  await page.route('**/live/**', (route) => (route.request().resourceType() === 'eventsource' ? route.fulfill({ contentType: 'text/event-stream', body: `event: live\ndata: ${JSON.stringify(live)}\n\n` }) : route.fallback()));
  await page.goto('/player.html?repo=x');
  await expect(page.locator('#subject')).toHaveText('No open work: everything is committed on the main branch.');
  await expect(page.locator('#details')).toBeHidden();
});

test('a link to Live from before still leads there', async ({ page, baseURL }) => {
  await open(page, baseURL, { path: 'live.html' });
  await expect(page.locator('#state')).toHaveText(NOW);
  await expect(page.locator('footer')).toBeHidden();
});

test('new names reach the map and what is picked, and the replay is fetched again', async ({ page, baseURL }) => {
  await watch({ page, baseURL });
  // The feed is played by hand, one event at a time.
  await page.addInitScript(() => {
    class Feed extends EventTarget {
      static CLOSED = 2;
      readyState = 1;
      constructor() {
        super();
        Object.assign(window, { say: (event: string, data: unknown) => this.dispatchEvent(new MessageEvent(event, { data: JSON.stringify(data) })) });
      }
      close() {}
    }
    Object.assign(window, { EventSource: Feed });
  });
  let fetched = 0;
  const live = madeUpLive();
  page.on('request', (r) => r.url().includes('/replays/') && fetched++);
  await page.route('**/replays.json', (route) => route.fulfill({ json: [{ name: 'x', title: 'X', live: true }] }));
  await page.route('**/replays/**', (route) => route.fulfill({ json: replay }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${baseURL}/player.html?repo=x`);
  await expect(button(page, 'Play')).toBeVisible();
  const say = (event: string, data: unknown) => page.evaluate(([e, d]) => (window as unknown as { say: (e: unknown, d: unknown) => void }).say(e, d), [event, data] as const);
  await say('hello', { title: 'X', steps: 10 });
  await say('live', live);
  await pick(page, 'cart/page.tsx');
  await expect(page.locator('#details h2')).toHaveText('Cart');

  const text = JSON.stringify(live).replaceAll('shop.cart', 'shop.basket').replaceAll('"id":"cart"', '"id":"basket"');
  const next = JSON.parse(text) as Live;
  const keys = [...next.atlas.domains.flatMap((d) => [d.id, ...d.items.map((i) => i.key)])];
  next.places = { ...next.places!, id: 'second', before: 'start', renamed: Object.fromEntries(keys.map((k) => [k, k === 'shop.basket' ? 'shop.cart' : k])) };
  await say('live', next);
  await expect(page.locator('#details h2')).toHaveText('Basket');
  await expect(page.locator('#caption')).toHaveText('Map put in order');
  expect(fetched).toBe(1);
  await say('history', {});
  await expect.poll(() => fetched).toBe(2);
  await expect(page.locator('#details h2')).toHaveText('Basket');
});

test('says so when the repo is gone', async ({ page }) => {
  await page.route('**/replays.json', (route) => route.fulfill({ json: [{ name: 'x', title: 'X', live: true }] }));
  await page.route('**/live/**', (route) => (route.request().resourceType() === 'eventsource' ? route.fulfill({ status: 404 }) : route.fallback()));
  await page.goto('/player.html?repo=x&layers=live');
  await expect(page.locator('#subject')).toContainText('cannot be watched');
});
