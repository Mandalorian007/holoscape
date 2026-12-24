# Messaging

What we say about Holoscape and why, built on jobs to be done. The README and [jobs](../jobs.md) follow this page. If they disagree, fix one of them.

**State: a hypothesis.** It rests on one person's use and on reading. No one has been interviewed. See [what to test](#what-to-test).

## The method, briefly

People do not buy a product for what it is. They hire it to make progress in a situation. Two tools help here:

- **Job stories**: *When (situation), I want to (motivation), so I can (outcome).* They came out of Intercom and were refined by [Alan Klement](https://www.intercom.com/blog/using-job-stories-design-features-ui-ux/), who argues that personas say who someone is, but not what causes them to act. [Jim Kalbach](https://alistapart.com/article/jobs-to-be-done/) tells the history.
- **Four forces**: [Bob Moesta and Chris Spiek](https://jobstobedone.org/the-four-forces/) describe what moves someone to switch. The push of the situation and the pull of the new thing have to be stronger than the anxiety about it and the habit of the present.

## The main job

> When a codebase changes faster than I can read it, I want to see what it has become and where the work went, so I can stay answerable for it.

| Side of the job | |
| --- | --- |
| Functional | Know which parts appeared, grew or went, and where to look closely |
| Emotional | Feel at home in the system again, instead of being a visitor |
| Social | Be able to explain it to others, in words we share |

## Job stories

| | When | I want to | So I can |
| --- | --- | --- | --- |
| **Keep up** | agents or teammates changed more than I could follow | see which parts were touched, and what is new | decide what to review closely |
| **Get back in** | I return after weeks | have the whole system in view, with things where I left them | start in the right place |
| **Explain it** | I walk someone through the system | show a picture in our own words | talk about the same thing |
| **Show it in my tool** | I build something for developers | embed a map and feed it my data | skip building layout and rendering |

The first is the lead. The second is the easiest to show in a minute. The fourth is for another reader, and gets its own section and guide.

## Four forces, for "keep up"

| Force | What it is | What we do about it |
| --- | --- | --- |
| **Push** | Diffs pile up faster than they are read. Tests pass, and still nobody could draw the system | Name this situation first, before any feature |
| **Pull** | A month of work in 23 seconds, and the work of this minute on the same map | The film is at the top of the README |
| **Anxiety** | "Does my code go to a model?" "Will it touch my repo?" "Is it a toy?" "Do I have to maintain it?" "Will the map be wrong?" | Say it before the first command: no code is sent, and there is a way with no AI. Read only. The map grows by itself, and can be pinned down |
| **Habit** | The file tree, `git log`, asking the agent, the diagram on the wiki | Do not ask people to give these up. One command, nothing added to the repo |

## What people use today

| Alternative | Good at | Where it leaves this job undone |
| --- | --- | --- |
| Reading diffs | Whether a change is right | Does not add up to a picture of the whole |
| Asking an agent for a summary | Quick, any question | Text again, different each time, nothing to recognise |
| [Gource](https://github.com/acaudwell/Gource) | History as a film, for any repo at once | Shows folders and files, not domains and connections |
| [LikeC4](https://github.com/likec4/likec4) | Architecture as code, several levels | A diagram of a state, not of the work |
| [CodeCharta](https://github.com/MaibornWolff/codecharta) | Metrics as a city | Answers "how complex", not "what is this" |
| [codometer](https://github.com/ajmalali/codometer) | A live module map for coding agents, with a recorder | The closest one. It reads the session logs of three agents, so it knows who did what, and watches files for the rest. We read only git: less about the agent, but every worktree on one map of domains, with the history behind it |
| [lot-map](https://github.com/alexeyw/lot-map) | What an agent does right now, beside the chat | Shows the agent's steps, not the system |

Read on 2026-12-24, from their own READMEs. Check again before quoting.

## What we say

- **One line:** See what your codebase has become, without reading every diff.
- **One sentence:** Holoscape turns a git repo into a map of its domains, replays how it was built, and shows the work going on right now.
- **For builders:** A repo in, a living map of the system out.

Words we use: *map, domain, part, bridge, replay*. We avoid *AI-powered, revolutionary, observability, digital twin*.

## What we may claim

| Claim | Because |
| --- | --- |
| New parts never push old ones aside | The layout has tests for it, with long random series of edits. Say it this way: putting the map in order can move things |
| Nothing to maintain | New code finds its place from its folder, and names come at quiet moments |
| No code is sent to a model | The prompt is put together in one file, `src/node/names.ts`, from paths, counts, commit subjects and the README. Claude runs without tools in an empty folder |
| Your repo is only read | It runs `git` commands that read, and Claude Code never gets to see the folder |
| Works without AI | `--no-ai` and `--map` never start a model, and the package test runs that way |
| Runs on your machine | The server listens on 127.0.0.1, and the pages load nothing from elsewhere |

| We do not say | Because |
| --- | --- |
| "Nobody else does this" | codometer comes close, and others do parts of it |
| "Nothing leaves your machine" | Naming sends file names, commit subjects and the README. Only `--no-ai` or a written map makes it true |
| "Watch your agents live" | We see files and worktrees, not agents. Say "watch the work live" |
| "Understand any codebase" | It shows shape and history. Understanding still takes reading |
| "Finds problems", "safer AI code" | It judges nothing |
| Time saved, or numbers of users | Not measured |

## Does the push exist?

Two things found on 2026-12-24. They support that the situation is real, not that Holoscape solves it.

- A [survey reported by InfoQ](https://www.infoq.com/news/2026/10/survey-complex-codebases-agents/) of 300 senior engineering leaders: 35% of generated code reached production before the team fully understood it. It was paid for by a vendor, Undo, and covers mission-critical software, mostly in C and C++.
- [A review of 76 practitioner sources](https://arxiv.org/abs/2610.37888) on "cognitive debt": loss of understanding can build up unnoticed behind working code and passing tests. Only its abstract was read.

## What to test

1. Do people who run several agents a day come back to a replay a second time without being asked?
2. Is "keep up" the job, or is it "get back in"? Ask about the last time it happened, not about the product.
3. Do they recognise their system in the names the map gave itself? How many write their own map after all?
4. Does it bother them when the map is put in order?
5. Does the privacy note stop people? Ask who uses `--no-ai`, and why.
6. Do they leave Live open, or only look at the history?
