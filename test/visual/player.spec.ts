import { expect, test, type Page } from '@playwright/test';
import { madeUpReplay } from '../replay.ts';
import { idle, watch } from './watch.ts';

const LAPTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 760 };

const replay = madeUpReplay();
const last = replay.steps.length - 1;

test.beforeEach(async ({ page, baseURL }) => {
  await watch({ page, baseURL });
  await page.route('**/replay.json', (route) => route.fulfill({ json: replay }));
});

async function open(page: Page, size = LAPTOP) {
  await page.setViewportSize(size);
  await page.goto('/player.html');
  // Keys and buttons work once the replay is loaded.
  await expect(page.locator('#play[aria-label], #trouble')).toBeVisible();
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const scrubber = (page: Page) => page.getByRole('slider');
const stepOf = async (page: Page) => Number(await scrubber(page).getAttribute('aria-valuenow'));
const picture = async (page: Page) => {
  await idle(page);
  return page.locator('#picture').screenshot();
};
const press = async (page: Page, key: string, times = 1) => {
  for (let i = 0; i < times; i++) await page.keyboard.press(key);
};

test('playing to a point and jumping there from either side give the same picture', async ({ page }) => {
  await open(page);
  await expect.poll(() => stepOf(page)).toBeGreaterThanOrEqual(5);
  await page.keyboard.press('Space');
  await expect(button(page, 'Play')).toBeVisible();
  const step = await stepOf(page);
  expect(step).toBeLessThan(last);
  const played = await picture(page);

  await press(page, 'End');
  await press(page, 'ArrowLeft', last - step);
  expect(await stepOf(page)).toBe(step);
  expect(await picture(page)).toEqual(played);

  await press(page, 'Home');
  await press(page, 'ArrowRight', step);
  expect(await stepOf(page)).toBe(step);
  expect(await picture(page)).toEqual(played);
});

test('the film ends at rest, as if jumped there, and starts again', async ({ page }) => {
  await open(page);
  await button(page, '4×').click();
  await expect(button(page, 'Play again')).toBeVisible();
  await expect(page.locator('canvas').first()).toHaveAttribute('aria-label', 'Architecture map: 3 domains, 4 items');
  await expect(page.locator('time')).toHaveText('Jun 12, 2026');
  await expect(page.locator('#subject')).toHaveText('Fix a typo');
  const played = await picture(page);
  await press(page, 'Home');
  await press(page, 'End');
  expect(await picture(page)).toEqual(played);

  await button(page, 'Play again').click();
  await expect(button(page, 'Pause')).toBeVisible();
  await expect.poll(() => stepOf(page)).toBeLessThan(last);
});

test('buttons, keys, the scrubber and the marks', async ({ page }) => {
  await open(page);
  await button(page, 'Pause').click();
  const paused = await scrubber(page).getAttribute('aria-valuetext');
  await page.waitForTimeout(1000);
  expect(await scrubber(page).getAttribute('aria-valuetext')).toBe(paused);

  await button(page, '2×').click();
  await expect(button(page, '2×')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, '1×')).toHaveAttribute('aria-pressed', 'false');

  await button(page, 'New domain: Mail, with Sender').click();
  expect(await stepOf(page)).toBe(8);
  await expect(page.locator('#caption')).toHaveText('New domain: Mail, with Sender');
  await expect(page.locator('#caption')).not.toHaveClass('off');

  const { x, y, width, height } = (await scrubber(page).boundingBox())!;
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x - 50, y);
  expect(await stepOf(page)).toBe(0);
  await page.mouse.move(x + width + 50, y);
  expect(await stepOf(page)).toBe(last);
  await page.mouse.up();
  await expect(button(page, 'Play again')).toBeVisible();
});

test('subjects are shown as they are, never run as HTML', async ({ page }) => {
  await open(page);
  await press(page, 'Home');
  await press(page, 'ArrowRight', 2);
  await expect(page.locator('#subject')).toHaveText('Keep <b id="injected">orders</b> & more');
  await expect(page.locator('#injected')).toHaveCount(0);
});

test('with reduced motion the finished map waits', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await expect(button(page, 'Play again')).toBeVisible();
  expect(await stepOf(page)).toBe(last);
});

test('a domain can be selected while playing', async ({ page }) => {
  await open(page);
  await press(page, 'Home');
  await idle(page);
  const { x, y, width, height } = (await page.locator('#picture').boundingBox())!;
  await page.keyboard.press('Space');
  // At first there is one island, so that is what is in the middle.
  await page.mouse.click(x + width / 2, y + height / 2);
  await expect(page.locator('#details').getByRole('heading')).toHaveText(/Shop|Cart/);
  await expect.poll(() => stepOf(page)).toBeGreaterThanOrEqual(1);
  await expect(button(page, 'Pause')).toBeVisible();
  await page.keyboard.press('Space');
  const selected = await picture(page);
  await page.keyboard.press('Escape');
  expect(await picture(page)).not.toEqual(selected);
});

