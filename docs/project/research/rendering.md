# Rendering

How the renderer reaches the film's look for any atlas: up to 20 islands, 120 items, 80 bridges. December 2026.

Labels: **[tested]** a small experiment on an M4 Mac, **[docs]** read in current documentation or source, **[inferred]** judgement.

## Recommendation

Three.js **0.188.0**, pinned exactly, with `WebGLRenderer`. Keep the film's cheap glass. Do not use one mesh per part: merge all glass into one mesh and keep each part's live state in a small texture. Draw names with troika text and a bundled font. Draw only when something changes.

The film uses about 450 draw calls for 19 items. The same approach at full size needs about 2,600. The merged version needs 4 and looks the same. **[tested]**

### 1. Three.js and the renderer

- The film's scene, run on r188 with four fixes, matches r128 closely: 2,150 of 741,000 pixels differ visibly. Without the fixes the colors are clearly wrong. **[tested]** (Finished still only; agent lights were off.)

| r128 | r188 |
| --- | --- |
| Colors converted by hand | Remove the conversion. Three.js now does it, and doing it twice causes the wrong colors |
| `outputEncoding`, `texture.encoding` | Output is sRGB by default. Set `texture.colorSpace = SRGBColorSpace` |
| Hemisphere and directional intensity | Multiply by π |
| Point lights (agent orbs) | Falloff changed and has no exact conversion. Retune by eye |
| Global script | ES modules only |
| Shader injection | The film's one hook, `emissivemap_fragment`, still works. Others were renamed |

- r188 changed how hemisphere light hits standard materials, and more such changes will come. Write the glass as **our own small `ShaderMaterial`** (two directional lights, sky light, edge glow, scan lines, a few orb lights). Upgrades then cannot shift the look. A version of this differed from the standard material in 0.2% of pixels. **[tested]**
- WebGPU: not yet. The manual still calls `WebGPURenderer` experimental and recommends `WebGLRenderer` for pure WebGL 2 apps. It cannot run custom GLSL materials. `WebGLRenderer` is maintained but gets no large new features, so a move will come one day. Keep all shader code in one module. **[docs]**

### 2. Glass at scale

- One mesh for all glass, one for edge lines, one for bridges, one for text.
- Each vertex carries a part number. A small float texture holds that part's position, scale, opacity, color and glow. Animating, dimming or turning red only rewrites a few numbers.
- The camera direction is locked, so back-to-front order is fixed for a layout. Sort once when the layout changes, not every frame.
- Cache each kind's shape and rebuild the mesh when a piece arrives: 1.4 to 7 ms. Rebuilding shapes from scratch took 160 ms, a visible stutter. **[tested]**
- Use simpler corners on small parts. This halves the triangles, to about 100,000.
- Bridges are flat ribbons that store distance along the path. The shader does the dashes and the drawing-in.
- Glow around orbs and hot spots is a soft sprite, as in the film. No bloom.

Full-size scene, 1440 × 900 at double resolution, M4, headless Chromium. Compare rows; do not read them as exact frame rates. **[tested]**

| Approach | Draw calls | CPU per frame | Whole frame |
| --- | --- | --- | --- |
| Film's way, with text | 2,618 | 5.5 ms | 12 ms |
| Merged, with text | 4 | 0.3 ms | 5.7 ms |
| Merged with bloom | 18 | 0.8 ms | 21 ms |
| Physical transmission, separate meshes | 3,574 | 8.3 ms | 19 ms |
| Glass and lines only: merged | 2 | 0.1 ms | 4.3 ms |
| Glass and lines only: merged, simpler corners | 2 | 0.1 ms | 3.1 ms |
| Glass and lines only: Three.js `BatchedMesh` | 21 | 0.3 to 0.5 ms | 7 to 8.6 ms |

Budget: under 20 draw calls, 150,000 triangles, pixel ratio capped at 2. On phones, drop to 1.5 if frames run slow. No phone was tested.

### 3. Text

- **Names on islands and items:** `troika-three-text` 0.54.0 (released November 2026) using `BatchedText`. All 140 names cost one draw call, stay sharp close up, and are smoother than the film's canvas text when small. **[tested]**
- `BatchedText` is marked experimental in its source. The fallback is one `Text` per name: 140 draw calls and about 3.7 ms of CPU.
- **Bundle a font** (`.woff` or `.ttf`, not `.woff2`). By default troika loads fonts from the internet. A name with Chinese characters triggered requests to jsDelivr even with our own font set. **[tested]** Holoscape should make no outside requests, so turn this off or self-host the files. How to do that cleanly is not yet tested.
- If a host page blocks workers, `useWorker: false` gives identical output. **[tested]**
- **File tags, bridge words, tooltips:** HTML over the canvas. They face the screen, there are few of them, and they get accessibility and crisp text for free. **[inferred]**

**Crisp is not the same as readable.** With 20 islands filling a laptop screen, item names are about 7 px tall and island names about 9 px. On a phone they are about 4 and 5 px. No text technique fixes that. Below roughly 9 px, hide item names and show island names at a fixed screen size. The layout must leave room for them.

### 4. Animating the difference

One number per thing, `presence` from 0 to 1, plus whether it is wanted.

- An edit only changes what is wanted. It never starts or cancels a timeline.
- Each frame moves `presence` toward its target: 2.7 s to arrive for an item, 1.1 s for a bridge, about 0.5 s to leave.
- Everything drawn is a function of `presence`: outline, block, label, machinery. An interrupted arrival simply runs backwards from where it is.
- A bridge waits until both ends are fully present. An item waits to leave until its bridges are gone.
- A changed kind leaves, then arrives in its new shape. A changed name or color just fades.
- Dimming, glow and red are separate values that ease toward a target.
- Reduced motion jumps every value to its target.

