import { expect, test } from 'vitest';
import { madeUpReplay } from '../../test/replay.ts';
import { stateAt } from '../replay/index.ts';
import { filmOf, frameAt } from './film.ts';

const replay = madeUpReplay();
const film = filmOf(replay);
const last = replay.steps.length - 1;

test('every coming and going of a domain is marked, with its color', () => {
  const color = (id: string) => replay.scene.islands.find((i) => i.id === id)!.color;
  expect(film.marks.map(({ step, colors }) => [step, colors])).toEqual([
    [0, [color('shop')]],
    [1, [color('fax')]],
    [4, [color('bank')]],
    [5, [color('fax')]],
    [8, [color('mail')]],
  ]);
});

test('only long pauses are pointed out', () => {
  expect([...film.gaps]).toEqual([[7, '4 months later']]);
});

test('a long history is held to 80 seconds', () => {
  const steps = Array.from({ length: 2000 }, () => replay.steps[3]!);
  expect(filmOf({ ...replay, steps: [...replay.steps, ...steps] }).pace.seconds).toBeCloseTo(80);
  expect(film.pace.seconds).toBeLessThan(80);
});

test('the camera is only ever asked for more, until an island goes for good, and always for everything on the map', () => {
  const gone = replay.islands['fax']!.spans.at(-1)![1]!;
  let before: string[] = [];
  for (let step = 0; step <= last; step++) {
    const frame = frameAt(film, step);
    const boxes = frame.map((b) => JSON.stringify(b));
    if (step === gone + 1) expect(frame).toHaveLength(before.length - 1);
    else expect(boxes).toEqual(expect.arrayContaining(before));
    before = boxes;
    const [left, right] = [Math.min(...frame.map((b) => b.x - b.w / 2)), Math.max(...frame.map((b) => b.x + b.w / 2))];
    const { islands, bridges } = stateAt(replay, step).scene;
    for (const x of [...islands.flatMap((i) => [i.x - i.w / 2, i.x + i.w / 2]), ...bridges.flatMap((b) => b.points.map((p) => p[0]))]) {
      expect(x).toBeGreaterThanOrEqual(left - 1e-6);
      expect(x).toBeLessThanOrEqual(right + 1e-6);
    }
  }
});

test('the opening starts on the first island and takes in its neighbors one by one', () => {
  const shop = replay.scene.islands.find((i) => i.id === 'shop')!;
  expect(film.opening).toBe(0);
  const counts = [0, 0.3, 0.6, 0.99, 1].map((reveal) => frameAt(film, 1, reveal).length);
  expect(frameAt(film, 1, 0)).toMatchObject([{ x: shop.x, z: shop.z }]);
  expect(counts).toEqual(counts.toSorted((a, b) => a - b));
  expect(counts.at(-1)).toBe(2);
});
