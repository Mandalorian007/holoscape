# Roadmap

Each step has to hold up before the next one starts.

| Step | What | State |
| --- | --- | --- |
| 1. Layout | Draw very different systems from text alone, and move nothing you already know | Works |
| 2. Replay | Play a repo's git history as a film | Works |
| 3. Package | A public repo, then an npm package | Repo is here, npm is next |
| 4. Live | Watch a repo while agents and people work in it | Not started |
| 5. Workbench | Chat, running app and map side by side | An idea |
| Later | Planned work as ghosts before it is built. More themes | An idea |

## What live needs

Watching files shows *what* changed but not *who* changed it. That takes a second signal: one git worktree per agent, or agent hooks that report edits. The view can already show activity, see [embedding](embedding.md#show-activity). What is missing is the watcher.

## Known gaps

- A name in the back row can be partly covered by a block in front.
- With more than about 15 domains, colors repeat. Position and name have to carry the meaning.
- Repos with many thousands of commits are untested.
