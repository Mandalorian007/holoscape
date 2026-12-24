import { shortName } from '../atlas/names.ts';
import { layout, type Lock } from '../layout/index.ts';
import type { Scene } from '../layout/types.ts';
import type { Note, Update } from '../view/index.ts';
import type { Lane, Live, LiveFile } from './types.ts';

/** How long ago an edit was counts by this many milliseconds: after each, about a third of its glow is left. */
const COOLING = 40_000;
/** Work that has not been touched for this long is waiting, not going on. */
export const RECENT = 90_000;
/** A part keeps running this long after an edit. */
const RUNNING = 45_000;
/** Work this old was left lying. It does not compete with what goes on today. */
export const STALE = 86_400_000;
/** What is left of the glow once it has cooled down. Uncommitted work stays clearly lit. */
const REST = { uncommitted: 0.45, committed: 0.2, stale: 0.1 };

export interface LiveOptions {
  /** Width ÷ height of the screen. */
  shape?: number;
  /** Where things already are. Not needed when the work comes with places. */
  lock?: Lock;
}

export interface LivePicture {
  /** For `view.update`. */
  update: Update;
  /** For `view.note`. */
  notes: Note[];
}

/**
 * Turns the work in a repo into pictures. Keeps places between calls: parts come and go, and nothing else moves until the map is put in order.
 * `now` is the time on the clock of the machine that holds the repo; the picture fades with it. `lane` shows one worktree alone.
 */
export function livePictures({ lock, shape }: LiveOptions = {}): (live: Live, now?: number, lane?: string, most?: number) => LivePicture {
  let drawn = '';
  let places: string | undefined;
  let scene: Scene = { islands: [], items: [], bridges: [], causeways: [] };
  return (live, now = live.now, lane, most = 5) => {
    const signature = JSON.stringify(live.atlas);
    let renamed: Record<string, string> | undefined;
    if (live.places && live.places.id !== places) {
      // The map was put in order, or this is the first picture.
      if (places !== undefined && live.places.before === places) renamed = live.places.renamed;
      if (places !== undefined || !lock) lock = (shape ?? 1) < 1 ? live.places.tall : live.places.wide;
      places = live.places.id;
      drawn = '';
    }
    if (signature !== drawn) {
      ({ scene, lock } = layout(live.atlas, lock, shape));
      drawn = signature;
    }
    const lanes = live.lanes.filter((l) => lane === undefined || l.id === lane);
    const activity = new Map<string, number>();
    const working = new Set<string>();
    const edits = new Map<string, { file: LiveFile; lane: Lane }[]>();
    for (const lane of lanes) {
      for (const file of lane.files) {
        for (const key of file.items) {
          if (!file.committed && now - file.at < RUNNING) working.add(key);
          activity.set(key, Math.max(activity.get(key) ?? 0, glowOf(file, now)));
          edits.set(key, [...(edits.get(key) ?? []), { file, lane }]);
        }
      }
    }
    const several = lanes.filter((l) => l.files.length).length > 1;
    const notes = [...edits]
      .map(([item, all]) => ({ item, all: all.filter(({ file }) => !file.committed).sort((a, b) => b.file.at - a.file.at) }))
      .filter(({ all }) => all.length)
      .sort((a, b) => b.all[0]!.file.at - a.all[0]!.file.at)
      .slice(0, most)
      .map(({ item, all }): Note => {
        const { file, lane } = all[0]!;
        const { path, added, removed, at } = file;
        return { item, file: shortName(path), added, removed, more: all.length - 1, opacity: now - at < RECENT ? 1 : 0.6, ...(several && { by: lane.name }) };
      });
    const largest = Math.max(1, live.places?.largest ?? 0, ...Object.values(live.lines));
    return {
      update: {
        atlas: live.atlas,
        ...(renamed && { renamed }),
        scene,
        activity,
        working,
        sizes: new Map(Object.entries(live.lines).map(([key, n]) => [key, Math.sqrt(n / largest)])),
        ghosts: new Set(live.planned),
      },
      notes,
    };
  };
}

function glowOf({ at, committed }: LiveFile, now: number): number {
  const rest = now - at > STALE ? REST.stale : committed ? REST.committed : REST.uncommitted;
  // In steps, so that the picture is only drawn again when there is a difference to see.
  return Math.round((rest + (1 - rest) * Math.exp(-Math.max(0, now - at) / COOLING)) * 50) / 50;
}
