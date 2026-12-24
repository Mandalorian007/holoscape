# Roadmap

Each step has to hold up before the next one starts.

| Step | What | Done when |
| --- | --- | --- |
| 1. Layout | Draw three very different systems from text alone | All three look good, and a new line moves nothing you already know |
| 2. Replay | Play a repo's git history as a film | You can watch a real repo grow without losing your place |
| 3. Live | Watch a real repo. The agent keeps the file, the view lights up | You catch something you would have missed in the terminal |
| 4. Workbench | Chat, app and Holoscape side by side | You build a real feature with it open and do not want to close it |
| Later | Show planned work as ghosts before it is built. More themes | Only after the first four hold up |

Steps 1 and 2 are built and in use on one real repo. Neither is signed off yet.

Not in step 1: watching a repo, agents, chat, the app preview, git history, planned ghosts.

## Added: why replay is second

The artifact had it last. It moved up because:

- It can be cheap. Today's atlas already maps paths to items, so walking the git log shows when each one appeared and changed, with no model involved.
- It is the toughest test of steadiness, using real history instead of made-up edits.
- It works on any repo that has an atlas, without wiring up an agent.

The limit: parts that were deleted long ago are not in today's atlas, so the first version shows how the *current* system grew, not everything that ever existed.

## Added: what "live" needs

Watching files shows *what* changed but not *who* changed it. Attribution needs a second signal: one git worktree per agent, or agent hooks that report edits. Changes with neither are shown as a person's.