/** The bounds of every name tag on the map, and of the room the map has. */
const framing = (page: Page) =>
  page.evaluate(() => {
    const box = (e: Element) => {
      const { left, top, right, bottom } = e.getBoundingClientRect();
      return { left, top, right, bottom };
    };
    const tags = [...document.querySelectorAll('#picture canvas + div > div')].filter((e) => getComputedStyle(e).visibility === 'visible').map(box);
    return { free: box(document.querySelector('#free')!), tags };
  });
const inside = async (page: Page) => {
  await idle(page);
  const { free, tags } = await framing(page);
  expect(tags.length).toBeGreaterThan(0);
  for (const tag of tags) {
    expect(tag.left).toBeGreaterThanOrEqual(free.left);
    expect(tag.right).toBeLessThanOrEqual(free.right);
    expect(tag.top).toBeGreaterThanOrEqual(free.top);
    expect(tag.bottom).toBeLessThanOrEqual(free.bottom);
  }
};

test('the camera shows everything by itself, until it is moved', async ({ page }) => {
  await open(page);
  await press(page, 'End');
  const whole = await picture(page);
  const back = button(page, 'Show everything');
  for (const way of ['button', 'f', '0']) {
    await press(page, 'Home');
    await idle(page);
    await expect(back).toBeHidden();
    await page.mouse.move(700, 420);
    await page.mouse.wheel(0, 200);
    await expect(back).toBeVisible();
    await press(page, 'End');
    expect(await picture(page)).not.toEqual(whole);
    if (way === 'button') await back.click();
    else await press(page, way);
    await page.mouse.move(0, 0);
    await expect(back).toBeHidden();
    expect(await picture(page)).toEqual(whole);
  }
});

// Small enough for names to be tags, which can be measured.
for (const [name, size] of Object.entries({ 'small window': { width: 900, height: 560 }, phone: PHONE, 'phone on its side': { width: 844, height: 390 } })) {
  test(`legend and details never cover the map: ${name}`, async ({ page }) => {
    await open(page, size);
    await press(page, 'End');
    const legend = page.locator('#legend');
    if (await legend.isHidden()) await button(page, 'Legend').click();
    await expect(legend).toBeVisible();
    await inside(page);
    // A name lies on what it names, or right beside it. Whatever is picked, the rest stays in view.
    for (const { left, right, top, bottom } of (await framing(page)).tags) {
      if (await page.locator('#details').isVisible()) break;
      await page.mouse.click((left + right) / 2, (top + bottom) / 2);
    }
    await expect(page.locator('#details')).toBeVisible();
    await expect(button(page, 'Show everything')).toBeHidden();
    await inside(page);
    const room = (await page.locator('#free').boundingBox())!;
    for (const part of ['#legend', '#details', '#bar']) {
      const box = (await page.locator(part).boundingBox())!;
      expect(box.x >= room.x + room.width || box.y >= room.y + room.height, part).toBe(true);
      const main = (await page.locator('main').boundingBox())!;
      expect(box.y + box.height, part).toBeLessThanOrEqual(main.y + main.height);
    }
  });
}

test('the choice to hide the legend is kept', async ({ page }) => {
  await open(page);
  await expect(page.locator('#legend')).toBeVisible();
  await button(page, 'Legend').click();
  await open(page);
  await expect(page.locator('#legend')).toBeHidden();
  await expect(button(page, 'Legend')).toHaveAttribute('aria-expanded', 'false');
});

test('the legend works in a browser that stores nothing', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('blocked');
      },
    }),
  );
  await open(page);
  await button(page, 'Legend').click();
  await expect(page.locator('#legend')).toBeHidden();
});

for (const [name, size] of Object.entries({ laptop: LAPTOP, phone: PHONE, 'small phone': { width: 320, height: 568 }, 'phone on its side': { width: 760, height: 360 } })) {
  test(`nothing overlaps: ${name}`, async ({ page }) => {
    await open(page, size);
    await press(page, 'Home');
    // The step with the longest subject.
    await press(page, 'ArrowRight', 6);
    const parts = ['#when', '#subject', '#caption', '#free', '#bar', '#marks', '#scrubber', '#play', '#save', '#speeds'];
    const boxes = await Promise.all(parts.map(async (part) => ({ part, ...(await page.locator(part).boundingBox())! })));
    for (const a of boxes) {
      expect(a.x, a.part).toBeGreaterThanOrEqual(0);
      expect(a.x + a.width, a.part).toBeLessThanOrEqual(size.width);
      expect(a.y + a.height, a.part).toBeLessThanOrEqual(size.height);
      for (const b of boxes.slice(boxes.indexOf(a) + 1)) {
        const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
        expect(apart, `${a.part} and ${b.part}`).toBe(true);
      }
    }
    for (const thumb of await page.locator('#play, #save, #speeds button').all()) {
      const { width, height } = (await thumb.boundingBox())!;
      expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
    }
    const share = boxes.find((b) => b.part === '#free')!.height / size.height;
    if (size === PHONE) expect(share).toBeGreaterThan(0.55);
    expect(await page.locator('#subject').evaluate((e) => e.clientHeight)).toBe(20);
  });
}

