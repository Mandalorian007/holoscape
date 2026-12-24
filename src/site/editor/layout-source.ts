import type { Atlas } from '../../atlas/types.ts';
import { layout, type Lock } from '../../layout/index.ts';
import type { Scene } from '../../layout/types.ts';

/** Lays out successive edits of one atlas, so what is already placed stays where it is. */
export function layoutSource(): (atlas: Atlas) => Scene {
  let lock: Lock | undefined;
  return (atlas) => {
    const result = layout(atlas, lock);
    lock = result.lock;
    return result.scene;
  };
}
