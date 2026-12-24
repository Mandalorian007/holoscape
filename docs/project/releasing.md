# Releasing

Holoscape is not on npm yet. `"private": true` in `package.json` prevents publishing by accident.

## Before the first release

- [ ] Decide on the name. `holoscape` was free on npm on 2026-12-24
- [ ] Sign in to npm as the owner, with two-factor authentication on
- [ ] The built pages in `dist/site` contain Three.js, troika and Mediabunny. Ship their license texts with them (MIT, and MPL-2.0 for Mediabunny, which also asks for a pointer to its source)
- [ ] Turn relative image links in the README into full ones, since npm does not resolve them for every reader
- [ ] Replace "run it from a clone" in the README, [getting started](../getting-started.md) and [embedding](../embedding.md) with `npx holoscape` and `npm install holoscape`
- [ ] Remove `"private": true`

## Each release

1. `pnpm test`, `pnpm test:visual` and `pnpm test:package` pass
2. Set the version. Before 1.0, a change that breaks callers raises the middle number
3. `npm pack --dry-run`: only `dist`, `package.json`, README and LICENSE are in it
4. `npm publish`, then tag the commit `v<version>` and push the tag
5. In an empty folder: `npx holoscape@<version> --version`

Later, publish from GitHub Actions with npm's trusted publishing, so that no token is stored.
