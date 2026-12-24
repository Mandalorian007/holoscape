# Getting started

## Install

You need Node 22 or later and git.

```sh
npm install -g holoscape
```

Or install nothing, and write `npx holoscape` wherever these pages say `holoscape`.

## See one that is ready

Holoscape's own repo comes with a map, so this needs no AI:

```sh
git clone https://github.com/Mandalorian007/holoscape.git
holoscape add holoscape
holoscape open
```

Open http://127.0.0.1:4620 and pick Holoscape. You are at **Now**, the end of the timeline. Things to try:

- **Press play** to see how it got here, or drag along the timeline. Bars show how much changed, dots show when a domain appeared.
- **Edit a file** in the Holoscape folder. It lights up on the map within a second or two.
- **Click a block** to light up what it connects to, and list the edits made to it.
- **Open the legend** to learn the shapes.
- **Zoom or drag** to look closer. The camera then leaves you alone, until you press **Show everything**.
- **Press the download button** to save the replay as a video, at the chosen speed.

## Add your own repo

There are two ways. You can start with either and change your mind later.

**Without AI.** Folders name the map. This takes seconds and sends nothing anywhere:

```sh
holoscape add ../your-repo --no-ai
```

**With Claude.** Domains and parts get the names an owner would use:

```sh
holoscape add ../your-repo                # A repo that is new to the library
holoscape add ../your-repo --model=opus   # One you added with --no-ai before
```

For this, [Claude Code](https://code.claude.com/docs) must be installed and signed in. It is sent file names, line counts, commit subjects and the README, and no code: see [privacy](privacy.md). The history is named as it grew, moment by moment, so the first run can take some minutes. It counts toward the limits of your Claude account. See [what it costs](map.md#what-it-costs).

Reload the library page, and your repo is there.

![The library with two repos, and the switches for History and Live](images/library.jpg)

## Keep it up to date

While you have a repo open with Live on, its map and replay follow each commit on the main branch by themselves. Otherwise, run `holoscape add ../your-repo` again. Only what is new gets read and named.

## Make it yours

If a name is wrong, or has to be exactly so, see [the map](map.md#when-a-name-is-wrong). A README that says what the parts of your system are called helps.

## When something is off

| It says, or you see | What to do |
| --- | --- |
| "The library already has a …" | Two repos have the same folder name. Give one another name with `--name` |
| "The map goes by folders from step … on" | Claude could not be reached or a limit was hit. Run the same command later: it goes on from there |
| "Claude Code could not be started" | Install it and sign in, or use `--no-ai` |
| "The pages are not built yet" | You run it from a clone: run `pnpm build` there |
| "This repo cannot be watched" | The repo is not where it was when you added it. Add it again from its new place, with the same `--name` |
| No Live switch | Same reason: the repo has moved or is gone. Its history still plays |
| A part has the name of a folder | It is new. It gets a proper name [when the work is quiet](map.md#when-it-is-put-in-order) |
