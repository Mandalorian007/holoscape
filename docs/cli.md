# Command line

Install it with `npm install -g holoscape`, or put `npx` in front. In a clone, it is `pnpm holoscape …` after `pnpm build`.

## `holoscape add <repo>`

Adds a git repo to your library, or brings it up to date. The repo itself is only read.

| Option | Meaning |
| --- | --- |
| `--no-ai` | Folders name the map, now and later. Nothing is sent anywhere |
| `--model=<model>` | Claude model that names the map. Otherwise the one used before, or `opus`. Also turns naming on again after `--no-ai` |
| `--redraw` | Let the map grow anew, and name everything again. The old one is kept as `.old` |
| `--name=<name>` | Name in the library. Otherwise the name of the repo's folder |
| `--map=<file>` | Use a map you wrote. Nothing on it is ever renamed, and no model is asked. The map it replaces is kept as `.old` |
| `--retired=<file>` | [Map of the parts that are gone](atlas-format.md#parts-that-are-gone), to go with `--map` |

Without `--map`, a `holoscape.atlas` at the root of the repo is used. Without that, [the map grows by itself](map.md).

At the end it says how much of the code found a place, what naming cost, and where the map file is. For a map someone wrote, it also [compares the map with the code](atlas-format.md#the-checker).

## `holoscape open`

Serves the library to your own machine, on `127.0.0.1` only, until you stop it with Ctrl+C. A repo you add or update meanwhile shows up when you reload.

| Option | Meaning |
| --- | --- |
| `--port=<port>` | `4620` when left out. `0` picks any free one |

A repo is only watched while someone has it open with [Live](live.md) on. During that time its map and replay are kept up to date, and a map that grows by itself may be named.

## Both

| Option | Meaning |
| --- | --- |
| `--home=<folder>` | Where the library is. Otherwise `$HOLOSCAPE_HOME`, otherwise `~/.holoscape` |
| `--help`, `--version` | |

## Links to a map

| Address | Opens |
| --- | --- |
| `/player.html?repo=<name>` | That repo, with the layers you used last |
| `…&layers=history` | Only its history |
| `…&layers=live` | Only the work going on now |
| `…&layers=history,live` | Both |

## What is in the library

One folder per repo:

| File | |
| --- | --- |
| `<name>.atlas` | The map. One that grows by itself is written anew on every run, so [do not edit it here](map.md#pin-it-down) |
| `answers/` | What Claude answered, so that nothing is asked twice |
| `retired.atlas` | Parts that are gone, if you gave a map of them |
| `replay.json`, `tall.json` | The replay, laid out for wide screens and for phones |
| `about.json`, `repo.txt` | Title and dates, and where the repo is |

To remove a repo from the library, delete its folder.
