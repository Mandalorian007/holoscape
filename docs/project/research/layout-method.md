# Layout method

**Recommendation: write a small layout engine ourselves, with no layout library.** Islands sit on a fixed grid of plots separated by streets. Each plot reserves room for its island to grow, and bridges run only in the streets. Because a street is never built on, a new island cannot land on an old bridge, so "nothing moves" holds by construction.

A throwaway prototype of about 90 dense lines (not in this repo) tested this. Nothing moved in any edit sequence. A new layout of 15 islands and 40 bridges took 44 ms. All numbers here come from that prototype on random systems, in Node 25 on an Apple M4. It has not been run in a browser or on a phone, or judged in the 3D view.

## The algorithm

### Units and plots

Everything is an integer. One lane is 0.11 world units, about three bridge widths.

| Thing | Size in lanes |
| --- | --- |
| Item | 8 wide, 6 deep, 3 to a row |
| Island | 27 wide. From the front: name strip 3, aisle 3, item row 6, then aisle 4 and item row 6 for each further row |
| Street | 10 on every side. 7 also worked for new layouts |

- A **row** of plots is one terrace. Its depth is fixed when it is created: the item rows its largest island needs, plus one spare, up to 4.
- Islands grow **backward**, away from the camera. The name and front edge stay put, and the new items appear behind.
- Empty item slots, empty plots and the written part of the name strip are obstacles from the start.
- The lane directly along an item's face is for bridges arriving or leaving, never for passing. Without this rule, one passing bridge blocked every port on the item.

### Placing from scratch

1. Drop links that close a cycle, using a depth-first walk in file order. Layer = longest path from the start. Outside services go in a layer of their own at the front.
2. For each row width from 1 to 6, pack the layers into rows. A layer may share a row with the next one; outside services never do.
3. Inside each row, swap columns while that lowers the cost. Never swap between rows. When the prototype allowed it, Delivery ended up beside the Web app.
4. Keep the width with the lowest `cost × (1 + 0.6 × |ln(aspect ÷ 1.5)|) + 0.8 × plots`.

Cost, summed over linked island pairs and multiplied by the number of bridges: `rows apart + 1.2 × columns apart`, plus 3 if it points up, 2.5 if both share a row, and 1 if it must pass another plot. These weights are starting points. They gave the food app 3 rows where the film has about 5, so tune them by eye.

### Adding and removing

- **New item:** lowest free slot on its island. If the island is full, it goes on its first annex with room.
- **New annex:** the nearest free plot, with the same color and name ("Orders 2"), joined to its parent by a wide causeway.
- **New island:** the free plot with the lowest cost, including one ring outside the map, which costs 2 extra. New rows are added only at the front or back.
- **Removed:** its place is freed. Keep the last place in the lock, so undoing or switching back a branch returns it there if it is still empty. The prototype does not do this yet.
- Process everything in file order. Break ties by row, then column, then id.

### Routing

Use A* on the lane grid, with state (cell, direction).

- **Cost:** 1 per lane, 6 per bend, 12 per crossing.
- **Hard limits:** no items, names or other plots. Two bridges never share a lane. They may cross at right angles, but not on a bend.
- **Ports:** front and back faces of an item, middle first.
- **Order:** shortest first, then by id. For a new layout only, reroute every bridge once more.
- **Ties:** compare integer cost, then state number. Use no floats, clock or random numbers in the router.
- **Existing routes** are loaded as occupied lanes and never recalculated. If a removed bridge leaves an old detour, the detour stays until a tidy.
- **No free lane:** share one at a cost of 60 per cell, and count it. Never cross a name. Prefer sharing with a bridge from the same item, so it reads as one trunk. That preference is untested.
- **Events (`~>`)** route the same way. The dashes are only drawing.

This replaces the separate lane-spacing stage that libavoid needs, because lanes are already part of the grid.

### What the lock holds

```
version
bounds   lowest and highest column ever used
rows     number, item rows reserved
plots    island or annex -> row, column, color slot
items    domain.id -> plot, slot
routes   from, to, kind -> corner points, as (row, offset, column offset)
gone     last place of removed things
```

Offsets are measured from a row and from column 0, so adding a row at the back changes no stored number. Bounds only grow. Shrinking them after a removal corrupted stored routes in the prototype.

Write one entry per line, sorted by id. After a merge, keep every valid entry and re-place only those that clash, with the lower id keeping its place. That is better than the full rebuild `layout.md` accepts now.

### Git replay

**Plan backward from today's map.** Start with the live lock, then add everything that ever existed and has since gone, using the normal "add" step. Each frame shows the part that was alive then. Nothing moves during playback, and the replay ends on the map the person already knows.

