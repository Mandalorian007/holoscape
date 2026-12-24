# Privacy

Holoscape runs on your machine. It has no account, no server of its own and no telemetry.

| Step | What leaves your machine |
| --- | --- |
| Reading git, checking the map, building the replay | Nothing |
| Looking at the library, playing, watching live, saving a video | Nothing. The pages load nothing from elsewhere |
| **Drafting a map** | **Parts of your code go to Anthropic**, through your own Claude Code |

## Drafting

This happens when you add a repo that has no `holoscape.atlas`, without `--map`, and with `--redraw`. Holoscape starts `claude` in your repo, with:

- a description of the map format, the names of your folders and how often they changed, and in later rounds file names the checker found
- tools to read and search files, and nothing else. It cannot write, run commands or browse
- `.env*`, `*.pem` and `*.key` files denied to its reading tool

That deny list only covers those file names, and it is not a guarantee: a secret inside an ordinary source file can be read like any other line. What happens to the data after that is up to the terms of your Claude account.

To send nothing, [write the map yourself](getting-started.md#write-the-map-yourself) and pass it with `--map`.

## Before you share

- A **replay file** holds file paths, commit subjects, commit ids, dates and your map. It holds no code and no names or addresses of authors, unless a subject or path mentions them.
- A **video** shows the same.
- The **live view** sends paths, line counts, branch names and the last commit subject to the browser, also of files you have not committed. It sends no code, and never opens `.env*` files.
- `holoscape open` listens on `127.0.0.1`, so other machines cannot reach it. It has no password: think twice before you put a proxy in front of it.
