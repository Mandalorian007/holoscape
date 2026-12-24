# Vision

## The question it answers

You ask for something vague: "Add me a user profile thing." The agent changes 14 files. What did it actually do?

Holoscape's answer is a picture. In Accounts, Sign in and Sessions did not change, Profile page and Profile API are new, and Users gained 2 fields. It also added photo storage, which you never asked for. That is easy to miss in a diff and hard to miss here.

## The idea: one file, two speeds

- **Slow, the shape.** New pieces and new connections. The agent edits the atlas only when the system itself changes, and reads it first next time instead of digging through the code again.
- **Fast, the activity.** Which file, which agent, right now. The view watches the code, matches each change to an atlas line and lights it up. None of this is written down.

Drawing costs nothing: no model is involved. The view compares the old file with the new one and animates the difference. Any agent that can edit a text file can keep the atlas current.

## The bar for the view

LikeC4 has the right idea in text form, but it makes documentation you look up. This is something you watch.

| It must | Meaning |
| --- | --- |
| Show change | New things arrive, old things leave, and you notice |
| Pull your eye | What matters now stands out, the rest goes quiet |
| Stay put | Orders is always in the same spot, so you learn it like a neighborhood |
| Read by shape | You know a database from a page before you read the label |
| Zoom without switching | From the whole system to one file, it stays the same picture |
| Feel good to watch | Locked angle, calm motion, glass and light |

## Where it lives

In the artifact, Holoscape is one pane of a workbench inside Thunder Vision:

| Pane | Question it answers |
| --- | --- |
| Chat | Talk to the agent |
| Your app, running | What did I get? |
| Holoscape | Where is it working, and what changed? |

**Added.** Thunder Vision today is tmux sessions in browser tabs, with one hub and a device process per machine. Repos can live on any of those machines, so the part that watches a repo has to run where the repo is. Holoscape is therefore planned as a standalone package with an embeddable view, and Thunder Vision as its first host.

## Scope

In: the atlas and its checker, automatic layout, live activity from agents and people, git replay, planned work shown as ghosts, the workbench.

**Added.** Out for now: production traffic and health. The film shows live requests, an outage and a dinner rush, but the written concept only ever describes watching *code*. Runtime monitoring needs instrumentation in every app and is a different product. The film's effects are kept, with code-side meanings (see [visual language](visual-language.md#what-the-effects-mean)).
