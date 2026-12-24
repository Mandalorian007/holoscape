/** For Node: reads git, drafts maps, keeps the library and serves it. */
export { addRepo, defaultHome, type AddOptions, type Added } from './library.ts';
export { serve, type ServeOptions } from './serve.ts';
export { watchRepo, type WatchOptions, type Watcher } from './watch.ts';
export { build, readPast, type Built, type Past } from '../history/build.ts';
export { draft, draftGone, type Draft } from '../map/draft.ts';
