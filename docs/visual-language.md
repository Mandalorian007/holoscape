# Visual language

The target is the film: open [`prototype/demo.html`](prototype/demo.html) in a browser (it needs network access for Three.js). Everything in the film was placed and routed by hand. The product has to reach this look by itself.

| Agents building | One domain broken |
| --- | --- |
| ![](prototype/stills/1-agents-building.jpg) | ![](prototype/stills/2-one-domain-broken.jpg) |
| **Whole system** | **One flow traced** |
| ![](prototype/stills/3-whole-system.jpg) | ![](prototype/stills/4-one-flow-traced.jpg) |

## Elements

- **Island**: one domain, a glass slab with its name on the front edge. Domains step down in terraces from the user-facing side to outside services.
- **Item**: a labelled block with small machinery on top that shows its kind. Each appears once, on its own island.
- **Height**: a block is taller the more lines of code it has, by square root and against the largest item the repo ever had. Lock files do not count.
- **Names**: every item should be readable at every zoom. When its printed name is too small, or a block in front hides it, a tag takes over. Known gap: a back-row name can still be partly covered when the front row is offset by half a block.
- **Legend**: explains the shapes in use. It is drawn with the same models as the map.
- **Bridge**: a flat trace joining one specific item to one other item, with a round plug at each end. Events are dashed.
- **Agent**: a glowing orb with a beam to the spot it is working on. A tag above shows the current file and lines added.

## Shapes by kind

| Kind | Shape in the film |
| --- | --- |
| `page` | Upright glass screen with a wireframe layout |
| `api` | Flat rack unit with four ports; more units stack when scaled |
| `db` | Three stacked discs |
| `cache` | 3 by 3 grid of small blocks |
| `auth` | Padlock |
| `rules` | Stack of slightly turned sheets |
| `live` | Antenna with two rings |
| `job` | No direct match. The film's Dispatch dial or its unused event belt are the candidates |
| outside | Smaller, greyer island. The film uses a map pin for Maps and a card for Stripe |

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
- The camera may slowly back away as the system grows. It never swings.
- A new item takes about 2.5 to 3 seconds: outline, then block, then label, then machinery piece by piece.
- A bridge draws itself in about 1.1 seconds, once both ends exist.
- Respect `prefers-reduced-motion` by showing the finished state.

## What the effects mean

**Added.** The film's effects tell a story about a running app. In the product they describe code:

| Effect | In the film | In Holoscape |
| --- | --- | --- |
| Orb | Agent editing | The same, for agents and people |
| File tag | Agent editing | The files a step edited, over the item they belong to, with lines added and removed. Clicking an item or domain lists all its edits so far |
| Focus dimming | One domain at a time | Changed or selected items, everything else quiet |
| Lit path | One order's journey | Everything connected to a selected item |
| Red | Live service down | Checker problem, or failing build or tests if we can tell |
| Beads on bridges | Requests | Unused until they can mean something true |

## Added: where the film falls short

- Bridges cross the "Web app" and "Gateway" names, which breaks the concept's own rule.
- A file tag covers the "Orders" name while agents work.
- Domain colors will not stay distinct at 15 or more domains. Position and name must carry identity, with color as support.
- On a phone, labels at whole-system zoom need checking at real size.
