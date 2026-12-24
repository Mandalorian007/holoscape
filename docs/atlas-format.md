# Atlas format

A plain text file that describes a system: its domains, their parts, and how those connect. People and agents both write it, so it is small and forgiving.

```
accounts
  page  signin    app/login/*
  api   sessions  api/session/*
  db    users     db/users.sql

orders.checkout -> pay.charge "charge"
orders.checkout ~> delivery.dispatch "order placed"
pay.charge -> outside.stripe
```

## Rules

- An unindented name is a **domain**. An indented line is an **item**: kind, id, paths.
- Kinds: `page`, `api`, `db`, `cache`, `job`, `live`, `auth`, `rules`, and for software that is not a web app `engine`, `asset`, `tool`.
- `->` is a direct call. `~>` is an event. Quoted text is an optional label.
- `outside.` is a service the repo does not own.
- Parts that no longer exist go in a separate `retired.atlas` with the same syntax. Only replay reads it.
- No positions, colors or sizes, ever. Layout is the view's job.
- A bad line is reported and skipped. It never blanks the picture.

## The checker

`holoscape add` compares the map with the code. It lists lines with no code behind them, connections the code does not show, and busy files that no line covers.

## Details

| Question | Answer |
| --- | --- |
| Identity | `domain.id`. Changing it is a removal plus an addition |
| A file matches two items | The most specific path wins, and the checker reports ties |
| Several paths on one item | Separated by spaces. A path is relative to the root of the repo |
| Wildcards | `*` stays within one folder. At the end of a path it takes everything below. `app/` is the same as `app/*` |
| Several items share one file | `db/schema.ts#players` names one symbol in it. |
| Unknown kind | Drawn as a plain block and reported, not dropped |
| Bridge to a missing item | Reported and not drawn |
| Comments | Lines starting with `#` |
| Title | A first line `# Name: what it is` names the repo in the library |

## Where the map lives

Best in the repo itself, as `holoscape.atlas` at its root. Then it changes in the same commit as the code, each worktree can have its own version, and agents can read and edit it. `holoscape add` and the [live view](live.md) use it before any other.

Without one, the map in your library is used.

## Parts that are gone

A replay shows the past, and today's map does not. `retired.atlas` describes what existed and is gone, in the same format:

```
engine
  engine runtime  packages/engine/src/*

game.context -> engine.runtime
```

Those parts appear and leave in the replay. To say that a living part used to be somewhere else, name it again here with its old paths. The file lives beside the map in your library, or is passed with `--retired`.

[Real maps](../examples/) of public repos are a good start for your own.
