# Examples

You do not need a map to use Holoscape: [it grows by itself](../docs/map.md). These are for when you want to write one. They describe public repos, were drafted by Claude Code or written by hand, and were checked against the code.

| Example | What it shows |
| --- | --- |
| [holoscape](../holoscape.atlas) | This repo. The map lies at its root, where `add` finds it by itself |
| [last-rune](last-rune/map.atlas) | A [puzzle game](https://github.com/Mandalorian007/last-rune). An engine moved out to its own repo along the way, so it has a [map of parts that are gone](last-rune/retired.atlas) |
| [thunderclap-engine](thunderclap-engine/map.atlas) | A [game engine](https://github.com/Mandalorian007/thunderclap-engine) in TypeScript with a server in Rust |

To watch one, from the root of this repo:

```sh
git clone https://github.com/Mandalorian007/last-rune.git ../last-rune
pnpm holoscape add ../last-rune --map=examples/last-rune/map.atlas --retired=examples/last-rune/retired.atlas
pnpm holoscape open
```

No model is used. To see the map that grows by itself instead, leave out `--map` and `--retired`, under another name: `pnpm holoscape add ../last-rune --name=last-rune-grown`. The repos move on, so `add` may report lines that no longer fit.

The maps in [`atlases/`](../atlases) are made up. The layout tests use them, and `pnpm dev` opens them in an editor at `/editor.html` that redraws while you type.
