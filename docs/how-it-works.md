# How it works

```
your repo ── git log ──┐
                       ├─► history ─► replay.json ─► player
map (.atlas) ─ parse ──┤                 ▲
                       └─► layout ───────┘
```

1. **The map** names domains, parts, their paths and their connections. Claude Code may draft it. That is the only step with a model in it.
2. **History** walks the main line of the git log. For each step it matches the changed files to parts: the longest matching path wins.
3. **Evidence.** A bridge appears when the code first shows it: an import, a call, a route, a table or a service address. A bridge the code never shows appears once both ends exist, and is reported.
4. **Layout** gives every part that ever existed a place, before anything plays. That is why nothing moves during a replay. It is done twice, for wide screens and for phones.
5. **The view** draws with Three.js: a few merged meshes with one glass shader, and a frame only while something changes.

The same repo, map and version give the same replay.

## Live

```
git status, git diff ─► watcher ─► live state ─► browser: layout, glow, tags
(each worktree, each second)       (plain JSON)
```

The watcher asks git what differs in every worktree, matches the files to parts as history does, and sends the whole state when something changed. The browser does the layout, starting from the places in the replay. [More about live](live.md).

## In the code

| Folder | |
| --- | --- |
| `src/atlas` | Parses the map |
| `src/layout` | Places islands and parts, routes bridges. Pure functions |
| `src/history` | Reads git, finds evidence, assembles replays |
| `src/replay` | What a replay looks like at a step or a moment |
| `src/live` | From what git says to a live state, and from there to a picture |
| `src/map` | Has Claude Code draft a map |
| `src/view` | The 3D view |
| `src/site` | Library, player, live and atlas editor pages |
| `src/node`, `src/cli.ts` | Library folder, watcher, server and command |

Languages: the timeline and file tags work for any language. Finding evidence for bridges reads JavaScript and TypeScript (Vue, Svelte and Astro files too), Rust, Python, C and C++. In other languages, bridges appear once both ends exist.

![Holoscape's own map](images/holoscape.jpg)

Why it is built this way is in the [project notes](project/): [vision](project/vision.md), [layout](project/layout.md), [visual language](project/visual-language.md), [decisions](project/decisions.md).
