# Visual language

The look comes from a short concept film, scripted and placed by hand before any of this was built. "The film" below means that one. The product has to reach its look by itself, for any system.

![A replay in the middle of its history](../images/player.jpg)

## Elements

- **Island**: one domain, a glass slab with its name on the front edge. Domains step down in terraces from the user-facing side to outside services.
- **Item**: a labelled block with small machinery on top that shows its kind. Each appears once, on its own island.
- **Height**: a block is taller the more lines of code it has, by square root and against the largest item the repo ever had. Lock files do not count.
- **Names**: every item should be readable at every zoom. When its printed name is too small, or a block in front hides it, a tag takes over. Known gap: a back-row name can still be partly covered when the front row is offset by half a block.
- **Legend**: explains the shapes in use. It is drawn with the same models as the map, and has a place of its own, so it never covers the map.
- **Bridge**: a flat trace joining one specific item to one other item, with a round plug at each end. Events are dashed.
- **Work**: the item glows while it is worked on and cools down after. A tag above shows the file, its lines added and removed, and the branch when several are at work. The film's glowing orb for an agent is not built: git does not know who edits.

## Shapes by kind

| Kind | Shape |
| --- | --- |
| `page` | Upright glass screen with a wireframe layout |
| `api` | Flat rack unit with four ports; more units stack when scaled |
| `db` | Three stacked discs |
| `cache` | 3 by 3 grid of small blocks |
| `auth` | Padlock |
| `rules` | Stack of slightly turned sheets |
| `live` | Antenna with two rings |
| `job` | Gear |
| `engine` | Row of upright fins |
| `asset` | Crystals |
| `tool` | Toolbox |
| outside | Globe, on a smaller, greyer island |

## Values from the film

| Thing | Value |
| --- | --- |
| Background | `#070b12` |
| Camera | Perspective, 24° field of view, yaw -0.2 rad, pitch 0.72 rad, locked |
| Island | 2.95 × 1.25, 0.34 thick, corner radius 0.12 |
| Item | 0.86 × 0.62, 0.28 high, spaced 0.94 apart |
| Bridge | 0.038 wide; event dashes about 0.085 long |
| Terrace drops | 0, 0.4, 0.85, 1.3, 1.65 |
| Glass | Translucent, brighter where a surface turns away, fine scan lines, additive edge lines |
| Tone | ACES filmic, exposure 1.5 |
| Out of focus | Dimmed to 10% |

| Domain in the film | Color |
| --- | --- |
| Web app | `#4db4ff` |
| Gateway | `#7f9dff` |
| Places | `#ff6a4d` |
| Orders | `#ffb01f` |
| Delivery | `#a674ff` |
| Payments | `#2fe08a` |
| Outside | `#9db6cc` |

## Motion

- When the file changes, animate only the difference.
- The camera keeps the whole map in view by itself, clear of panels, and backs away slowly as the system grows. It never swings. Zooming or dragging pauses that, and Show everything gives it back.
- When the map is put in order, things glide from their old places to the new ones, and the page says so.
- A new item takes about 2.5 to 3 seconds: outline, then block, then label, then machinery piece by piece.
- A bridge draws itself in about 1.1 seconds, once both ends exist.
- Respect `prefers-reduced-motion` by showing the finished state.

## What the effects mean

The film's effects tell a story about a running app. In the product they describe code:

| Effect | In the film | In Holoscape |
| --- | --- | --- |
| Orb | Agent editing | Not used. A glow and a tag mark the work of agents and people alike |
| File tag | Agent editing | The files a step edited, over the item they belong to, with lines added and removed. Clicking an item or domain lists all its edits so far |
| Focus dimming | One domain at a time | Changed or selected items, everything else quiet |
| Lit path | One order's journey | Everything connected to a selected item |
| Outline only | Not built yet | On the map, with no code behind it: planned |
| Red | Live service down | Checker problem, or failing build or tests if we can tell |
| Beads on bridges | Requests | Unused until they can mean something true |

## Where the film falls short

- Bridges cross the "Web app" and "Gateway" names, which breaks the concept's own rule.
- A file tag covers the "Orders" name while agents work.
- Domain colors will not stay distinct at 15 or more domains. Position and name must carry identity, with color as support.
- On a phone, labels at whole-system zoom need checking at real size.
