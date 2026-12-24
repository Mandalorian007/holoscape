# Live

Live shows the work going on in a repo right now, on the same map as its history.

```sh
holoscape add ../shop
holoscape open
```

Pick the repo, and it opens at **Now**. There is nothing to install in the repo and nothing to set up in your agent. Holoscape asks git once a second, and only reads. Whoever edits the files, any agent or a person, shows up the same way.

![Three worktrees at work on one map, with made-up edits](images/live.jpg)

## History and Live are layers

Each has a switch, in the library and on every map. Your choice is remembered.

| On | You see |
| --- | --- |
| Both | A timeline that ends at Now. Go back to see how it got here, or press play to run through the past into the present |
| Live | Only the present, with more room for the map |
| History | Only the replay, which starts to play |

With both on, a part you pick shows its open work first, and below that what was done to it before.

## The work plays out on the map

Edits happen one after another, like steps of the history. The part hops, a ring runs out from it, and a tag names the file and its lines. A new part arrives with its first file. A commit rings through every part it holds, and their glow settles.

Open a map while work is under way, and you first see how it got there: its latest edits, in order, in about a quarter of a minute. **Replay work** shows them again. Git only knows the last change to each file, so whatever happened before you looked is one edit per file.

If your system asks for reduced motion, everything is simply there.

## What you see

| On the map | Means |
| --- | --- |
| Machinery at work, and light running along its lines | A file of this part changed less than a minute ago |
| Bright glow | A file of this part changed in the last minute or so |
| Calm glow | Uncommitted work that is resting |
| Faint glow | Committed, but not on the main branch yet. Or untouched for over a day |
| A tag | The file, its added and removed lines, and its branch when several are at work |
| Only an outline | A line on a map someone wrote, with no code yet: planned |

The line at the top says what just happened, and on which branch. Pick a part to see all the work in it, by worktree.

## Worktrees

Every git worktree of the repo is watched, wherever it lies. If each agent has its own, you see who works where. If several share one, git cannot tell them apart, and neither can Holoscape.

- Where the main branch is checked out, you see what is not committed.
- Elsewhere, you see everything that differs from where the branch left the main branch. Once the work has been merged, squashed or not, it settles.

## The map while code changes

**New code is on the map at once,** committed or not, in any worktree. Its folder decides where.

**Everything else has a place too.** Documents, settings and other files that belong to no part stand on an island called Project.

**The history follows.** With each commit on the main branch, the replay gets a step.

**At quiet moments the map is put in order.** New parts get proper names and may join another domain. You see "Map put in order", and things glide to their new places. This is the only time that anything already on the map moves. It asks Claude, unless you said `--no-ai`: see [when that happens](map.md#when-it-is-put-in-order) and [what is sent](privacy.md#naming).

### With a map you wrote

If the repo has a `holoscape.atlas`, nothing is ever renamed. Instead:

- **A branch can add its own parts.** You see the map of the main branch, plus everything the worktrees add to theirs, saved or not.
- **You can plan on it.** Add a line before the code exists, and it stands there as an outline until the first file arrives.
- **An agent can keep it up to date.** One sentence in its instructions does it: "When you add a part, add its line to `holoscape.atlas`."
- **Code without a line still appears,** next to the parts it lies among or on an island called Unmapped. Pick it to see the line that would put it on the map. Up to 12 such parts are drawn, the ones with the most changes first.

## Limits

- Files git ignores are not seen.
- In very large repos it looks less often, so that looking takes at most a fifth of the time.
- Git knows which files changed, not who changed them or why.

To show this in your own page, see [embedding](embedding.md#show-live-work).
