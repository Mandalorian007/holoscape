# Layout

This is the hard part. In the film every island was placed and every wire routed by hand. The real thing has to look that good for any system, by itself, and adding one piece must not reshuffle everything. Prove it before anything else.

## Rules

- Automatic for any file. No per-system tweaks.
- Stable: adding or removing a line must not move existing islands or items.
- Same file, same layout, every time.
- Bridges never cross a name and avoid running through other islands.
- Readable at phone width and on a laptop.

## Pretty or steady

**Steady wins.** Never move what is already on screen to make room. It can get untidy, but you never get lost. A separate "tidy" command may lay everything out again, only when asked and slowly enough to follow.

## Two of these rules conflict

"Adding or removing a line moves nothing" and "same file, same layout" cannot both hold if the atlas is the only input. A steady picture depends on the order things arrived. After ten edits it will differ from a fresh layout of the same final file.

**Resolution: a layout lock**, like a package manager's lockfile.

```
layout(atlas, previous lock) -> new lock
```

- The atlas stays free of positions, as the concept demands. Agents never read or write the lock.
- Same atlas and same lock always give the same picture. With no lock, the atlas alone decides.
- The lock is committed, so every machine and teammate learns the same neighborhood.
- `tidy` means: throw the lock away and lay out again.
- After a merge, valid entries stay and only clashing ones are placed again. A lost lock is rebuilt, at the cost of one reshuffle.

The method is chosen and explained in [research/layout-method.md](research/layout-method.md): islands on fixed plots, with room behind each to grow and streets between them for bridges.

Git replay is a different case. The whole history is known in advance, so places can be reserved for every frame before playing. The plan starts from today's map, so a replay ends on the picture you already know. This holds for a map someone wrote. A [map that grows by itself](../map.md) knows only the past, so it is laid out step by step, and may move things when it is put in order.

## Proof

Three files, no hand placement:

1. A food delivery app, 6 domains.
2. A personal site, 2 domains.
3. A messy business system, 15 or more domains, many bridges.

Automated checks:

- Adding a line leaves every existing position unchanged. the same for removing one, and for long random sequences of edits.
- no overlapping islands, no bridge over a name, and a count of bridges through other islands.
- Editing the file updates the picture in under a second.

Whether it *looks* good is judged by eye, on screenshots of all three at phone and laptop size.

## Research

The concept's reading list. The [method note](research/layout-method.md#sources) says which were read. Search terms: dynamic graph drawing, mental map preservation, compound graph layout, orthogonal edge routing.

| Source | Why |
| --- | --- |
| [Dynamic Graph Drawing of Sequences of Orthogonal and Hierarchical Graphs](https://link.springer.com/chapter/10.1007/978-3-540-31843-9_24) (Goerg, Birke, Pohl, Diehl 2004) | A setting for how much tidiness to trade for steadiness. Start here |
| [New Quality Metrics for Dynamic Graph Drawing](https://arxiv.org/pdf/2008.07764) | Ways to measure steadiness, useful for tests |
| [Visual Navigation of Compound Graphs](https://www.academia.edu/109474091/Visual_Navigation_of_Compound_Graphs) | Opening and closing groups while the rest stays put |
| [IslandViz](https://www.dlr.de/en/sc/research-transfer/projects/islandviz) ([source](https://github.com/DLR-SC/island-viz)) | Software modules as islands, in VR. The closest look to this one |
| [IslandViz with history](https://conferences.computer.org/icsme/pdfs/VISSOFT2020-21GoJXGHj7IxcVsXivi2jW/991400a012/991400a012.pdf) | The islands, showing change over time |
| [ExplorViz](https://arxiv.org/abs/2109.14217) | Running software live, as a 3D city |

## Stack

TypeScript, strict. Three.js. Parser, layout and renderer are separate modules. Parser and layout are pure functions with tests.
