import { expect, test } from 'vitest';
import { layersIn, toggled } from './layers.ts';

test('both layers are on until someone chooses', () => {
  expect(layersIn(null)).toEqual({ history: true, live: true });
  expect(layersIn('nonsense')).toEqual({ history: true, live: true });
  expect(layersIn('live')).toEqual({ history: false, live: true });
  expect(layersIn('history')).toEqual({ history: true, live: false });
});

test('the map is never left without a layer', () => {
  expect(toggled({ history: true, live: true }, 'live')).toEqual({ history: true, live: false });
  expect(toggled({ history: true, live: false }, 'history')).toEqual({ history: false, live: true });
  expect(toggled({ history: false, live: true }, 'live')).toEqual({ history: true, live: false });
});
