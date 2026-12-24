# Jobs

What people hire Holoscape to do, and when they should hire something else.

## Who it is for

People who are answerable for a codebase they no longer write line by line: because agents write much of it, because a team does, or because they have been away.

## The jobs

**Keep up.** When agents or teammates have changed more than I could follow, I want to see which parts of the system grew, appeared or went away, so I can decide where to look closely.
→ Leave it open while they work: edits light up as they happen, in every worktree. Afterwards, drag to the last few days. Tags show each edited file over the part it belongs to.

**Get back in.** When I return to a repo after weeks, I want the whole system in my head again, so I can start in the right place.
→ Look at the finished map, then click a part to see what it connects to.

**Explain it.** When I have to walk someone through a system, I want a picture we can both point at, so we talk about the same thing.
→ Open the map together, or save the replay as a video.

**Show it in my tool.** When I build something for developers, I want a map of the system in it, so I do not have to write layout and rendering myself.
→ [Embed the view](embedding.md).

## Alternatives

| You want | Use |
| --- | --- |
| To know whether a change is correct | Code review and tests. Holoscape shows *where* work happened, not whether it is good |
| Architecture diagrams as documentation, with several levels of detail | [LikeC4](https://github.com/likec4/likec4) |
| A film of any repo's file tree, with no setup, including who did what | [Gource](https://github.com/acaudwell/Gource) |
| Code metrics such as size and complexity as a city | [CodeCharta](https://github.com/MaibornWolff/codecharta) |
| To see what a coding agent is doing right now | [codometer](https://github.com/ajmalali/codometer) or [lot-map](https://github.com/alexeyw/lot-map). Holoscape shows [which files change in which worktree](live.md), not what an agent says or thinks |

What Holoscape adds is the combination: a map of **domains, not folders**, that nobody has to maintain, places that **stay put**, and the repo's real **history and present** on it.

## When not to use it

- **Small repos.** With two folders and a script, the file tree is the map.
- **You need exact dependencies.** The map shows the connections worth drawing. It is not a full dependency graph.
- **Every name has to be right.** A map that grows by itself is named by a model that sees file names and no code. If that is not good enough, [write the map](map.md#pin-it-down) and keep it up to date.
- **Large monorepos.** Holoscape has been used on repos of some hundreds of commits, with around a dozen domains. Far larger ones are untested.
