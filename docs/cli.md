# Command line

From a clone, run these as `pnpm holoscape …` after `pnpm build`.

## `holoscape add <repo>`

Adds a git repo to your library, or brings it up to date. The repo itself is only read.

| Option | Meaning |
| --- | --- |
| `--map=<file>` | Use this map. Otherwise `holoscape.atlas` in the repo is used. No model is asked for anything with either. It replaces the map in the library, which is kept as `.old` |
| `--retired=<file>` | [Map of the parts that are gone](atlas-format.md#parts-that-are-gone), to go with `--map` |
| `--redraw` | Have Claude Code draft the map again, and lay it out afresh. The old one is kept as `.old`. Not for a repo that keeps its own map |
| `--model=<model>` | Claude model for drafting. `opus` when left out |
| `--name=<name>` | Name in the library. The name of the repo's folder when left out |

Without a map, the first run [drafts a map with Claude Code](privacy.md). If at least a tenth of all code changes went to files that no longer exist, it also drafts a map of those parts. Later runs keep both maps and ask no model, and what is on the map stays where it is.

## `holoscape open`

Serves the library to your own machine, on `127.0.0.1` only. A repo you add or update meanwhile shows up when you reload.

Each repo has its replay and a [live view](live.md). A repo is only watched while someone has its live view open.

| Option | Meaning |
| --- | --- |
| `--port=<port>` | `4620` when left out. `0` picks any free one |

## Both

| Option | Meaning |
| --- | --- |
| `--home=<folder>` | Where the library is. Otherwise `$HOLOSCAPE_HOME`, otherwise `~/.holoscape` |
| `--help`, `--version` | |

## What is in the library

One folder per repo:

| File | |
| --- | --- |
| `<name>.atlas` | The map. **Edit this one**, or [move it into the repo](atlas-format.md#where-the-map-lives) |
| `retired.atlas` | Parts that are gone. Edit it too if you like |
| `replay.json`, `tall.json` | The replay, laid out for wide screens and for phones. Rebuilt on every run |
| `about.json`, `repo.txt` | Title and dates, and where the repo is |

To remove a repo from the library, delete its folder.
