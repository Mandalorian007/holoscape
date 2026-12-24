# Embedding

The package has three entry points. It is not on npm yet: until then, run `pnpm pack` in a clone and install the `.tgz` file.

| Import | Runs in | Holds |
| --- | --- | --- |
| `holoscape` | anywhere | Maps, layout and replays, as plain data |
| `holoscape/view` | browsers with WebGL 2 | The 3D view |
| `holoscape/node` | Node 22 or later | Reading git, drafting maps, the library and its server |

The API may change between versions before 1.0.

## Show a map

```ts
import { layout, parseAtlas } from 'holoscape';
import { mount } from 'holoscape/view';

const { atlas, problems } = parseAtlas(text);
const { scene, lock } = layout(atlas);

const view = mount(element, { onSelect: (key) => console.log(key) });
view.update({ atlas, scene });
```

The view fills `element`, so give that a size. `problems` lists lines that were skipped, with their numbers.

## Keep places when the map changes

`layout` returns a **lock**: where everything is. Pass it back in, and nothing that is already on the map moves.

```ts
const next = parseAtlas(newText).atlas;
const { scene, lock: newLock } = layout(next, lock);
view.update({ atlas: next, scene }); // Animates only the difference.
```

Store it with `formatLock(lock)` and read it with `parseLock(text)`. Without a lock everything is laid out fresh. Then a third argument gives the shape to aim for, as width ÷ height: `layout(atlas, undefined, 0.8)` for a phone.

## Show activity

```ts
view.update({ atlas, scene, activity: new Map([['orders.checkout', 1]]) });
view.note([{ item: 'orders.checkout', file: 'cart.ts', added: 12, removed: 3, more: 0, opacity: 1 }]);
```

`activity` makes parts glow, from 0 to 1. `note` shows tags for edited files. Your program can supply both, or let Holoscape watch a repo.

## Show live work

On the machine with the repo:

```ts
import { watchRepo } from 'holoscape/node';

const watcher = watchRepo('../shop', {
  map: 'shop.atlas', // Only used when the repo has no holoscape.atlas of its own.
  onChange: (live) => socket.send(JSON.stringify(live)),
  onError: (error) => console.error(error.message),
});
// Someone new: watcher.latest(). Nobody left: watcher.close().
```

`live` is the whole state, as plain JSON: the map, and for each worktree its branch, last commit and changed files. It holds paths and line counts, no code. Send it over whatever connection you have.

In the browser:

```ts
import { livePictures, type Live } from 'holoscape';

const picture = livePictures({ shape: element.clientWidth / element.clientHeight });
let live: Live | undefined;
let ahead = 0; // Between the two clocks.

socket.onmessage = ({ data }) => {
  live = JSON.parse(data) as Live;
  ahead = live.now - Date.now();
};
setInterval(() => {
  if (!live) return;
  const { update, notes } = picture(live, Date.now() + ahead);
  view.update(update);
  view.note(notes);
}, 1000);
```

The glow cools down with time, which is why it is drawn again each second. To keep the places of a replay, pass `{ lock: replay.lock }`. A third argument, the `id` of a worktree, shows that one alone.

## Show a replay

```ts
import { picturesOf, type Replay } from 'holoscape';

const replay: Replay = await (await fetch('/replay.json')).json();
const picture = picturesOf(replay);
view.update(picture(0));
view.update(picture(replay.steps.length - 1));
```

`replay.steps[i]` has the date, subject and changes of each step. `pace` and `stepAt` turn a running time into steps, at a speed that gives busy days more room. The player page itself is not a component. To have all of it, run `holoscape open` and link to it.

## The view

| Method | |
| --- | --- |
| `update({ atlas, scene, activity?, sizes?, ghosts?, frame?, jump?, speed? })` | Shows a state. `jump` skips the animation, `sizes` sets heights from 0 to 1, `ghosts` are parts to draw as outlines, `frame` lists the places to keep in view |
| `note(notes)` | Replaces the file tags |
| `select(key \| null)` | Lights a part (`orders.checkout`) or an island (`orders`) and what it connects to |
| `cover({ top, right, bottom })` | Keeps the map clear of your own controls, in pixels |
| `setTheme(theme)` | |
| `resize()` | Only needed if the element changes size unseen |
| `dispose()` | Frees everything |

With `prefers-reduced-motion`, changes show at once.

## Themes

```ts
import { filmTheme, mount } from 'holoscape/view';

mount(element, { theme: { ...filmTheme, background: '#101014' } });
```

A theme is a plain object with colors, light, glass and speeds. [theme.ts](../src/view/theme.ts) explains each value.

## In Node

```ts
import { addRepo, serve } from 'holoscape/node';

const added = await addRepo('../shop', { map: 'shop.atlas', home: './maps' });
console.log(added.placed, added.problems);
const { url, server } = await serve({ home: './maps' });
```

Without `map` and without a `holoscape.atlas` in the repo, `addRepo` starts Claude Code the first time, see [privacy](privacy.md). To build a replay without the library, use `build(readPast(repo), atlasText)`: its `wide` and `tall` are replays.

## Bundlers

The view brings its font as a file, addressed with `new URL('…', import.meta.url)`. Vite is tested, in development and built. Other bundlers that support that form should work too. [Three.js](https://threejs.org) and [troika-three-text](https://github.com/protectwise/troika/tree/main/packages/troika-three-text) are installed along.
