import { ACESFilmicToneMapping, Box3, Color, Ray, Raycaster, Scene as World, Vector2, Vector3, WebGLRenderer } from 'three';
import type { Atlas } from '../atlas/types.ts';
import type { Scene } from '../layout/types.ts';
import { Bridges } from './bridges.ts';
import { Camera } from './camera.ts';
import { Glass, Palette } from './glass.ts';
import { Labels } from './labels.ts';
import { applyTheme, lightUniforms } from './shaders.ts';
import { ISLAND, ITEM } from './shapes.ts';
import { RISE, Stage, connectedTo } from './stage.ts';
import { film, type Theme } from './theme.ts';
import type { Box, Edges, Note } from './types.ts';

export { kindPictures } from './legend.ts';
export type { Theme } from './theme.ts';
export type { Box, Edges, Note } from './types.ts';
export { film as filmTheme } from './theme.ts';

export interface MountOptions {
  /** The film's look when left out. */
  theme?: Theme;
  /** Called with the item or island the user picked, or null when the choice is cleared. */
  onSelect?: (key: string | null) => void;
  /** Called when the camera stops framing the map by itself, because the user zoomed or moved it, and when it starts again. */
  onAutoFrame?: (on: boolean) => void;
  /** Pixels per CSS pixel. When given, time only passes by `advance`, and the size never changes. For making videos. */
  ratio?: number;
}

export interface Update {
  atlas: Atlas;
  scene: Scene;
  /** How busy each item is, 0 to 1, by key. A busy item glows, and settles as the number falls. */
  activity?: ReadonlyMap<string, number>;
  /** Items that someone is working on right now, by key. Their machinery runs, and light runs out along their lines. */
  working?: ReadonlySet<string>;
  /** How large each item is, 0 to 1, by key. Larger ones stand taller. */
  sizes?: ReadonlyMap<string, number>;
  /** Parts and domains that only changed their name or group: what each was called before. They move instead of leaving and coming back. */
  renamed?: Readonly<Record<string, string>>;
  /** Items without code yet, by key. They are drawn as outlines. */
  ghosts?: ReadonlySet<string>;
  /** Places the camera keeps in view. The islands of the scene when left out. */
  frame?: Box[];
  /** Lands on this state at once instead of building up to it. */
  jump?: boolean;
  /** Speed of arrivals and departures. 1 when left out. */
  speed?: number;
}

export interface View {
  /** Shows this atlas, animating only what differs from the last one. */
  update(next: Update): void;
  /** Files being edited, most important first. Replaces the ones on show. */
  note(notes: Note[]): void;
  /** Something just happened in these items: they hop, and it rings out around them. */
  pulse(keys: Iterable<string>): void;
  /** Lights an item or island and what it connects to. */
  select(key: string | null): void;
  /** True while the camera keeps the whole map in view by itself. Zooming or moving the map pauses that. */
  readonly autoFrame: boolean;
  /** Lets the camera keep the whole map in view again. What is selected stays selected. */
  showAll(): void;
  /** Fits the map clear of these edges, in pixels: something lies over them, or notes need the room. */
  cover(edges: Edges): void;
  setTheme(theme: Theme): void;
  /** Fits the element again. Called automatically when the element changes size. */
  resize(): void;
  /** Moves on by some seconds and draws, for a view mounted with a `ratio`. Use the canvas before waiting for anything else. */
  advance(seconds: number): Promise<{ canvas: HTMLCanvasElement; overlay: HTMLElement }>;
  dispose(): void;
}

/** Pointer travel, in pixels, that turns a click into a drag. */
const CLICK_SLOP = 5;

