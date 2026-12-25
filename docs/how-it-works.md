# How it works

```
git log ─► history ─► map grows, step by step ─► layout ─► replay.json ─┐
                          ▲                                             ├─► one map in the browser
                 Claude names it,                                       │
                 when work is quiet                                     │
git status, git diff, each second ─► live state ────────────────────────┘
```

1. **History** walks the main line of the git log.
2. **The map grows** along with it. New code gets a place from its folder. At quiet moments Claude Code names and groups what is there. That is the only step with a model in it, and it only knows what had been committed by then. [More](map.md).
3. **Changes are matched to parts** at each step: the longest matching path wins.
4. **Bridges come from the code**: an import, a call, a route, a table or a service address.
5. **Layout** gives everything a place, and keeps it as the map grows. It is done twice, for wide screens and for phones.
6. **The view** draws with Three.js: a few merged meshes with one glass shader, and a frame only while something changes.

Claude's answers are kept. The same repo, answers and version give the same replay.

If someone [wrote the map](map.md#pin-it-down), step 2 falls away. The whole history then plays on that one map, and every part has its place before anything plays. A bridge the code never shows appears once both ends exist, and is reported.

## Live

The watcher asks git what differs in every worktree, matches the files to parts as history does, and sends the whole state when something changed. The browser does the layout, starting from the places in the replay.

Beside it, a second loop looks whether the map is behind. After a commit on the main branch it brings the replay up to date, in a thread of its own so that watching goes on, and tells the browser to fetch it. [More about live](live.md).

## In the code

| Folder | |
| --- | --- |
| `src/atlas` | Parses the map |
| `src/layout` | Places islands and parts, routes bridges. Pure functions |
| `src/history` | Reads git, finds evidence, assembles replays on a written map |
| `src/grow` | Lets a map grow with the history: places new code, decides when it is time to name |
| `src/replay` | What a replay looks like at a step or a moment |
| `src/live` | From what git says to a live state, and from there to a picture |
| `src/view` | The 3D view |
| `src/site` | Library, player and atlas editor pages |
| `src/node`, `src/cli.ts` | Library folder, asking Claude, watcher, server and command |

Languages: the timeline and file tags work for any language. Finding bridges reads JavaScript and TypeScript (Vue, Svelte and Astro files too), Rust, Python, Go, C and C++. In other languages a map that grows by itself has only the bridges Claude can tell from names, so few or none.

![Holoscape's own map](images/holoscape.jpg)

Why it is built this way is in the [project notes](project/): [vision](project/vision.md), [layout](project/layout.md), [visual language](project/visual-language.md), [decisions](project/decisions.md).
