# Privacy

Holoscape runs on your machine. It has no account, no server of its own and no telemetry.

| Step | What leaves your machine |
| --- | --- |
| Reading git, placing code, building the replay | Nothing |
| Looking at the library, playing, watching live, saving a video | Nothing. The pages load nothing from elsewhere |
| **Naming the map** | **File names and a few facts about them go to Anthropic**, through your own Claude Code. No code does |

## Naming

This happens the first time you add a repo, and later at [quiet moments](map.md#when-it-is-put-in-order), also while the live view is open. It does not happen for a repo with a [map someone wrote](map.md#pin-it-down), or with `--no-ai`.

Claude is sent:

- the map as it is now
- paths of up to 1,800 code files, each with its number of lines
- how often parts use each other
- the subjects of up to 60 commits since the last time
- the first 7,000 characters of `README.md`

It is sent no code, no uncommitted work, and no names or addresses of authors, unless a path, subject or README mentions them. Claude is started in an empty temporary folder without any tools, so it cannot look further. What happens to the data after that is up to the terms of your Claude account.

To send nothing at all:

```sh
holoscape add ../shop --no-ai
```

Holoscape remembers this for the repo, and Live keeps to it. If you delete a map from the library while Live follows its repo, Live makes it again without names.

## Before you share

- A **replay file** holds file paths, commit subjects, commit ids, dates and the map. It holds no code and no names or addresses of authors, unless a subject or path mentions them.
- A **video** shows the same.
- The **live view** sends paths, line counts, branch names and the last commit subject to the browser, also of files you have not committed. It sends no code, and never opens `.env*` files. It does not follow links that lead out of the repo.
- `holoscape open` listens on `127.0.0.1`, so other machines cannot reach it. It has no password: think twice before you put a proxy in front of it.
