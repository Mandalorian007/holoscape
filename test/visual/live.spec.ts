import { expect, test, type Page } from '@playwright/test';
import { assembleLive, type RawLane } from '../../src/live/assemble.ts';
import type { Live } from '../../src/live/types.ts';
import { madeUpReplay } from '../replay.ts';
import { watch } from './watch.ts';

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

async function open(page: Page, baseURL: string | undefined, live = madeUpLive(), size = { width: 1440, height: 900 }) {
  await watch({ page, baseURL });
  const say = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  await page.route('**/live/**', (route) =>
    route.request().resourceType() === 'eventsource'
      ? route.fulfill({ contentType: 'text/event-stream', body: `retry: 100000\n\n${say('hello', { title: 'My Shop'})}${say('live', live)}` })
      : route.fallback(),
  );
  await page.setViewportSize(size);
  await page.goto('/live.html?repo=my%20shop');
  await expect(page.locator('.lane')).toHaveCount(3);
}

test('shows who works where, and what is not on the map yet', async ({ page, baseURL }) => {
  await open(page, baseURL);
  await expect(page).toHaveTitle('My Shop, live · Holoscape');
  await expect(page.locator('.lane .title b')).toHaveText(['photos', 'refunds', 'main']);
  await expect(page.locator('#subject')).toContainText('app/cart/page.tsx changed');
  await expect(page.locator('canvas').first()).toHaveAttribute('aria-label', 'Architecture map: 2 domains, 5 items');
  await expect(page.locator('#picture')).toContainText('cart/page.tsx');
  await expect(page.locator('#injected')).toHaveCount(0);

  await page.getByRole('button', { name: 'app/photos/upload.ts' }).click();
  await expect(page.locator('#details h2')).toHaveText('Photos');
  await expect(page.locator('#details code')).toHaveText('page photos  app/photos/*');
  await page.getByRole('button', { name: 'Close details' }).click();
  await expect(page.locator('.lane')).toHaveCount(3);
});

test('one worktree can be watched alone', async ({ page, baseURL }) => {
  await open(page, baseURL);
  const photos = page.locator('.lane .title', { hasText: 'photos' });
  await photos.click();
  await expect(photos).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('button.file')).toHaveCount(2);
  await photos.click();
  await expect(page.locator('button.file')).toHaveCount(3);
});

test('old work is folded away', async ({ page, baseURL }) => {
  await open(page, baseURL, madeUpLive(90_000_000));
  await expect(page.locator('#subject')).toHaveText(/^Quiet\./);
  await expect(page.locator('button.file')).toHaveCount(0);
  await page.getByRole('button', { name: '2 files untouched for over a day' }).click();
  await expect(page.locator('button.file')).toHaveCount(2);
});

test('a phone gets the list below the map', async ({ page, baseURL }) => {
  await open(page, baseURL, madeUpLive(), { width: 390, height: 760 });
  const [map, list] = await Promise.all([page.locator('#picture').boundingBox(), page.locator('#details').boundingBox()]);
  expect(list!.y).toBeGreaterThan(map!.y + 200);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('says so when the repo is gone', async ({ page }) => {
  await page.route('**/live/**', (route) => (route.request().resourceType() === 'eventsource' ? route.fulfill({ status: 404 }) : route.fallback()));
  await page.goto('/live.html?repo=x');
  await expect(page.locator('#subject')).toContainText('cannot be watched');
});
