# Releasing

A version tag publishes to npm, from GitHub Actions. npm trusts [publish.yml](../../.github/workflows/publish.yml) in this repo (trusted publishing), so no token is stored anywhere.

## Each release

1. Give the version a section in [CHANGELOG.md](../../CHANGELOG.md), and set it in `package.json`. Before 1.0, a change that breaks callers raises the middle number
2. CI is green on `main`
3. `git tag v<version> && git push origin v<version>`

The workflow tests, publishes, runs the published command once, and makes a GitHub release from the changelog. If it fails halfway, run it again: a version that is on npm already is skipped.

## The first time

npm only trusts a workflow for a package that exists, so the owner publishes the first version by hand:

1. `npm login`, with two-factor authentication on
2. `npm publish --dry-run`: only `dist`, `package.json`, README and LICENSE are in it
3. `npm publish`
4. On npmjs.com, in the settings of the package under *Trusted publishing*, add GitHub Actions: user `Mandalorian007`, repository `holoscape`, workflow `publish.yml`, no environment. Tick direct publishing, since npm otherwise only lets a workflow prepare a release for approval
5. Within two days, release a version through the workflow, or npm drops that setting again
6. Then choose "Require two-factor authentication and disallow tokens" under *Publishing access*

## What is in the package

The built pages contain other people's code. `scripts/licenses.mjs` writes their license texts to `dist/site/licenses.txt` with every build, and fails if one is missing. Images in the README have full addresses, since npm does not show relative ones everywhere.