for (const [name, size] of Object.entries({ laptop: LAPTOP, phone: PHONE })) {
  test(`edited files are named on the map and listed for what is picked: ${name}`, async ({ page }) => {
    await open(page, size);
    await press(page, 'Home');
    await press(page, 'ArrowRight', 3);
    await idle(page);
    const note = page.locator('#picture').getByText('cart.ts', { exact: true });
    await expect(note).toBeVisible();
    await expect(page.locator('#picture').getByText('+30', { exact: true })).toBeVisible();

    // Straight below the note is the item it is about.
    const beam = (await note.locator('xpath=..').locator('i').boundingBox())!;
    await page.mouse.click(beam.x + 1, beam.y + beam.height + 22);
    const details = page.locator('#details');
    await expect(details.getByRole('heading')).toHaveText('Cart');
    await expect(details).toContainText('Page · 140 lines');
    await expect(details.getByRole('listitem')).toHaveCount(2);
    await expect(details.getByRole('listitem').first()).toContainText('src/shop/cart.ts+30−10');
    await press(page, 'ArrowLeft', 3);
    await expect(details.getByRole('listitem')).toHaveCount(1);

    await button(page, 'Close details').click();
    await expect(details).toBeHidden();
  });
}

test('the legend explains the kinds in use, and no others', async ({ page }) => {
  await open(page);
  await expect(page.locator('#legend li')).toHaveText(['Page', 'API', 'Database', 'Job']);
  const words = page.locator('#legend p');
  await expect(words).toContainText('Taller: more code.');
  const room = await page.locator('#free').boundingBox();
  await button(page, 'Database').hover();
  await expect(words).toHaveText('Database: stored data.');
  // Reading the legend never moves the map.
  expect(await page.locator('#free').boundingBox()).toEqual(room);
  await page.mouse.move(0, 0);
  await expect(words).toContainText('Taller: more code.');
  await open(page, PHONE);
  await expect(page.locator('#legend')).toBeHidden();
  await button(page, 'Legend').click();
  await expect(page.locator('#legend')).toBeVisible();
});

test('the film can be saved as a video, or cancelled', async ({ page }) => {
  await open(page);
  await button(page, '4×').click();
  await button(page, 'Save as video').click();
  await expect(button(page, 'Play')).toBeVisible();
  await expect(button(page, 'Save as video')).toBeDisabled();
  await button(page, 'Cancel').click();
  await expect(page.locator('#saving')).toBeHidden();
  await expect(page.locator('canvas')).toHaveCount(2);

  const download = page.waitForEvent('download', { timeout: 80_000 });
  await button(page, 'Save as video').click();
  expect((await download).suggestedFilename()).toMatch(/^replay\.(mp4|webm)$/);
  const video = await page.getByRole('link', { name: 'Download' }).evaluate(async (link: HTMLAnchorElement) => {
    const video = document.createElement('video');
    video.muted = true;
    video.src = link.href;
    await new Promise((done, fail) => Object.assign(video, { onloadeddata: done, onerror: fail }));
    video.currentTime = video.duration - 0.5;
    await new Promise((done) => (video.onseeked = done));
    const canvas = new OffscreenCanvas(video.videoWidth, video.videoHeight);
    const context = canvas.getContext('2d')!;
    context.drawImage(video, 0, 0);
    // The bright pixels in the part where only the map is.
    const { data } = context.getImageData(700, 200, 900, 600);
    const bright = data.filter((value, i) => i % 4 === 2 && value > 90).length;
    return { width: video.videoWidth, height: video.videoHeight, duration: video.duration, bright };
  });
  expect(video).toMatchObject({ width: 1920, height: 1080 });
  expect(video.duration).toBeGreaterThan(3.5);
  expect(video.bright).toBeGreaterThan(5000);
  await button(page, 'Close').click();
  await expect(page.locator('#saving')).toBeHidden();
});

test('a missing replay says so', async ({ page }) => {
  await page.route('**/replay.json', (route) => route.fulfill({ status: 404 }));
  await open(page);
  await expect(page.getByText('This replay could not be loaded.')).toBeVisible();
});
