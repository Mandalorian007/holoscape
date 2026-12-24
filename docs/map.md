# The map

The map says which domains a system has, which parts are in them and what connects them. You do not have to write it or keep it up to date: it grows with the repo.

## How it grows

**New code gets a place at once, from its folder.** `src/cart/list.ts` lands on a part of a domain called `cart`. Imports between parts become bridges. This costs nothing, sends nothing anywhere, and works the same for work you have not committed.

**When the work goes quiet, the map is put in order.** Claude Code looks at the whole map, gives things the names an owner would use, groups what belongs together, splits what has grown too large and picks the bridges worth drawing. It is told to keep every name that is still right.

**What you know stays put.** A new part never pushes an old one aside. Only when the map is put in order can something move, and then it glides from its old place to the new one under its new name, so you can follow it.

**What is gone leaves the map.** A part stands there for as long as it has code. Go back in the history, and it is there again.

A replay grows the same way. At each step the map only knows what had been committed by then, so you see the system as it was understood at the time and not as it looks in hindsight.

## When it is put in order

All of these have to be true:

- Nobody committed for 20 minutes.
- There are at least 12 code files.
- There is something to do: the map was never named, it has at least 35% new files, or three parts still go by their folder. After four hours without a commit, one such part is enough.

While you watch live, it also waits until no file was edited for two minutes, unless the last commit is over four hours old.

In a long history that is added in one go, moments more than a day old are put in order less often: only after the history has grown by a fifth since the last time.

## What it costs

Naming goes through your own [Claude Code](https://code.claude.com/docs) and counts toward its limits. `holoscape add` prints what a run would have cost at API prices. As an example, a game engine with 593 commits over a month was put in order 11 times, for $2.56 in all.

Every answer is kept in the library, so nothing is paid for twice. Bringing a repo up to date only pays for what is new.

If Claude cannot be reached, or you have hit a limit, the map goes on by folders and says so. The next run picks up from there.

## Without AI

```sh
holoscape add ../shop --no-ai
```

Folders then name everything, and nothing is sent anywhere. A folder with ten or more files side by side is told apart further, by files whose names start with the same word (`report-list.ts` and `report-theme.ts` become Report) and by large files. That suits a repo whose folders are already named after its subjects. Holoscape remembers the choice for this repo. To have the map named after all, run `holoscape add ../shop --model=opus`.

## Pin it down

Write your own map when the names have to be exactly yours, for example for a talk or for docs. Put a file called `holoscape.atlas` at the root of the repo. From then on Holoscape renames nothing, and tells you how well the map fits the code.

You need not start from an empty page. The map that grew is a file in the same format, and `holoscape add` prints where it is. Copy it into the repo as `holoscape.atlas` and change what you like. See [the format](atlas-format.md).

To let the map grow by itself again, delete `holoscape.atlas` and run `holoscape add ../shop --redraw`.

## When a name is wrong

- **It will be looked at again** the next time the map is put in order, with the README of that moment as a guide. A README that says what the parts of your system are called helps.
- **To start over**, use `--redraw`. The old map is kept as `.old`. Everything is named again, which costs as much as the first time.
- **To settle it for good**, pin the map down.