export function mount(element: HTMLElement, options: MountOptions = {}): View {
  let theme = options.theme ?? film;
  let palette = new Palette(theme);
  let atlas: Atlas = { domains: [], outside: [], links: [] };
  let scene: Scene = { islands: [], items: [], bridges: [], causeways: [] };
  let selected: string | null = null;
  let lit: Set<string> | null = null;
  let speed = 1;
  let notes: Note[] = [];

  const root = document.createElement('div');
  root.style.cssText = 'position:relative;width:100%;height:100%;overflow:hidden';
  const renderer = new WebGLRenderer({ antialias: true });
  const canvas = renderer.domElement;
  canvas.style.cssText = 'display:block;touch-action:none;outline-offset:-2px';
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none';
  /** Only there while the user holds the camera: it says so, and gives it back. */
  const back = document.createElement('button');
  back.type = 'button';
  back.textContent = 'Show everything';
  back.title = 'The camera stays where you put it. Click or press F to let it show everything again.';
  back.hidden = true;
  root.append(canvas, overlay, back);
  element.append(root);

  renderer.toneMapping = ACESFilmicToneMapping;
  const world = new World();
  const camera = new Camera();
  const stage = new Stage();
  const light = lightUniforms();
  const worldPerPixel = { value: 0.01 };
  const glass = new Glass(light, camera.toViewer);
  const bridges = new Bridges(light, worldPerPixel);
  const labels = new Labels(camera, overlay, () => invalidate());
  world.add(...glass.objects, ...bridges.objects, labels.object);

  // ---- Drawing: one frame per request, another only while something moves.
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let request = 0;
  let last = 0;
  let built = -1;

  function invalidate(): void {
    if (options.ratio) return;
    request ||= requestAnimationFrame(frame);
  }

  function frame(now: number): void {
    request = 0;
    const dt = last ? (now - last) / 1000 : 1 / 60;
    let moving = false;
    if (calm.matches) {
      stage.finish(theme);
      camera.step(1e6, theme.motion.camera * speed);
    } else {
      const staged = stage.step(dt, theme, speed);
      moving = camera.step(dt, theme.motion.camera * speed) || staged || stage.running;
    }
    draw();
    last = moving ? now : 0;
    if (moving) invalidate();
  }

  function draw(): void {
    if (built !== stage.version) {
      built = stage.version;
      glass.rebuild(stage);
      bridges.rebuild(stage);
    }
    worldPerPixel.value = camera.worldPerPixel();
    glass.write(stage, palette);
    bridges.write(stage, palette);
    labels.write(stage, palette, lit, selected, notes);
    renderer.render(world, camera.three);
    if (back.hidden === camera.moved) {
      back.hidden = !camera.moved;
      options.onAutoFrame?.(!camera.moved);
    }
  }

  // ---- Focus
  function select(key: string | null): void {
    const changed = key !== selected;
    selected = key;
    lit = key === null ? null : connectedTo(atlas, scene, key);
    stage.focus(lit);
    if (changed) options.onSelect?.(key);
    invalidate();
  }

  function hit(px: number, py: number): string | null {
    const ray = pointerRay(px, py);
    const nearest = (boxes: Iterable<[string, Box3]>) => {
      let best: string | null = null;
      let distance = Infinity;
      for (const [key, box] of boxes) {
        const at = ray.intersectBox(box, new Vector3());
        if (at && at.distanceTo(ray.origin) < distance) {
          distance = at.distanceTo(ray.origin);
          best = key;
        }
      }
      return { best, distance };
    };
    const item = nearest(
      [...stage.items.values()].map(({ key, tall, at: [x, y, z] }) => [
        key,
        new Box3(
          new Vector3(x! - ITEM.w / 2, y!, z! - ITEM.d / 2),
          new Vector3(x! + ITEM.w / 2, y! + tall + 0.35, z! + ITEM.d / 2),
        ),
      ]),
    );
    const island = nearest(
      [...stage.islands.values()].map(({ id, at: [x, y, z, w, d] }) => [
        id,
        new Box3(new Vector3(x! - w! / 2, y! - ISLAND.height, z! - d! / 2), new Vector3(x! + w! / 2, y!, z! + d! / 2)),
      ]),
    );
    return item.distance <= island.distance ? item.best : island.best;
  }

  function pointerRay(px: number, py: number): Ray {
    const caster = new Raycaster();
    caster.setFromCamera(new Vector2((px / camera.width) * 2 - 1, 1 - (py / camera.height) * 2), camera.three);
    return caster.ray;
  }

  // ---- Input
  const pointers = new Map<number, { x: number; y: number }>();
  let travel = 0;

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (!pointers.size) travel = 0;
    pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    const from = pointers.get(e.pointerId);
    if (!from) {
      canvas.style.cursor = hit(e.offsetX, e.offsetY) ? 'pointer' : '';
      return;
    }
    const to = { x: e.offsetX, y: e.offsetY };
    travel += Math.hypot(to.x - from.x, to.y - from.y);
    if (travel < CLICK_SLOP && pointers.size === 1) return;
    const other = [...pointers].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      const apart = (p: { x: number; y: number }) => Math.max(20, Math.hypot(p.x - other.x, p.y - other.y));
      camera.zoom(apart(from) / apart(to), (to.x + other.x) / 2, (to.y + other.y) / 2);
      camera.pan((to.x - from.x) / 2, (to.y - from.y) / 2);
    } else {
      camera.pan(to.x - from.x, to.y - from.y);
      canvas.style.cursor = 'grabbing';
    }
    pointers.set(e.pointerId, to);
    invalidate();
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!pointers.delete(e.pointerId)) return;
    canvas.style.cursor = '';
    if (travel < CLICK_SLOP && !pointers.size) select(hit(e.offsetX, e.offsetY));
  });
  canvas.addEventListener('pointercancel', (e) => {
    pointers.delete(e.pointerId);
    travel = Infinity;
  });
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const lines = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
      // A trackpad pinch arrives as a wheel event with ctrlKey set and small deltas.
      const speed = e.ctrlKey ? 0.01 : 0.0015;
      camera.zoom(Math.exp(e.deltaY * lines * speed), e.offsetX, e.offsetY);
      invalidate();
    },
    { passive: false },
  );
  canvas.addEventListener('keydown', (e) => {
    const step = { '+': 0.8, '=': 0.8, '-': 1.25 }[e.key];
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === '0' || e.key.toLowerCase() === 'f') return showAll();
    if (e.key === 'Escape') return select(null);
    if (!step) return;
    camera.zoom(step, camera.width / 2, camera.height / 2);
    invalidate();
  });
  canvas.addEventListener('webglcontextrestored', invalidate);
  back.addEventListener('click', showAll);

  // ---- Public
  function showAll(): void {
    camera.showAll();
    invalidate();
  }

  function setTheme(next: Theme): void {
    theme = next;
    palette = new Palette(theme);
    applyTheme(light, theme);
    renderer.toneMappingExposure = theme.exposure;
    world.background = new Color(theme.background);
    for (const [name, value] of Object.entries({ text: theme.text, background: theme.background, font: theme.htmlFont })) {
      root.style.setProperty(`--${name}`, value);
    }
    back.style.cssText = `position:absolute;right:12px;bottom:12px;padding:12px 18px;border-radius:22px;cursor:pointer;
      font:500 13px/18px ${theme.htmlFont};color:${theme.text};border:1px solid ${theme.line.item}66;
      background:color-mix(in srgb, ${theme.background} 85%, transparent)`;
    invalidate();
  }

  function resize(): void {
    const { clientWidth: w, clientHeight: h } = root;
    if (!w || !h) return;
    const ratio = options.ratio ?? Math.min(devicePixelRatio, 2);
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h);
    light.pixelRatio!.value = ratio;
    camera.resize(w, h);
    if (options.ratio) return;
    // Resizing clears the canvas, so waiting for the next frame would flicker.
    cancelAnimationFrame(request);
    request = 0;
    frame(performance.now());
  }

  const observer = new ResizeObserver(resize);
  setTheme(theme);
  if (options.ratio) resize();
  else observer.observe(root);

  return {
    update(next) {
      ({ atlas, scene, speed = 1 } = next);
      const { renamed } = next;
      if (renamed) {
        stage.rename(renamed);
        // What is selected only has another name, so nobody needs to hear of it.
        const [domain, part] = (selected ?? '').split('#');
        const now = Object.keys(renamed).find((key) => renamed[key] === domain);
        if (now && selected && !selected.startsWith('outside.')) selected = part ? `${now}#${part}` : now;
      }
      stage.set(atlas, scene, theme.motion, next.activity, next.sizes, next.ghosts, next.working);
      camera.headroom = next.sizes ? RISE * 0.7 : 0;
      camera.frame(next.frame ?? scene.islands);
      const domains = new Set(scene.islands.map((i) => i.domain).filter((d) => d !== 'outside')).size;
      const items = scene.items.length;
      canvas.setAttribute('aria-label', `Architecture map: ${domains} domains, ${items} items`);
      const gone = selected && ![...scene.items.map((i) => i.key), ...scene.islands.map((i) => i.id)].includes(selected);
      select(gone ? null : selected);
      if (next.jump) {
        stage.finish(theme);
        camera.hurry();
      }
    },
    note(next) {
      if (JSON.stringify(next) === JSON.stringify(notes)) return;
      notes = next;
      invalidate();
    },
    pulse(keys) {
      if (calm.matches) return;
      const list = [...keys];
      stage.pulse(list);
      labels.flash(list);
      invalidate();
    },
    select,
    get autoFrame() {
      return !camera.moved;
    },
    showAll,
    cover(edges) {
      camera.cover(edges);
      back.style.marginRight = `${edges.right}px`;
      back.style.marginBottom = `${edges.bottom}px`;
      invalidate();
    },
    setTheme,
    resize,
    async advance(seconds) {
      stage.step(seconds, theme, speed);
      camera.step(seconds, theme.motion.camera * speed);
      draw();
      while (labels.shaping) {
        await labels.shaped();
        draw();
      }
      return { canvas, overlay };
    },
    dispose() {
      observer.disconnect();
      cancelAnimationFrame(request);
      request = -1;
      labels.dispose();
      glass.dispose();
      bridges.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      root.remove();
    },
  };
}
