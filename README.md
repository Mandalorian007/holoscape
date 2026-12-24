# Holoscape

**See what your codebase has become, without reading every diff.**

Holoscape turns a git repo into a map: an island for each domain, a block for each part, bridges where they connect. Then it replays the history on that map, so you can watch the system grow, and shows the work that is going on right now, committed or not.

![A month of work on a game, replayed in 23 seconds: islands appear, bridges connect them, and tags show the files being edited](docs/images/replay.gif)

*379 steps of [The Last Rune](https://github.com/Mandalorian007/last-rune), a puzzle game with public code.*

## What people use it for

| When… | Holoscape helps you… |
| --- | --- |
| agents or teammates changed more than you could follow | see which parts grew, appeared or went away |
| you come back to a repo after weeks | get the whole system in your head again in a minute |
| you have to explain a system to someone | show a picture with your own names in it, or send a video |
| your tool should show architecture | put the map in your own page with a few lines of code |

More on [these jobs, and when to use something else](docs/jobs.md).

## Try it

You need Node 22 or later, [pnpm](https://pnpm.io) and git. Holoscape is not on npm yet, so run it from a clone:

```sh
git clone https://github.com/Mandalorian007/holoscape.git
cd holoscape
pnpm install
pnpm build

# This repo, with the map that comes with it. No AI involved.
pnpm holoscape add .
pnpm holoscape open          # http://127.0.0.1:4620
```

Then your own:

```sh
pnpm holoscape add ../your-repo
```

Without a map, this asks [Claude Code](https://code.claude.com/docs) to read the repo and draft one. That takes some minutes, uses your Claude account, and **sends parts of your code to Anthropic**. To avoid it, [write the map yourself](docs/getting-started.md#write-the-map-yourself): it is a short text file. [What goes where](docs/privacy.md).

Your repo is only ever read.

## The map is a text file

```
orders
  page  checkout   app/checkout/*
  api   order-api  server/orders.ts
  db    records    db/orders.sql

orders.checkout -> orders.order-api
orders.order-api -> payments.charge "charge"
orders.order-api ~> mail.receipts "order placed"
```

It holds names, paths and connections, and no positions or colors. You decide what your domains are called. A checker compares the map with the code and tells you which lines have nothing behind them, and which busy files are on no part. [The whole format](docs/atlas-format.md).

## What you get

- **A replay** you can play, scrub and click through. Each step shows the files it edited and where they belong.
- **Places that stay put.** A part keeps its spot through the whole history, so you learn the map like a neighborhood.
- **The work of this moment.** Uncommitted edits light up within a second or two, in every git worktree at once. No agent hooks, no setup: it reads git.
- **A library** of all the repos you have added, on one page on your own machine.
- **A video** of any replay, made in the browser at 1080p. Nothing is uploaded.
- **A view to embed**, with your own theme and data.

![The live view: three worktrees at work, with made-up edits](docs/images/live.jpg)

![The player at the end of a replay, with a timeline of all changes](docs/images/player.jpg)

## Put it in your own page

```ts
import { layout, parseAtlas } from 'holoscape';
import { mount } from 'holoscape/view';

const { atlas } = parseAtlas(text);
const { scene } = layout(atlas);
mount(document.getElementById('map')!).update({ atlas, scene });
```

The core is plain data and runs anywhere. The view needs a browser with WebGL 2. [Embedding guide](docs/embedding.md).

## Where it stands

Early, and honest about it. The map, layout, replay, live view, library, video and embeddable view work and are tested. The live view is the newest part. The API may still change between versions. See [what comes next](docs/roadmap.md).

## Docs

- [Getting started](docs/getting-started.md): your first map, and how to improve it
- [Jobs](docs/jobs.md): who it is for, alternatives, when not to use it
- [Live](docs/live.md): what it watches, and what happens to code that is not on the map
- [Atlas format](docs/atlas-format.md) · [Command line](docs/cli.md) · [Embedding](docs/embedding.md)
- [Privacy](docs/privacy.md) · [How it works](docs/how-it-works.md) · [Roadmap](docs/roadmap.md)
- [Examples](examples/)
- [Contributing](CONTRIBUTING.md), and the [project notes](docs/project/) behind the design

## License

[MIT](LICENSE). The font is Inter, under the [SIL Open Font License](src/view/fonts/LICENSE).
