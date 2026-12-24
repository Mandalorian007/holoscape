# Embedding

Use the map in your own page or tool. The package has three entry points.

```sh
npm install holoscape
```

| Import | Runs in | Holds |
| --- | --- | --- |
| `holoscape` | anywhere | Maps, layout, replays and live pictures, as plain data |
| `holoscape/view` | browsers with WebGL 2 | The 3D view |
| `holoscape/node` | Node 22 or later | Reading git, growing maps, following live work, the library and its server |

The API may change between versions before 1.0.

## Which way in

| You want | Take |
| --- | --- |
| The finished page, with timeline, details and switches | [Link to it or frame it](#use-the-finished-page) |
| A picture of a system you describe yourself | [Show a map](#show-a-map) |
| A repo's history in your own page | [Show a replay](#show-a-replay) |
| The work in a repo as it happens | [Show live work](#show-live-work) |
| Both, with a switch | [History and live together](#history-and-live-together) |

## Use the finished page

`serve` runs the same pages as `holoscape open`:

```ts
import { addRepo, serve } from 'holoscape/node';

await addRepo('../shop', { home: './maps' });
const { url } = await serve({ home: './maps', port: 4620 });
```

```html
<iframe src="http://127.0.0.1:4620/player.html?repo=shop&layers=live"></iframe>
```

[The address](cli.md#links-to-a-map) says which layers are on. The server listens on `127.0.0.1` only and has no password.

## Show a map

```ts
import { layout, parseAtlas } from 'holoscape';
import { mount } from 'holoscape/view';

const { atlas, problems } = parseAtlas(text);
const { scene, lock } = layout(atlas);

const view = mount(element, { onSelect: (key) => console.log(key) });
view.update({ atlas, scene });
```

The view fills `element`, so give that a size. `problems` lists lines that were skipped, with their numbers. [The format of the text](atlas-format.md).

### Keep places when the map changes

`layout` returns a **lock**: where everything is. Pass it back in, and nothing that is already on the map moves.

```ts
const next = parseAtlas(newText).atlas;
const { scene, lock: newLock } = layout(next, lock);
view.update({ atlas: next, scene }); // Animates only the difference.
```

Store it with `formatLock(lock)` and read it with `parseLock(text)`. Without a lock everything is laid out fresh. Then a third argument gives the shape to aim for, as width ÷ height: `layout(atlas, undefined, 0.8)` for a phone.

### Show activity of your own

```ts
view.update({ atlas, scene, activity: new Map([['orders.checkout', 1]]) });
view.note([{ item: 'orders.checkout', file: 'cart.ts', added: 12, removed: 3, more: 0, opacity: 1 }]);
```

`activity` makes parts glow, from 0 to 1. `note` shows tags for edited files.

## Show a replay

`addRepo` writes `replay.json` for wide screens and `tall.json` for phones to `<home>/<name>/`. Serve them however you like, then:

```ts
import { picturesOf, type Replay } from 'holoscape';

const replay: Replay = await (await fetch('/shop/replay.json')).json();
const history = picturesOf(replay);
view.update(history(0));
view.update(history(replay.steps.length - 1));
```

`replay.steps[i]` has the date, subject and changes of each step. `pace` and `stepAt` turn a running time into steps, at a speed that gives busy days more room.

## Show live work

On the machine with the repo:

```ts
import { followRepo } from 'holoscape/node';

const follower = followRepo('../shop', {
  home: './maps',
  ai: false, // Folders name the map. Leave this out to have Claude name it.
  onChange: (live) => send('live', live),
  onHistory: () => send('history', {}), // A newer replay is in ./maps/shop.
  onError: (error) => console.error(error.message),
});
// Someone new: follower.latest(). Nobody left: follower.close().
```

`send` stands for whatever connection you have to the page. `live` is the whole state as plain JSON, each time: the map, and for each worktree its branch, last commit and changed files. It holds paths and line counts, no code.

`followRepo` adds the repo to the library if it is not there, and keeps its map and replay up to date with each commit. A map that was there and is gone is made again by folders alone, unless you pass `model` or `ai: true`.

In the browser:

```ts
import { livePictures, playback, type Live } from 'holoscape';

const present = livePictures({ shape: element.clientWidth / element.clientHeight });
const work = playback();
let live: Live | undefined;
let ahead = 0; // Between the two clocks.

function onLive(next: Live) {
  work.take(next);
  live = work.live;
  ahead = next.now - Date.now();
  draw();
}

function draw() {
  if (!live) return;
  const { update, notes } = present(live, Date.now() + ahead);
  view.update(update);
  view.note(notes);
}
setInterval(draw, 1000);

// Lets edits happen one at a time.
setInterval(() => {
  const moment = work.next();
  if (!moment) return;
  live = work.live;
  draw();
  view.pulse(moment.items);
}, 800);
```

`playback` turns states into moments. Each has the worktree (`lane`), its `items`, and the `file` that was edited or the subject of the `commit`. `work.waiting` says how many are still to come, and `work.rewind()` starts the open work over. To show every state as it is, leave `playback` out and set `live = next`.

It is drawn again each second because the glow cools down with time. A third argument to `present`, the `id` of a worktree, shows that one alone.

If you keep maps yourself and want no library, `watchRepo(repo, { map: 'shop.atlas', onChange })` only watches.

## History and live together

A replay and the live work of the same repo share names and places, so one view can show either and glide between them:

```ts
import { livePictures, picturesOf } from 'holoscape';

let history = picturesOf(replay);
const present = livePictures({ lock: replay.lock });
let step = replay.steps.length - 1;
let isLive = true;

function draw() {
  if (isLive && live) {
    const { update, notes } = present(live, Date.now() + ahead);
    view.update(update);
    view.note(notes);
  } else {
    view.update(history(step));
    view.note([]);
  }
}

toggle.onclick = () => {
  isLive = !isLive;
  draw();
};
```

Use `tall.json` in place of `replay.json` on a screen that is taller than wide, and pass its `shape` along with the lock. When `onHistory` reports a newer replay, fetch it and make `history` from it again.

## The view

| Member | |
| --- | --- |
| `update(state)` | Shows a state, and animates only what differs from the last one |
| `note(notes)` | Replaces the file tags |
| `pulse(keys)` | Something just happened in these parts: they hop, and a ring runs out from each |
| `select(key \| null)` | Lights a part (`orders.checkout`) or an island (`orders`) and what it connects to |
| `cover({ top, right, bottom })` | Keeps the map clear of your own controls, in pixels |
| `autoFrame` | Whether the camera keeps everything in view by itself. It stops when the user zooms or drags |
| `showAll()` | Makes it do so again |
| `setTheme(theme)` | |
| `resize()` | Only needed if the element changes size unseen |
| `dispose()` | Frees everything |

`update` takes:

| Field | |
| --- | --- |
| `atlas`, `scene` | The map, and where things are |
| `activity` | How much each part glows, 0 to 1 |
| `working` | Parts someone is working on right now. Their machinery runs |
| `sizes` | How tall each part is, 0 to 1 |
| `ghosts` | Parts to draw as outlines |
| `renamed` | New names, each with the old one, so that parts glide instead of leaving and coming back |
| `frame` | Places to keep in view. All islands when left out |
| `jump` | Skips the animation |
| `speed` | Of the animation. 1 when left out |

`mount(element, options)` takes `theme`, `onSelect(key)` and `onAutoFrame(on)`.

With `prefers-reduced-motion`, changes show at once and `pulse` does nothing.

## Themes

```ts
import { filmTheme, mount } from 'holoscape/view';

mount(element, { theme: { ...filmTheme, background: '#101014' } });
```

A theme is a plain object with colors, light, glass and speeds. [theme.ts](../src/view/theme.ts) explains each value.

## In Node

| Function | |
| --- | --- |
| `addRepo(repo, options)` | Adds a repo to the library or brings it up to date. Options as [on the command line](cli.md): `home`, `name`, `map`, `retired`, `redraw`, `model`, and `ai: false` for `--no-ai`. `say` hears progress |
| `followRepo(repo, options)` | Follows the work, and keeps the library up to date with it |
| `watchRepo(repo, options)` | Only follows the work, on a map you keep |
| `serve({ home, port })` | Serves the library and its pages |
| `build(readPast(repo), atlasText)` | Makes a replay without a library. Its `wide` and `tall` are replays |

**`addRepo` and `followRepo` start Claude Code** to name a map that grows by itself, unless you pass `ai: false`, now or on an earlier run. Tell your users: [what it is sent](privacy.md#naming).

## Bundlers

The view brings its font as a file, addressed with `new URL('…', import.meta.url)`. Vite is tested, in development and built. Other bundlers that support that form should work too. [Three.js](https://threejs.org) and [troika-three-text](https://github.com/protectwise/troika/tree/main/packages/troika-three-text) are installed along.
