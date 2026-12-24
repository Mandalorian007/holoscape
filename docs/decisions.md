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
| The brief's file syntax wins over the film's captions | The captions are shorthand |

## Confirmed by the owner on 2026-12-23

- **Audience.** Built for the owner first. Kept clean enough to open source later.
- **Look.** The film is the look. It is the default theme, held in one swappable module, so other themes can come later.
- **Order and organization.** Left to the project manager. Replay moves up to directly after layout.

## Open: answered by using it

- **Do you watch the map or the app?** If it is only ever the app, Holoscape shrinks to a small strip and the atlas stays as agent context.
- **Will agents keep the atlas honest?** The checker has to catch it when they do not.
