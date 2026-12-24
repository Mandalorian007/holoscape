# Contributing

Thanks for looking. Bug reports with a small map or a public repo that shows the problem are the most useful thing. For anything larger than a fix, please open an issue first. The [vision](docs/project/vision.md) and [roadmap](docs/roadmap.md) say what fits.

## Set up

```sh
pnpm install
pnpm exec playwright install chromium
pnpm dev                 # /editor.html redraws a map while you type
```

Node runs the TypeScript in `src` directly. `pnpm holoscape` needs `pnpm build` once, for the pages.

## Check

| Command | What | About |
| --- | --- | --- |
| `pnpm typecheck` | Types | 2 s |
| `pnpm test` | Map, growing, layout, history, replay and live | 10 s |
| `pnpm test:visual` | Pages and pictures in a browser | 2 min |
| `pnpm test:package` | Packs the library, uses it in an empty project, and tries the examples in the docs | 20 s |

Pictures are compared with `test/visual/snapshots`. If you changed the look on purpose, run `pnpm test:visual --update-snapshots` and look at each new picture before you commit it. macOS and Linux have a set each, since name tags use the system's font. CI checks the Linux set. If you work on a Mac, take the Linux pictures from the `results` download of the failed CI run: each `<name>-actual.png` replaces `linux/<name>.png`.

## Ground rules

- **Nothing moves.** Adding or removing a line never moves what is already on the map. The layout tests check it.
- `src/atlas`, `src/layout`, `src/replay` and `src/live` stay free of Node and of the page.
- Only `src/node/names.ts` may start a model, and it is never given code.
- Watching a repo never writes to it, and needs nothing but git.
- This repo keeps a map someone wrote, as an example. A new part gets its line in [holoscape.atlas](holoscape.atlas).
- Examples and pictures come from public repos or are made up.
- Few dependencies. Say in the pull request why a new one is worth it.
- Plain words in docs, and no claim we cannot back. See [messaging](docs/project/messaging.md).
