# Atlas format

A plain text file that describes a system: its domains, their parts, and how those connect.

You only need this page if you want to write or edit a map. Otherwise [the map grows by itself](map.md), and is kept in this same format.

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

For a map someone wrote, `holoscape add` compares it with the code:

| It says | What to do |
| --- | --- |
| Lines to fix | The line is wrong, or its paths match no file. It is left out until you fix it |
| Connections the code does not show | True but invisible, such as a queue or a network call? Keep it. Otherwise remove it |
| Connections in the code that are not on the map | Add the ones you would draw on a whiteboard, and skip the rest |
| Most changed files on no item | Add their paths where they belong |

A map is good when you look at it and think "yes, that is how my system hangs together". Six to eleven domains with two to six parts each stay easy to read.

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

A map you write belongs in the repo itself, as `holoscape.atlas` at its root. Then it changes in the same commit as the code, each worktree can have its own version, and agents can read and edit it. `holoscape add` and [Live](live.md#with-a-map-you-wrote) use it by themselves.

If you would rather not add a file to the repo, keep it anywhere and pass it with `--map`. The library keeps a copy, and uses that until you pass another.

## Parts that are gone

A map that grows by itself knows its own past. One that someone wrote only shows today, so parts that were deleted long ago are missing from the replay. `retired.atlas` describes what existed and is gone, in the same format:

```
engine
  engine runtime  packages/engine/src/*

game.context -> engine.runtime
```

Those parts appear and leave in the replay. To say that a living part used to be somewhere else, name it again here with its old paths. Pass the file with `--retired`, together with `--map`. The library keeps a copy.

[Real maps](../examples/) of public repos are a good start for your own.
