# Live

The live view shows the work going on in a repo right now, on the same map as its replay.

```sh
holoscape add ../shop
holoscape open        # Then choose Live
```

There is nothing to install in the repo and nothing to set up in your agent. Holoscape asks git once a second and only reads. Whoever edits the files, any agent or a person, shows up the same way.

![Three worktrees at work on one map, with made-up edits](images/live.jpg)

## What you see

| On the map | Means |
| --- | --- |
| Bright glow | A file of this part changed in the last minute or so |
| Calm glow | Uncommitted work that is resting |
| Faint glow | Committed, but not on the main branch yet. Or untouched for over a day |
| A tag | The file, its added and removed lines, and its branch when several are at work |
| Only an outline | A line on the map with no code yet: planned |
| An island called Unmapped | New code that no line of the map covers |

Beside the map is a list of worktrees with their files. Choose a worktree to see it alone, or a part to see all the work in it.

## Worktrees

Every git worktree of the repo is watched, wherever it lies. If each agent has its own, you see who works where. If several share one, git cannot tell them apart, and neither can Holoscape.

- Where the main branch is checked out, you see what is not committed.
- Elsewhere, you see everything that differs from where the branch left the main branch. Once the work has been merged, squashed or not, it settles.

## The map while code changes

Keep the map in the repo, as `holoscape.atlas` at its root. Then:

- **A branch can add its own parts.** The live map is the one on the main branch, plus everything the worktrees add to theirs, saved or not.
- **You can plan on it.** Add a line before the code exists, and it stands there as an outline until the first file arrives.
- **An agent can keep it up to date.** One sentence in your agent's instructions does it: "When you add a part, add its line to `holoscape.atlas`."

Without a line, new code still appears. Its folder becomes a part, next to the parts it lies among, or on the island called Unmapped. Pick it to see the line that would put it on the map. Holoscape never edits the map, and no model is asked.

What is already on the map does not move when parts come and go.

## Limits

- Files that belong to no part and are not code, such as notes, are in the list but not on the map.
- Up to 12 unmapped parts are drawn, the ones with the most changes first.
- Files git ignores are not seen.
- In very large repos it looks less often, so that git is busy at most a fifth of the time.

To show this in your own page, see [embedding](embedding.md#show-live-work).