- Two things that never existed at the same time may share a place, but only once space is short.
- Early frames will be sparse. Start the camera close and let it back away.
- Compared with planning the whole history from scratch, bridges were 4% longer and crossings 26% higher. That is a fair price for ending on the familiar map.
- The test drew all bridges from all times at once. Letting bridges with separate lifetimes reuse lanes should do better.

## What the prototype showed

New layouts, median of 9 random systems:

| Islands, bridges | Time | Slowest | Crossings | Most shared lanes |
| --- | --- | --- | --- | --- |
| 6, 10 | 5 ms | 7 ms | 1 | 0 |
| 15, 40 | 44 ms | 58 ms | 56 | 2 |
| 20, 60 | 110 ms | 155 ms | 151 | 6 |
| 20, 100 | 377 ms | 446 ms | 460 | 25 |

"Shared lanes" counts bridges that found no free lane.

Edits, median of 6 random systems, compared with a new layout of the same final file:

| Edits | Things moved | Slowest edit | Bridge length | Crossings |
| --- | --- | --- | --- | --- |
| 30 items on one island of 6 | 0 | 35 ms | 0.94× | 1.16× |
| 30 items on one island of 15 | 0 | 39 ms | 1.06× | 1.12× |
| 30 items spread over 15 islands | 0 | 17 ms | 0.94× | 1.16× |
| 200 mixed edits | 0 | 43 ms | 1.14× | 1.64× |
| 500 mixed edits | 0 | 98 ms | 1.10× | 1.45× |

The new layout is itself only a simple heuristic, so these ratios flatter the edited map. Random links are also messier than real systems.

**After 30 additions to one island** nothing breaks, but the domain is split over 4 or 5 annexes. That is honest but ugly. Show a hint at the second annex that the domain may need splitting.

## Where "nothing ever moves" breaks down

Not where I expected. Length and area hold up. **Meaning goes first:** after 150 mixed edits, 37% of links between islands pointed up the terraces, against 12% in a new layout. The map stops reading from users down to outside services. The random edits ignore layers, so real systems should drift more slowly.

The second limit is **crossings**. Around 60 bridges the picture is tangled even when new, and no router fixes that. Fade bridges until something is selected, or draw one thick bridge per pair of islands when zoomed out.

The least bad escape, in order:

1. Leave everything where it is and show a quiet "tidy available" mark. Suggested triggers: upward links 15 points above a new layout, crossings 1.5×, or any shared lane that a new layout avoids. Check in the background.
2. `tidy bridges`: reroute bridges and move no island. This is cheap and keeps the mental map, so offer it first.
3. `tidy`: a full new layout, only on request, animated slowly. Match new positions to old ones where the cost is equal.

Never tidy automatically.

### Other changes to the design

- **State what "stable" covers.** Items, islands and existing bridges stay. The camera may back away, so screen positions do change.
- **The picture depends on edit order.** Adding two lines together or one at a time can give different maps. Test repeatability on the same atlas *and* lock.
- **Names at a fixed screen size conflict with this layout.** When zoomed out, a name outgrows the strip reserved for it and bridges will cross it. Reserving the whole strip is not the answer: across 500 mixed edits, with streets also cut to 7, shared lanes rose from 9 to 106. Draw names above bridges on a solid backing, and cap their size.

## Tests

Must always hold, after every step of long random edit sequences:

- No change in the plot, slot or route of anything that still exists.
- No overlaps, no bridge over a name, and no bridge through another island.
- Same atlas and lock give a byte-identical new lock. Run in both Node and a browser.
- Remove then re-add, with nothing in between, returns the same place.
- Every replay frame matches the planned positions, and the last frame matches the live lock.

Track, with a limit per proof file:

- Crossings, bends, shared lanes, and route length ÷ straight distance.
- Upward links, aspect ratio, and share of plots in use.
- The same numbers divided by those of a new layout. This is the price of steadiness.
- For `tidy` only: total distance moved, and how many pairs swapped left/right or front/back order. Both come from Diehl and Görg.
- Time at 15 islands and 40 bridges: under 100 ms on a laptop. Run layout in a worker so a slow phone does not freeze.

## Rejected

| Option | Why not |
| --- | --- |
| Reserve everything an island will ever need | Only possible when the future is known. M3triCity does this and reports mostly empty early frames |
| Grow and push neighbors aside (EvoCells) | Moves things |
| Pull islands gently toward old positions (IslandViz history) | They still drift. People in its small study disliked the slight movement |
| A steadiness dial (Görg and others) | Useful for choosing how far `tidy` may go. Everyday edits need zero movement, not a little |
| Endless growth corridors, as on IslandViz islands | They fit hexagon coastlines. On a grid they would block streets |
| Shortest routes on a visibility graph, then spacing them apart | The right choice for free-form diagrams. Spacing shifts existing lines, and our grid does not need it |

