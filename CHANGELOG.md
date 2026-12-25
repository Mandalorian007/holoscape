# Changelog

Before 1.0, a change that breaks callers raises the middle number.

## 0.2.2

- Maps use the screen. Domains without links between them used to stand in one long column, tiny and with their names on top of each other. Now they fill the width of a wide screen or the height of a phone, also when they come one by one.
- Go: imports show up as bridges, found through `go.mod`.
- Tests in Go and Python files (`_test.go`, `_test.py`) no longer count as uses between parts.
- Maps in your library that grow by themselves are drawn again once when you next follow them, for example by opening their live view, so things on them move this one time. Maps you wrote keep their places. For a map that Claude names, saved answers are used again. Go and Python projects may be asked about again, because their links changed.

## 0.2.1

- **Security:** the live view and `holoscape add` no longer read files through links that lead out of the repo, into `.git` or to an `.env*` file. Before, a repo with such a link could have its target read: for its number of lines, for the parts it defines, or as the map if `holoscape.atlas` was the link. Links within the repo still work.
- **Privacy:** when the map of a followed repo is gone from the library, it is made again by folders alone. Before, Claude was asked to name it anew. `holoscape add --model=opus` brings the names back.
- A page that stops reading the live view is cut off once 32 MB wait for it, instead of filling the memory. It connects again by itself.
- Live work with a very large number of edited files no longer stops the map from following the commits.

## 0.2.0

- Live work plays out on the map, edit by edit, like the history. The edited part hops, a ring runs out from it, and its machinery runs while someone works on it. "Replay work" shows it again.
- The list of worktrees beside the map is gone. Picking a part still shows the work in it.
- Documents, settings and other files outside the map's parts have a place in live work: an island called Project.
- With `--no-ai`, a crowded folder is told apart into several parts instead of being a single one.
- A part that stands for its whole folder is called by the folder's name instead of "Core".
- For your own page: `playback()`, `view.pulse(keys)` and `working` in `view.update`.

## 0.1.1

- The licenses of the bundled code open as text in the browser, at `/licenses.txt`.
- Releases are now published by GitHub Actions, with a signed record of the commit they were built from.

## 0.1.0

The first release on npm.

- `holoscape add` turns a git repo into a map with a replay of its history. The map grows by itself: folders place new code, and Claude Code gives it proper names at quiet moments. With `--no-ai`, folders do it all.
- `holoscape open` shows your library. Each map has a timeline that ends at now, with a switch for history and one for live work in every worktree.
- `holoscape`, `holoscape/view` and `holoscape/node` put maps, replays and live work in your own page or tool.
