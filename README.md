# Holoscape

See your codebase come alive. An agent keeps one small text file up to date, the **atlas**, and Holoscape turns it into a living picture of the system while the work happens.

![The film's food delivery app: glass islands for each domain, joined by bridges](docs/prototype/stills/3-whole-system.jpg)

*A still from the scripted concept film. The replay player below is built; live view is not.*

## Watch a repo's history

```sh
pnpm install
pnpm build
pnpm holoscape ../some-repo   # an agent drafts the map, then the history is read
pnpm serve 4620               # http://127.0.0.1:4620 lists every repo you have added
```

The first run asks Claude Code (`claude`) to read the repo and write its atlas, so parts of the code are sent to the model. `.env` files and keys are off limits to it. The repo itself is never changed. Everything lands in `local/<name>/`, which git ignores. Later runs keep the map and take seconds; `--redraw` asks for a new one.

## Docs

| Doc | What it settles |
| --- | --- |
| [Vision](docs/vision.md) | The problem, the bar, what is in and out |
| [Atlas format](docs/atlas-format.md) | The text file agents write |
| [Visual language](docs/visual-language.md) | How it looks and moves, with the film's real values |
| [Layout](docs/layout.md) | The hard part: rules, method, tests, research |
| [Roadmap](docs/roadmap.md) | Build order and what "done" means at each step |
| [Decisions](docs/decisions.md) | Calls made, conflicts found, questions still open |
| [Prototype](docs/prototype/) | The original concept page and film, unmodified |

The concept comes from the original Holoscape concept, copied on 2026-12-23. In these docs, **Added** marks anything that is not from the artifact.
