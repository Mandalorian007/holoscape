import type { Atlas } from '../../src/atlas/types.ts';
import type { Scene } from '../../src/layout/types.ts';
import { mount } from '../../src/view/index.ts';

// Recorded layouts, so a change to the layout does not change these pictures.
const scenes = import.meta.glob<{ atlas: Atlas; scene: Scene }>('./scenes/*.json', { import: 'default', eager: true });

const show = () => mount(document.body).update(scenes[`./scenes/${location.hash.slice(1)}.json`]!);

// With `?wait` the test decides when to start.
if (location.search === '?wait') document.addEventListener('start', show);
else show();
