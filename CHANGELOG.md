# Changelog

Before 1.0, a change that breaks callers raises the middle number.

## 0.1.1

- The licenses of the bundled code open as text in the browser, at `/licenses.txt`.
- Releases are now published by GitHub Actions, with a signed record of the commit they were built from.

## 0.1.0

The first release on npm.

- `holoscape add` turns a git repo into a map with a replay of its history. The map grows by itself: folders place new code, and Claude Code gives it proper names at quiet moments. With `--no-ai`, folders do it all.
- `holoscape open` shows your library. Each map has a timeline that ends at now, with a switch for history and one for live work in every worktree.
- `holoscape`, `holoscape/view` and `holoscape/node` put maps, replays and live work in your own page or tool.
