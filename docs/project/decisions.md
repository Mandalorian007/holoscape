# Decisions

## From the original concept

- The atlas has no positions, colors or sizes.
- Steady beats pretty. Tidying happens only on request.
- No model is used to draw.
- Locked camera angle.
- Layout is proven before anything else is built.
- TypeScript and Three.js, with parser, layout and renderer separate.

## First calls, 2026-12-23

Any of them can be reversed.

| Call | Why |
| --- | --- |
| Positions live in a generated lock file beside the atlas | The stability and determinism rules conflict without it. See [layout](layout.md#two-of-these-rules-conflict) |
| A package of its own, with a view other tools embed | The watcher has to run on the machine that holds the repo |
| Production traffic and health are out of scope | The concept film shows them, but they need instrumentation in every app |
| Shared code is drawn as a thin floor under the islands | The concept's own suggestion, taken as the default to test |
| Our own small layout engine: islands on fixed plots, bridges only in streets | "Nothing moves" then holds by construction. See [layout method](research/layout-method.md) |
| A full island overflows into a linked annex ("Orders 2") | Growing in place would eventually need its neighbors to move |
| Tidy is suggested, never automatic. Offer to tidy bridges before islands | Rerouting bridges keeps the map you have learned |
| Eight domain colors, reused far apart. The layout assigns a slot and keeps it | More hues cannot be told apart. See [rendering](research/rendering.md#6-theme-and-color) |
| `WebGLRenderer` with our own small glass shader, merged meshes | Same look as the film at 4 draw calls instead of about 2,600 |
| Below a readable size, item names hide and island names stay at a fixed screen size | At 20 islands, item names shrink to about 7 px on a laptop |
| The brief's file syntax wins over the film's captions | The captions are shorthand |

## Confirmed by the owner on 2026-12-23

- **Audience.** Built for the owner first. Kept clean enough to open source later.
- **Look.** The film is the look. It is the default theme, held in one swappable module, so other themes can come later.
- **Order.** Replay moves up to directly after layout.

## From the owner's first look at a replay, 2026-12-23

- **Names inside a domain have to be readable without zooming.** Every item is named at every zoom, and every replay is laid out twice, for wide screens and for phones.
- **Edited files show where they belong.** They were missing from the first version by oversight, not by choice.
- **Height and a legend.** Height stands for the amount of code, so it is not only decoration.
- **A replay can be saved as a video.** The browser draws it again frame by frame instead of capturing the screen, so nothing is dropped, no permission is asked and nothing is uploaded. It is always the whole film at 1080p, at the chosen speed. The legend leaves after the opening, because a viewer cannot close it. `mediabunny` writes the file and is fetched only when a video is made.

## Any repo, 2026-12-23

- *(Replaced on 2026-12-24 by the map that grows by itself.)* **An agent drafts the map and a checker checks it.** The agent can only read. Problems the checker finds go back to it, for up to three rounds. A person can edit the result, and later runs keep it.
- **One home page lists every repo.** The server reads the library folder fresh, so a new repo shows up without a restart.
- **Layout aims for the shape of the screen.** Deep systems used to come out as a tall tower. The price is a few more crossings on the business sample (66 to 77).
- **The camera lets go of ground that is empty for good.** Otherwise it only backs away, so places stay put.

## A public package, 2026-12-24

- **One package, three entry points.** The core is plain data, the view needs a browser, the rest needs Node. One package is easier to install and to version.
- **Compiled file by file, not bundled.** Whoever embeds it already has a bundler, which can then share one copy of Three.js. Only the pages of the command are bundled.
- **No player component yet.** The player owns a whole page. Its pieces are exported instead, until someone needs more.
- **Examples come from public repos or are made up.** Their maps are kept here, their replays are not: they can be rebuilt.
- **Maps can be given.** Nobody should have to send code to a model to try this.
- **The library moved to `~/.holoscape`,** since an installed command has no folder of its own.

## Live, 2026-12-24

- **Git is the only source.** No agent hooks. Uncommitted work is the main signal, and work that is committed but not merged is a quieter one.
- **Ask git every second instead of listening for file events.** On a Mac the events came 17 seconds late in a test, and on Linux they need a listener per folder. `git status` took 20 to 50 ms on repos of up to 2,000 files.
- **One lane per worktree.** It is the one kind of *who* that git knows.
- *(Now only for a map someone wrote.)* **The map belongs in the repo,** as `holoscape.atlas`. A branch that adds a part adds its line too, and the live map is the main branch's plus what the worktrees add.
- **Code on no line still shows up.** It gets a part of its own near its neighbors, or on an island called Unmapped. On a written map that part is never added: people or agents do that.
- **A line without code is a plan.** It is drawn as an outline, where checking used to drop it.
- **The feed is a whole state, not a list of events.** A visitor who comes late or loses the connection needs nothing else.

## The map grows by itself, 2026-12-24

The owner compared a written map and a self-growing one of the same repo, and chose the second. Keeping a file current is awkward in a young project that changes by the hour.

- **Growing is the default for every repo.** A written map is still used when there is one, and then nothing on it is renamed.
- **Folders place new code at once, a model names it later.** Work has to show up within a second, and names can wait.
- **Names only change at quiet moments.** Twenty minutes without a commit, and enough that is new. A map that is renamed while you watch cannot be learned.
- **The model sees names and numbers, and no code.** Paths, line counts, uses between parts, commit subjects and the README turned out to be enough for good names. It makes the answer to "does my code go to a model?" a plain no.
- **Each moment only knows its past.** The replay shows the system as it was understood then, and a repo that is followed live ends up with the same kind of map as one that is added later.
- **Answers are kept.** Nothing is paid for twice, and a rebuilt replay is the same.

## One timeline that ends at now, 2026-12-24

- **History and Live are two layers of one page,** each with a switch in the library and on the map. They share names, places and heights, so going from one to the other shows only the work.
- **At least one layer is on.** Switching off the last one brings on the other.
- **The camera frames everything by itself,** clear of panels and legend, until the user zooms or drags. A button gives it back.
- **The legend has a place of its own** instead of lying over the map.

## Open: answered by using it

- **Does a map that is put in order now and then still feel like a neighborhood?** If not, names may change but places must not.

- **Do you watch the map or the app?** If it is only ever the app, Holoscape shrinks to a small strip and the atlas stays as agent context.