### Libraries

Sizes were measured from the npm packages on 2026-12-23.

| Library | Gzipped | Licence | Verdict |
| --- | --- | --- | --- |
| elkjs 0.12.2 | 478 KB | EPL-2.0 or GPL-3.0+ | Interactive mode uses old positions as hints. I found no promise that nothing moves |
| libavoid-js 0.5.0 | 177 KB, plus loader | LGPL-2.1+ | Best fallback if our router fails. Fixed islands, good routes. Old routes staying put is not its goal |
| WebCola 3.4.0 | 23 KB | MIT | Placement by constraints. Does not solve routing between streets |
| dagre 3.1.5 | 18 KB | MIT | Layered from scratch. No lock |
| yFiles | not measured | Commercial | Closest match: partial layout leaves fixed parts "completely unchanged". Ruled out for open source |
| libavoided-js 0.1.3 | not measured | MIT | Claims to be deterministic. Very new and not tested |

All the open licences could work in an open source release. Size and the no-move guarantee decide it, not licence.

## Sources

**Read in full** (reference lists skimmed)

- [Dynamic Graph Drawing of Sequences of Orthogonal and Hierarchical Graphs](https://www.st.uni-trier.de/diehl/pubs/gd04.pdf), Görg and others, 2004.
- [Graphs, They Are Changing](https://www.st.uni-trier.de/diehl/pubs/GD02_LNCS.pdf), Diehl and Görg, 2002. Plan all frames at once, share places between things that never coexist, and measure movement.
- [Orthogonal Connector Routing](https://web.archive.org/web/2020/http://users.monash.edu/~mwybrow/papers/wybrow-gd-2009.pdf), Wybrow and others, 2009. The basis for the router. Leaves crossings out of the cost.
- [Seeing Around Corners](https://web.archive.org/web/2020/http://users.monash.edu/~mwybrow/papers/marriott-diagrams-2014.pdf), Marriott and others, 2014. Faster only on graphs far larger than ours.
- [M3triCity](https://conferences.computer.org/icsme/pdfs/VISSOFT2020-21GoJXGHj7IxcVsXivi2jW/991400a022/991400a022.pdf), Pfahler and others, 2020.
- [IslandViz with history](https://conferences.computer.org/icsme/pdfs/VISSOFT2020-21GoJXGHj7IxcVsXivi2jW/991400a012/991400a012.pdf), Heidmann and others, 2020. Tasks were faster with history (12 people), but the older version also had loading pauses.
- [Mental Map Preservation Helps User Orientation](https://rd.springer.com/content/pdf/10.1007/978-3-642-36763-2_42.pdf), Archambault and Purchase, 2012. With 28 people, steady layouts made finding places and following paths faster and more accurate. It also cites earlier studies that found no benefit for other tasks.
- [EvoCells](https://doi.org/10.5220/0006617102730280), Scheibel and others, 2018.
- yFiles guides: [incremental](https://docs.yworks.com/yfiles-html/dguide/layout-incremental_layout/) and [partial](https://docs.yworks.com/yfiles-html/dguide/partial_layout/) layout.
- [ELK and libavoid](https://eclipse.dev/elk/blog/posts/2022/22-11-17-libavoid.html), blog post, 2022.

**Read in part**

- [New Quality Metrics for Dynamic Graph Drawing](https://arxiv.org/pdf/2008.07764), Meidiana and others, 2020. All but the end. It compares change in the picture with change in the graph. Its measures are defined for a fixed set of nodes, so they do not fit directly.
- Incremental Connector Routing, Wybrow and others, 2005. Introduction and results.
- ELK Layered option list, and the libavoid-js README.
- [ExplorViz](https://arxiv.org/abs/2109.14217). Abstract and a text search only; I found nothing on stable layout.

**Not opened, or search summary only**

- [Visual Navigation of Compound Graphs](https://www.academia.edu/109474091/Visual_Navigation_of_Compound_Graphs). The site refused access.
- [Fößmeier 1997](https://link.springer.com/chapter/10.1007/3-540-63938-1_55), on adding to orthogonal drawings without changing them. The most relevant paper I could not read.
- [EvoStreets](https://doi.org/10.1145/1879211.1879239), Steinbrückner and Lewerentz, 2010. Known here only through papers that cite it: new parts go at the end of a street.
- ELK's interactive mode beyond the option list. The verdict above rests on search summaries.
