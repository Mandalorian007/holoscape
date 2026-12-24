# Holoscape

**See what your codebase has become, without reading every diff.**

Holoscape turns a git repo into a map: an island for each domain, a block for each part, bridges where they connect. Replay the history on it, and watch the work going on right now, committed or not.

![A month of work on a game, replayed in 23 seconds: islands appear, bridges connect them, and tags show the files being edited](docs/images/replay.gif)

*379 steps of [The Last Rune](https://github.com/Mandalorian007/last-rune), a puzzle game with public code.*

## What people use it for

| When… | Holoscape helps you… |
| --- | --- |
| agents or teammates change more than you can follow | see which parts are being worked on, and which grew, appeared or went away |
| you come back to a repo after weeks | get the whole system in your head again |
| you have to explain a system to someone | show a picture of it, or send a video |
| your own tool should show architecture | put the map in your page with a few lines of code |

More on [these jobs, and when to use something else](docs/jobs.md).

## Try it

You need Node 22 or later, [pnpm](https://pnpm.io) and git. Holoscape is not on npm yet, so run it from a clone:

```sh
git clone https://github.com/Mandalorian007/holoscape.git
cd holoscape
pnpm install
pnpm build

# This repo first. It comes with a map, so no AI is involved.
pnpm holoscape add .
pnpm holoscape open          # http://127.0.0.1:4620
```

Then your own:

```sh
pnpm holoscape add ../your-repo            # Claude names the map
pnpm holoscape add ../your-repo --no-ai    # Or: folders name it, and nothing is sent anywhere
```

The first uses your own [Claude Code](https://code.claude.com/docs) to give domains and parts their names. It is sent **file names, line counts, commit subjects and the README, and no code**. [What goes where](docs/privacy.md).

Your repo is only ever read.

## The map grows by itself

There is nothing to set up and nothing to keep current. New code gets a place on the map at once, from its folder. When the work goes quiet, the map is put in order: things get proper names, and what belongs together is grouped. [How that works, and what it costs](docs/map.md).

If the names have to be exactly yours, write them down. The map is a short text file:

```
orders
  page  checkout   app/checkout/*
  api   order-api  server/orders.ts

orders.checkout -> orders.order-api
orders.order-api ~> mail.receipts "order placed"
```

It holds names, paths and connections, and no positions or colors. [The whole format](docs/atlas-format.md).

## History and live, on one map

![The present of a repo: three worktrees at work, with made-up edits](docs/images/live.jpg)

A timeline runs from the first commit to **now**. Each end has its switch, so you can look at the past, the present, or both.

- **History.** Play, scrub and click through it. Each step shows the files it edited and where they belong.
- **Live.** Uncommitted edits light up within a second or two, in every git worktree at once. There are no agent hooks: it reads git, so any agent or person shows up. [More about live](docs/live.md).

![A replay in the middle of its history, with a timeline of all changes](docs/images/player.jpg)

And also:

- **Places that stay put.** New parts never push old ones aside, so you learn the map like a neighborhood.
- **Nothing to steer.** The camera keeps the whole map in view, until you take over.
- **A library** of all the repos you have added, on one page on your own machine.
- **A video** of any replay, made in the browser at 1080p. Nothing is uploaded.

## Put it in your own page

```ts
import { layout, parseAtlas } from 'holoscape';
import { mount } from 'holoscape/view';

const { atlas } = parseAtlas(text);
const { scene } = layout(atlas);
mount(document.getElementById('map')!).update({ atlas, scene });
```

The core is plain data and runs anywhere. The view needs a browser with WebGL 2. The [embedding guide](docs/embedding.md) also covers replays, live work, and switching between them.

## Where it stands

Early. Everything above works and is tested, but on few repos so far: some hundreds of commits each, with around a dozen domains. The API may still change between versions. See [what comes next](docs/roadmap.md).

## Docs

| To… | Read |
| --- | --- |
| see your first map | [Getting started](docs/getting-started.md) |
| know where names come from, and change them | [The map](docs/map.md) |
| watch work as it happens | [Live](docs/live.md) |
| know what leaves your machine | [Privacy](docs/privacy.md) |
| build it into something | [Embedding](docs/embedding.md) |
| look something up | [Command line](docs/cli.md), [atlas format](docs/atlas-format.md), [examples](examples/) |
| decide whether it is for you | [Jobs and alternatives](docs/jobs.md), [roadmap](docs/roadmap.md) |
| change Holoscape itself | [Contributing](CONTRIBUTING.md), [how it works](docs/how-it-works.md), [project notes](docs/project/) |

## License

[MIT](LICENSE). The font is Inter, under the [SIL Open Font License](src/view/fonts/LICENSE).
