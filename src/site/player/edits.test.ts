import { expect, test } from 'vitest';
import { madeUpReplay } from '../../../test/replay.ts';
import { shortName } from '../../atlas/names.ts';
import { editsOf, notesAt, notesDuring } from './edits.ts';
import { filmOf } from '../../replay/film.ts';

const replay = madeUpReplay();

test('a file is named so that it can be told apart', () => {
  expect(shortName('lib/planner.ts')).toBe('planner.ts');
  expect(shortName('app/rosters/page.tsx')).toBe('rosters/page.tsx');
  expect(shortName('app/rosters/[id]/page.tsx')).toBe('rosters/[id]/page.tsx');
  expect(shortName('index.ts')).toBe('index.ts');
});

test('at rest, the files of the step', () => {
  expect(notesAt(replay, 3, 4)).toEqual([{ item: 'shop.cart', file: 'cart.ts', added: 30, removed: 10, more: 0, opacity: 1 }]);
  expect(notesAt(replay, 3, 0)).toEqual([]);
  expect(notesAt(replay, -1, 4)).toEqual([]);
});

test('while playing, a file appears with its step, fades and goes', () => {
  const { pace } = filmOf(replay);
  const start = pace.starts.at(-1)!;
  const at = (age: number) => notesDuring(replay, pace, start + age, 1, 4).find((n) => n.item === 'mail.sender')?.opacity;
  expect(at(0)).toBe(1);
  expect(at(2)).toBeGreaterThan(0);
  expect(at(2)).toBeLessThan(1);
  expect(at(2.3)).toBeUndefined();
});

test('edits of an item run from the latest back, and stop at the step on show', () => {
  expect(editsOf(replay, new Set(['shop.cart']), 5).map((e) => e.step)).toEqual([3, 0]);
  expect(editsOf(replay, new Set(['shop.cart', 'shop.orders']), 9).map((e) => e.step)).toEqual([6, 3, 2, 0]);
});
