/** The core: maps, layout and replays as plain data. Runs in browsers and in Node, and touches neither. */
export { parseAtlas } from './atlas/parse.ts';
export { displayName } from './atlas/names.ts';
export { KINDS, type Atlas, type Domain, type Item, type ItemKind, type Kind, type Link, type ParseResult, type Problem } from './atlas/types.ts';
export { formatLock, layout, parseLock, tidyBridges, type Lock } from './layout/index.ts';
export type { LayoutResult, PlacedBridge, PlacedCauseway, PlacedIsland, PlacedItem, Point, Scene } from './layout/types.ts';
export * from './replay/index.ts';
export * from './live/index.ts';
export { picturesOf } from './replay/film.ts';
