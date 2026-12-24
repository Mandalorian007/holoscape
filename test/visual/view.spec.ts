import { expect, test, type Page } from '@playwright/test';
import { idle, watch } from './watch.ts';

const LAPTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

/** Where these sit in the laptop pictures. */
const CHECKOUT = [760, 400] as const;
const SEARCH = [620, 390] as const;

test.beforeEach(watch);

/** With reduced motion everything lands at once, so the picture depends on nothing but the recorded scene. */
async function open(page: Page, scene: string, size: { width: number; height: number }) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize(size);
  await page.goto(`/test/visual/page.html#${scene}`);
  await idle(page);
}

test('laptop', async ({ page }) => {
  await open(page, 'food-delivery', LAPTOP);
  await expect(page).toHaveScreenshot('laptop.png');
});

test('phone', async ({ page }) => {
  await open(page, 'food-delivery', PHONE);
  await expect(page).toHaveScreenshot('phone.png');
});

test('large system', async ({ page }) => {
  await open(page, 'business-system', LAPTOP);
  await expect(page).toHaveScreenshot('large.png');
});

test('large system, focused', async ({ page }) => {
  await open(page, 'business-system', LAPTOP);
  await page.mouse.click(...SEARCH);
  await idle(page);
  await expect(page).toHaveScreenshot('large-focused.png');
});

test('annex and causeway', async ({ page }) => {
  await open(page, 'annex', LAPTOP);
  await expect(page).toHaveScreenshot('annex.png');
});

test('focused, then cleared', async ({ page }) => {
  await open(page, 'food-delivery', LAPTOP);
  const whole = await page.screenshot();
  await page.mouse.click(...CHECKOUT);
  await idle(page);
  await expect(page).toHaveScreenshot('focused.png');
  await page.mouse.click(5, 5);
  await idle(page);
  expect(await page.screenshot()).toEqual(whole);
});

test('halfway through arriving', async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await page.clock.install({ time: 0 });
  await page.goto('/test/visual/page.html?wait#food-delivery');
  await page.clock.pauseAt(60_000);
  await page.evaluate(() => document.dispatchEvent(new Event('start')));
  // The first drawing waits for the element's size, which arrives in real time.
  await expect.poll(() => page.evaluate(() => document.querySelector('canvas')!.width)).toBe(LAPTOP.width);
  // A fixed number of frames. The pauses give the text library's worker real time to answer.
  for (let i = 0; i < 190; i++) {
    await page.clock.runFor(16);
    if (i < 20) await page.waitForTimeout(100);
  }
  await expect(page).toHaveScreenshot('halfway.png');
});

test('slow frames do not slow the animation down', async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await page.clock.install({ time: 0 });
  await page.goto('/test/visual/page.html?wait#food-delivery');
  await page.clock.pauseAt(60_000);
  await page.evaluate(() => document.dispatchEvent(new Event('start')));
  // Ten seconds at one frame every half second.
  for (let i = 0; i < 20; i++) {
    await page.clock.fastForward(500);
    await page.waitForTimeout(100);
  }
  await expect(page).toHaveScreenshot('laptop.png');
});

test('an idle view draws nothing', async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await page.goto('/test/visual/page.html#food-delivery');
  const settled = await idle(page);
  await page.mouse.move(500, 400);
  await page.mouse.move(700, 450);
  await page.waitForTimeout(2000);
  expect(await page.evaluate(() => window.work)).toBe(settled);
});

test('island names on a phone never overlap', async ({ page }) => {
  await open(page, 'business-system', PHONE);
  const boxes = await page.locator('canvas + div > div').evaluateAll((tags) =>
    tags
      .filter((tag) => getComputedStyle(tag).visibility === 'visible')
      .map((tag) => tag.getBoundingClientRect())
      .map(({ left, right, top, bottom }) => ({ left, right, top, bottom })),
  );
  expect(boxes.length).toBeGreaterThanOrEqual(16);
  const clash = boxes.some((a, i) =>
    boxes.slice(i + 1).some((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom),
  );
  expect(clash).toBe(false);
});

test('"Show everything" brings the whole picture back', async ({ page }) => {
  await open(page, 'food-delivery', LAPTOP);
  const whole = await page.screenshot();
  const back = page.getByRole('button', { name: 'Show everything' });
  await expect(back).toBeHidden();
  await page.mouse.move(700, 420);
  await page.mouse.wheel(0, -600);
  await idle(page);
  await expect(page).toHaveScreenshot('zoomed.png');
  await back.click();
  await page.mouse.move(0, 0);
  await idle(page);
  expect(await page.screenshot()).toEqual(whole);
});

test('the editor redraws on typing, lists problems and fits a phone', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto('/editor.html');
  await page.locator('#editor').fill('shop\n  api cart\n  nonsense\n');
  await expect(page.locator('#problems li')).not.toHaveCount(0);
  await expect(page.locator('canvas')).toHaveAttribute('aria-label', /1 domains/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(PHONE.width);
});
