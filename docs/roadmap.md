# Roadmap

Each step has to hold up before the next one starts.

| Step | What | State |
| --- | --- | --- |
| 1. Layout | Draw very different systems from text alone, and move nothing you already know | Works |
| 2. Replay | Play a repo's git history as a film | Works |
| 3. Package | A public repo, then an npm package | Repo is here, npm is next |
| 4. Live | Watch a repo while agents and people work in it, on one timeline with its history | Works, new |
| 5. A map that grows by itself | Nobody writes or maintains it | Works, new |
| 6. Workbench | Chat, running app and map side by side | An idea |
| Later | More themes | An idea |

## What live does not know

Git shows *what* changed and in which worktree, not *who* changed it. Two agents in one worktree look like one. Agent hooks could tell them apart, but they tie Holoscape to certain agents, so it does without. See [live](live.md).

## Known gaps

- A map that grows by itself can still move things when it is put in order. How often that disturbs people is not known yet.
- Only Claude Code can name a map. Without it, folders do.
- A name in the back row can be partly covered by a block in front.
- With more than about 15 domains, colors repeat. Position and name have to carry the meaning.
- Repos with many thousands of commits are untested.