In 500 random runs of 8 edits each, landing mid-animation, every run ended in exactly the state of a fresh load, with no jumps. **[tested]**

Large changes need a cap, for example spreading arrivals over at most 4 seconds.

### 5. Drawing on demand

- `invalidate()` requests one frame. After drawing, request another only if something is still moving.
- Triggers: atlas change, activity, camera input, resize, font ready, theme change, WebGL context restored.
- The film's idle motion (radar sweep, flicker) has to go, or run only while an agent is working. While an agent only hovers, 30 fps is enough.
- Stop when the tab or the element is not visible.
- Expose a frame counter so a test can assert that an idle view draws zero frames. Battery use itself was not measured.

### 6. Theme and color

One plain typed object: background, light colors and strengths, exposure, glass values, line values, font, motion times, status colors, and a list of domain colors. The renderer reads nothing else, and geometry stays outside it. Changing theme rewrites uniforms and the state texture.

Color cannot identify 15 to 20 domains. **[tested]**

| Palette | Smallest difference between two colors (CIEDE2000) | With red-green color blindness (deuteranopia) |
| --- | --- | --- |
| Film, 6 colors | 13 | 0.4 |
| 8 evenly spaced hues | 17 | 2.5 |
| 16 evenly spaced hues | 8 | 0.2 |
| 20 evenly spaced hues | 7 | 0.2 |

- Use 8 curated colors: the film's six and two more. Outside services stay grey.
- Give a new domain the color least used by its neighbors. Store it in the layout lock so it never changes.
- Repeats are fine when far apart. Name and position carry identity.
- Keep red for problems. The film's Places color is close to it, so problems also need a shape or label.

### 7. Visual checks

Playwright with Chromium's software renderer:

```
--use-gl=angle --use-angle=swiftshader-webgl --enable-unsafe-swiftshader
```

- Two separate runs gave identical pixels, for both troika and canvas text. **[tested]** (Same Mac, same browser version.)
- The page needs a test mode: fixed clock advanced by hand, seeded randomness, fixed size and pixel ratio, and a promise that resolves when fonts are ready. The film has a similar hook already.
- Pin the Playwright version. Baselines belong to one platform, so make them on macOS and allow a small tolerance.
- Software rendering takes about 0.1 s per frame, so it says nothing about speed. Measure speed on the real GPU, by hand.
- Prefer exact checks where possible (positions, draw calls, idle frames) and keep screenshots few: the three proof files at laptop and phone size, one mid-animation, one dimmed.

### Embedding

One function, `mount(element, options)`, returning `update`, `setTheme`, `resize` and `dispose`. No global listeners or styles. Three.js is about 146 KB compressed and troika about 47 KB. **[tested]** Make Three.js a peer dependency so a host never loads it twice.

## Still open

1. **Phones.** Everything above ran on an M4. Test a real iPhone and a mid-range Android before polishing.
2. **Edge lines** are always one physical pixel wide in WebGL, so they look thinner on sharp screens. The film has the same trait. If they look weak, draw them as thin ribbons.
3. **The complete combination** (own shader, cached rebuild, bridges, text, orb lights) was tested in parts, not as one scene.
4. **r188 is days old.** If it misbehaves, r187 is the fallback.

## Rejected

| Option | Why |
| --- | --- |
| Physical transmission | Transmissive objects do not show through each other, so blocks on glass islands went nearly black. Also slower |
| Bloom | About four times the frame time here, and it blurred the names. Settings were not tuned |
| `BatchedMesh` | Slower than merging on this Mac, where ANGLE has a reported Metal multi-draw slowdown. Firefox lacks the extension and falls back to one call per part |
| `InstancedMesh` per shape | Breaks back-to-front order between different shapes. Not tested |
| WebGPU renderer now | Experimental, needs all shaders rewritten, and troika support is an open pull request |
| Canvas texture per name | One texture and one draw call each, blurry past its resolution, jagged when small. A good fallback if troika fails |
| HTML for every name | Would not sit on the glass or be hidden by things in front. Not tested |
| `three-mesh-ui` | Last published March 2023 |
| `@pmndrs/uikit` | Maintained, but a full UI layout system. Too much for labels |
| Animation library with timelines | Interrupting timelines is the hard part, and one number per thing avoids it |

## Sources

- Three.js: [releases](https://github.com/mrdoob/three.js/releases), [migration guide](https://github.com/mrdoob/three.js/wiki/Migration-Guide), [r155 lighting change](https://discourse.threejs.org/t/updates-to-lighting-in-three-js-r155/53733), [WebGPURenderer manual](https://threejs.org/manual/pages/webgpurenderer.html), [rendering on demand](https://threejs.org/manual/pages/rendering-on-demand.html), [BatchedMesh](https://threejs.org/docs/pages/BatchedMesh.html)
- Speed of the two renderers, one user's benchmark: [forum thread](https://discourse.threejs.org/t/webgpurenderer-2x-slower-cpu-and-5-10x-slower-first-frame-than-webglrenderer-on-many-mesh-scenes-r183-same-on-both-backends/91904)
- Multi-draw: [browser support](https://caniuse.com/wf-webgl-multi-draw), [ANGLE slowdown on macOS](https://groups.google.com/g/angleproject-review/c/9vgdh_Vv5Kg) (seen in search results, not read in full)
- Text: [troika docs](https://protectwise.github.io/troika/troika-three-text/), [WebGPU issue](https://github.com/protectwise/troika/issues/359), [WebGPU pull request](https://github.com/protectwise/troika/pull/393)
- Testing: [SwiftShader flags](https://chromium.googlesource.com/chromium/src/+/main/docs/gpu/swiftshader.md), [Playwright screenshots](https://playwright.dev/docs/test-snapshots)
- Versions and dates: npm registry, 23 December 2026
