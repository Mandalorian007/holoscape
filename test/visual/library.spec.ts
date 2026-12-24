import { expect, test, type Page } from '@playwright/test';
import { madeUpReplay } from '../replay.ts';
import { watch } from './watch.ts';

const replay = madeUpReplay();
const entry = (name: string, title: string, to: string) => ({ name, title, about: 'Sells <b>things</b>', from: '2026-01-02T10:00:00Z', to, steps: 1200, domains: 3, version: 1 });

async function open(page: Page, baseURL: string | undefined, path: string, size = { width: 1440, height: 900 }): Promise<string[]> {
  await watch({ page, baseURL });
  const asked: string[] = [];
  await page.route('**/replays.json', (route) => route.fulfill({ json: [entry('old', 'Old one', '2026-02-01T10:00:00Z'), entry('my shop', 'My Shop', '2026-03-01T10:00:00Z')] }));
  await page.route('**/replays/**', (route) => {
    asked.push(new URL(route.request().url()).pathname);
    return route.fulfill({ json: replay });
  });
  await page.setViewportSize(size);
  await page.goto(path);
  return asked;
}

test('the library shows every repo, the latest first, and opens one', async ({ page, baseURL }) => {
  await open(page, baseURL, '/');
  await expect(page.locator('h2')).toHaveText(['My Shop', 'Old one']);
  await expect(page.getByText('Sells <b>things</b>')).toHaveCount(2);
  await expect(page.locator('.poster canvas')).toHaveCount(2);
  // The 3D views they were copied from are gone.
  await expect(page.locator('canvas')).toHaveCount(2);
  await page.getByRole('link', { name: 'My Shop' }).click();
  await expect(page.locator('#home')).toHaveText('My Shop');
  await expect(page).toHaveTitle('My Shop · Holoscape');
});

test('a screen gets the map that was laid out for it', async ({ page, baseURL }) => {
  const wide = await open(page, baseURL, '/player.html?repo=my%20shop');
  await expect(page.locator('#play[aria-label]')).toBeVisible();
  expect(wide).toEqual(['/replays/my%20shop/wide.json']);
});

test('a phone gets the tall map', async ({ page, baseURL }) => {
  const tall = await open(page, baseURL, '/player.html?repo=my%20shop', { width: 390, height: 760 });
  await expect(page.locator('#play[aria-label]')).toBeVisible();
  expect(tall).toEqual(['/replays/my%20shop/tall.json']);
});

test('the library chooses the layers that every map opens with', async ({ page, baseURL }) => {
  await open(page, baseURL, '/');
  await expect(page.locator('.poster canvas')).toHaveCount(2);
  // Without a repo on this machine there is nothing to choose.
  await expect(page.locator('#layers')).toBeHidden();
  await page.route('**/replays.json', (route) => route.fulfill({ json: [{ ...entry('my shop', 'My Shop', '2026-03-01T10:00:00Z'), live: true }] }));
  await page.reload();
  const badge = page.locator('#library .live');
  await expect(badge).toBeVisible();
  await page.getByRole('button', { name: 'Live' }).click();
  await expect(badge).toBeHidden();
  await page.getByRole('link', { name: 'My Shop' }).click();
  await expect(page.getByRole('button', { name: 'Live', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('time')).toHaveText(/2026/);
});
