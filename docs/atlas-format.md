# Atlas format

A plain text file. An agent writes it, so it stays tiny and forgiving.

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

The film's captions use a one-line shorthand (`web: page browse  app/home/*`). That is caption styling, not syntax.

## The checker

A small script checks every edit. It flags lines with no code behind them, and code that no line covers. It is also the answer to agents forgetting to update the file.

## Added: details the artifact leaves open

These are working defaults, to be confirmed while building the parser.

| Question | Default |
| --- | --- |
| Identity | `domain.id`. Changing it is a removal plus an addition |
| A file matches two items | The most specific path wins, and the checker reports ties |
| Several paths on one item | Separated by spaces |
| Several items share one file | `convex/schema.ts#players` names one symbol in it. Used by replay so far |
| Unknown kind | Drawn as a plain block and reported, not dropped |
| Bridge to a missing item | Reported and not drawn |
| Comments | Lines starting with `#` |
| Shared code | A reserved `shared` domain, exempt from normal bridges |
