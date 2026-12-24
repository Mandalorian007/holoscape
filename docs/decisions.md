# Decisions

## From the artifact

- The atlas has no positions, colors or sizes.
- Steady beats pretty. Tidying happens only on request.
- No model is used to draw.
- Locked camera angle.
- Layout is proven before anything else is built.
- TypeScript and Three.js, with parser, layout and renderer separate.

## Added on 2026-12-23

Project manager calls. Any of them can be reversed.

| Call | Why |
| --- | --- |
| Positions live in a generated lock file beside the atlas | The stability and determinism rules conflict without it. See [layout](layout.md#added-two-of-these-rules-conflict) |
| Standalone package, with Thunder Vision as first host | The watcher has to run on the machine that holds the repo |
| Production traffic and health are out of scope | The film shows them, the written concept does not, and they need instrumentation in every app |
| Shared code is drawn as a thin floor under the islands | The artifact's own suggestion, taken as the default to test |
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
- **Order and organization.** Left to the project manager. Replay moves up to directly after layout.

## From the owner's first look at a replay, 2026-12-23

- **Names inside a domain have to be readable without zooming.** Every item is named at every zoom, and every replay is laid out twice, for wide screens and for phones.
- **Edited files show where they belong.** They were missing from the first version by oversight, not by choice.
- **Height and a legend.** Height stands for the amount of code, so it is not only decoration.
- **A replay can be saved as a video.** The browser draws it again frame by frame instead of capturing the screen, so nothing is dropped, no permission is asked and nothing is uploaded. It is always the whole film at 1080p, at the chosen speed. The legend leaves after the opening, because a viewer cannot close it. `mediabunny` writes the file and is fetched only when a video is made.

## Any repo, 2026-12-23

- **An agent drafts the map and a checker checks it.** The agent can only read. Problems the checker finds go back to it, for up to three rounds. A person can edit the result, and later runs keep it.
- **One home page lists every repo.** The server reads `local/` fresh, so a new repo shows up without a restart.
- **Layout aims for the shape of the screen.** Deep systems used to come out as a tall tower. The price is a few more crossings on the business sample (66 to 77).
- **The camera lets go of ground that is empty for good.** Otherwise it only backs away, so places stay put.

## Open: answered by using it

- **Do you watch the map or the app?** If it is only ever the app, Holoscape shrinks to a small strip and the atlas stays as agent context.
- **Will agents keep the atlas honest?** The checker has to catch it when they do not.
