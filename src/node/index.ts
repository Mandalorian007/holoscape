/** For Node: reads git, grows maps, keeps the library, follows live work and serves it all. */
export { addRepo, defaultHome, type AddOptions, type Added } from './library.ts';
export { followRepo, type FollowOptions, type Follower } from './live.ts';
export { serve, type ServeOptions } from './serve.ts';
export { watchRepo, type WatchOptions, type Watcher } from './watch.ts';
export { build, readPast, type Built, type Past } from '../history/build.ts';
