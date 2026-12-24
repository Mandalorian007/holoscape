# Getting started

## Install

You need Node 22 or later, [pnpm](https://pnpm.io) and git.

```sh
git clone https://github.com/Mandalorian007/holoscape.git
cd holoscape
pnpm install
pnpm build
```

Below, `holoscape` stands for `pnpm holoscape` run in that folder.

## See one that is ready

```sh
holoscape add . --map=examples/holoscape/map.atlas
holoscape open
```

Open http://127.0.0.1:4620 and pick Holoscape. Things to try:

- Press play, or drag along the timeline. Bars show how much changed, dots show when a domain appeared.
- Click a block to light up what it connects to and list the files edited so far.
- Drag to move the map, scroll or pinch to zoom.
- Press the download button to save the replay as a video at the chosen speed.

## Add your own repo

```sh
holoscape add ../your-repo
```

[Claude Code](https://code.claude.com/docs) must be installed and signed in. It reads the repo, drafts a map, and gets up to three rounds with the checker. This takes some minutes, uses your Claude account and sends parts of your code to Anthropic. See [privacy](privacy.md).

## Write the map yourself

No model is needed for this. Start small, with a few domains you would name in a conversation:

```
# My shop: sells tea online
shop
  page  catalog   app/catalog/*
  page  checkout  app/checkout/*

orders
  api   order-api server/orders.ts
  db    records   db/orders.sql

shop.checkout -> orders.order-api
orders.order-api -> orders.records
```

```sh
holoscape add ../your-repo --map=my-shop.atlas
```

The paths are relative to the root of your repo. [The format](atlas-format.md) fits on one page.

## Improve the map

`add` ends with what the checker found:

| It says | What to do |
| --- | --- |
| Lines to fix | The line is wrong, or its paths match no file. It is left out until you fix it |
| Connections the code does not show | True but invisible (a queue, a network call)? Keep it. Otherwise remove it |
| Connections in the code that are not on the map | Add the ones you would draw on a whiteboard, and skip the rest |
| Most changed files on no item | Add their paths where they belong |

The last lines name your map file. Edit it and run `holoscape add ../your-repo` again: it keeps your map and only takes seconds. Do the same after new commits.

A map is good when you look at it and think "yes, that is how my system hangs together". Six to eleven domains with two to six parts each stay easy to read.

## When something is off

- **"The library already has a …"**: two repos have the same folder name. Give one another name with `--name`.
- **"Claude Code could not be started"**: install it, or pass a map with `--map`.
- **"The pages are not built yet"**: run `pnpm build`.
- **Parts that were deleted long ago do not appear.** Describe them in a [`retired.atlas`](atlas-format.md#parts-that-are-gone).
