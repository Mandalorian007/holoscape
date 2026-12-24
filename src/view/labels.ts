import { MeshBasicMaterial, Vector3, type Object3D } from 'three';
import { BatchedText, Text } from 'troika-three-text';
import type { Camera } from './camera.ts';
import { smooth, type Palette } from './glass.ts';
import { displayName, itemName } from '../atlas/names.ts';
import { ISLAND, ITEM } from './shapes.ts';
import type { Stage, StageIsland, StageItem } from './stage.ts';
import type { Note } from './types.ts';

/** Letter heights from the film, in world units. */
const ISLAND_SIZE = 0.25;
const ITEM_SIZE = 0.195;
/**
 * Letter heights in pixels, measured at the middle of the view so that all names change over together.
 * Below these they become tags. Where not all tags fit, the busiest items keep theirs.
 */
const ISLAND_LEAST = 12;
const ITEM_LEAST = 9.5;
/** A long name, squeezed to fit its block, gets some leeway. */
const SQUEEZED_LEAST = 8.5;
const TAG_WIDEST = 130;
/** An item's tag breaks between words rather than reach over its neighbor. */
const ITEM_TAG_WIDEST = 76;
/** Below this width in pixels, item tags cannot all fit. */
const ITEM_NARROW = 44;
/** Pixels between an item and the note about it. */
const NOTE_LIFT = 12;

/** A box on screen, by its center. */
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Name {
  text: Text;
  key: string;
  words: string;
  at: Vector3;
  /** Letter height in the world. */
  size: number;
  /** Where its tag goes when the letters get too small. */
  tagAt: Vector3;
  /** What to do when the letters are too small. */
  small: boolean;
  opacity: number;
  light: number;
  color: string | null;
  /** Behind a block in front, so its tag goes above it. */
  hidden?: boolean;
}

interface Tag {
  element: HTMLElement;
  w: number;
  h: number;
}

/**
 * Names are printed on the glass while that is readable. When it is not, the ones that
 * matter become tags: HTML over the picture, at one fixed size, never overlapping.
 */
export class Labels {
  readonly object: Object3D;
  private readonly batch = new BatchedText();
  private readonly texts = new Map<string, Text>();
  private readonly tags = new Map<string, Tag>();
  private used = new Set<string>();
  /** Items whose note lights up the next time it is drawn. */
  private readonly flashing = new Set<string>();
  private notes: Box[] = [];
  /** Rounds of letters being shaped, which happens away from the page. */
  private pending = 0;
  private waiting: (() => void)[] = [];

  constructor(
    private readonly camera: Camera,
    private readonly overlay: HTMLElement,
    changed: () => void,
  ) {
    this.batch.material = new MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false });
    this.batch.renderOrder = 5;
    this.batch.frustumCulled = false;
    this.batch.addEventListener('syncstart' as never, () => this.pending++);
    this.batch.addEventListener('synccomplete' as never, () => {
      this.pending--;
      changed();
      for (const done of this.waiting.splice(0)) done();
    });
    this.object = this.batch;
  }

  /** Something just happened in these items, so their notes light up for a moment. */
  flash(items: string[]): void {
    for (const item of items) this.flashing.add(item);
  }

  get shaping(): boolean {
    return this.pending > 0;
  }

  /** Resolves when the next round of letters is ready to draw. */
  shaped(): Promise<void> {
    return new Promise((done) => this.waiting.push(done));
  }

  /** `focus` holds the lit keys. `selected` comes first when tags compete for room. */
  write(stage: Stage, palette: Palette, focus: ReadonlySet<string> | null, selected: string | null, notes: Note[]): void {
    const islands = [...stage.islands.values()].filter((o) => o.domain !== 'outside');
    const narrow = ITEM.w / this.camera.worldPerPixel() < ITEM_NARROW;
    const rank = (o: StageItem) =>
      (o.key === selected ? 8 : 0) + (focus?.has(o.key) ? 4 : 0) + (o.island.startsWith('outside.') ? 2 : 0) + (narrow ? o.busy : 0);
    const items = [...stage.items.values()].sort((a, b) => rank(b) - rank(a));
    const names = [
      ...islands.map((o) => this.islandName(o, palette)),
      ...items.map((o) => this.itemName(o, palette, stage.islands.get(o.island), items)),
    ];

    const taken: Box[] = [];
    const tagged: Name[] = [];
    for (const name of names) {
      const { x, y, scale } = this.camera.project(name.at);
      const pixels = name.size * scale;
      const { text } = name;
      text.fillOpacity = name.small ? 0 : name.opacity;
      text.visible = text.fillOpacity > 0.01;
      text.position.copy(name.at);
      text.scale.setScalar(name.size);
      if (text.visible) taken.push({ x, y, w: this.widthOf(text) * pixels, h: pixels });
      if (name.small && name.opacity > 0.01) tagged.push(name);
    }

    this.used = new Set();
    for (const { key, words, tagAt, opacity, light, color, hidden } of tagged) {
      const rows = hidden ? [0, -0.9, -1.8, -2.7, 0.9] : [0, 0.9, -0.9, 1.8, -1.8];
      this.placeTag(key, words, tagAt, opacity * (0.3 + 0.7 * light), color, taken, rows);
    }
    for (const { key, route, p, light } of stage.bridges.values()) {
      if (!route.text || p < 0.8 || light < 0.6) continue;
      const at = route.label ?? route.points[route.points.length >> 1]!;
      this.placeTag(key, route.text, new Vector3(...at), smooth((p - 0.8) / 0.2) * light, null, taken, [0]);
    }
    const beams: Box[] = [];
    this.notes = [];
    for (const note of notes) this.placeNote(note, stage, palette, taken, beams);
    this.sweep(names);
  }

  private textFor(key: string, words: string, palette: Palette): Text {
    let text = this.texts.get(key);
    if (!text) {
      text = new Text();
      Object.assign(text, { text: words, fontSize: 1, anchorX: 'center', anchorY: 'middle' });
      this.texts.set(key, text);
      this.batch.addText(text);
    }
    text.font = palette.theme.font;
    text.color = palette.theme.text;
    return text;
  }

  private widthOf(text: Text): number {
    const bounds = text.textRenderInfo?.blockBounds;
    return bounds ? bounds[2] - bounds[0] : text.text.length * 0.56;
  }

  private islandName(o: StageIsland, palette: Palette): Name {
    const [x, y, z, w, d] = o.at as [number, number, number, number, number];
    const words = displayName(o.domain) + (o.part > 1 ? ` ${o.part}` : '');
    const key = `island ${o.id}`;
    const text = this.textFor(key, words, palette);
    const width = this.widthOf(text);
    const size = Math.min(ISLAND_SIZE, (w - 0.24) / width);
    const face = new Vector3(x, y - ISLAND.height / 2, z + d / 2 + 0.004);
    return {
      text,
      key,
      words,
      at: face.clone().setX(x + w / 2 - 0.13 - (width * size) / 2),
      size,
      tagAt: face,
      small: size / this.camera.worldPerPixel() < ISLAND_LEAST,
      opacity: smooth((o.p - 0.6) / 0.35) * (0.25 + 0.75 * o.light),
      light: o.light,
      color: palette.css(o),
    };
  }

  private itemName(o: StageItem, palette: Palette, island: StageIsland | undefined, items: StageItem[]): Name {
    const [x, y, z] = o.at as [number, number, number];
    const words = itemName(o.key);
    const key = `item ${o.key}`;
    const text = this.textFor(key, words, palette);
    const at = new Vector3(x, y + o.tall - ITEM.h / 2 + 0.002, z + ITEM.d / 2 + 0.004);
    const size = Math.min(ITEM_SIZE, (ITEM.w - 0.08) / this.widthOf(text));
    const pixel = this.camera.worldPerPixel();
    const readable = ITEM_SIZE / pixel >= ITEM_LEAST && size / pixel >= SQUEEZED_LEAST;
    // A block in the row in front can stand before the name. It then goes above the item instead.
    const here = this.camera.project(at);
    const hidden = items.some((f) => {
      if (f.island !== o.island || f.at[2]! <= z) return false;
      // Either the back edge of its lid or the machinery in the middle of it.
      return [[0.1, ITEM.d / 2], [0.45, 0]].some(([up, back]) => {
        const front = this.camera.project(new Vector3(f.at[0], f.at[1]! + f.tall + up!, f.at[2]! - back!));
        return Math.abs(front.x - here.x) < (ITEM.w * 0.7) / pixel && front.y < here.y;
      });
    });
    return {
      text,
      key,
      words,
      at,
      size,
      tagAt: hidden ? new Vector3(x, y + o.tall + 0.3, z) : at,
      small: !readable || hidden,
      hidden,
      opacity: smooth((o.p - 0.4) / 0.15) * (0.25 + 0.75 * o.light),
      light: o.light,
      color: island?.domain === 'outside' ? palette.css(island) : null,
    };
  }

  /** Puts a tag in the first free spot, trying `rows` of its own height below and above. */
  private placeTag(
    key: string,
    words: string,
    at: Vector3,
    opacity: number,
    border: string | null,
    taken: Box[],
    rows: number[],
  ): void {
    const { element, w, h } = this.tagFor(key, words, border);
    const middle = this.camera.project(at);
    const { width, height } = this.camera.free;
    if (middle.x < 0 || middle.x > width || middle.y < 0 || middle.y > height) return;
    const x = Math.min(width - w / 2 - 4, Math.max(w / 2 + 4, middle.x));
    const inside = (y: number) => Math.min(height - h / 2 - 4, Math.max(h / 2 + 4, y));
    const spot = rows.map((r) => ({ x, y: inside(middle.y + r * h), w, h })).find((b) => !taken.some((t) => overlap(b, t)));
    if (!spot) return;
    taken.push(spot);
    this.used.add(key);
    element.style.opacity = opacity.toFixed(3);
    element.style.transform = `translate(${(spot.x - w / 2).toFixed(1)}px, ${(spot.y - h / 2).toFixed(1)}px)`;
  }

  /** Floats above its item, joined to it by a beam, in the first spot that covers no name. */
  private placeNote(note: Note, stage: Stage, palette: Palette, taken: Box[], beams: Box[]): void {
    const o = stage.items.get(note.item);
    if (!o || o.p < 0.3 || o.light < 0.6) return;
    const [x, y, z] = o.at as [number, number, number];
    const top = this.camera.project(new Vector3(x, y + o.tall + 0.45, z));
    const { width, height } = this.camera.free;
    if (top.x < 0 || top.x > width || top.y < 0 || top.y > height) return;
    const key = `note ${note.item}`;
    const { element, w, h } = this.noteFor(key, note, palette.css(stage.islands.get(o.island)));
    // Right above it, or off to one side with the beam near its end.
    const middles = [0, w / 2 - 12, 12 - w / 2].map((side) => Math.min(width - w / 2 - 4, Math.max(w / 2 + 4, top.x + side)));
    const beamOf = (b: Box): Box => ({ x: top.x, y: (b.y + h / 2 + top.y) / 2, w: 4, h: top.y - b.y - h / 2 });
    const spot = [0, 1, 2, 3, 4]
      .flatMap((r) => middles.map((x) => ({ x, y: top.y - NOTE_LIFT - h / 2 - r * (h * 0.6), w, h })))
      .find((b) => b.y > h / 2 && ![...taken, ...beams].some((t) => overlap(b, t)) && !this.notes.some((t) => overlap(beamOf(b), t)));
    if (!spot) return;
    taken.push(spot);
    this.notes.push(spot);
    beams.push(beamOf(spot));
    this.used.add(key);
    if (this.flashing.delete(note.item)) {
      const color = palette.css(stage.islands.get(o.island));
      element.animate([{ background: `color-mix(in srgb, ${color} 65%, var(--background))`, boxShadow: `0 0 18px 2px ${color}` }, { background: 'var(--background)', boxShadow: `0 0 0 0 ${color}` }], { duration: 1100, easing: 'ease-out' });
    }
    element.style.opacity = note.opacity.toFixed(2);
    element.style.transform = `translate(${(spot.x - w / 2).toFixed(1)}px, ${(spot.y - h / 2).toFixed(1)}px)`;
    const beam = element.lastElementChild as HTMLElement;
    beam.style.left = `${(top.x - spot.x + w / 2 - 2).toFixed(1)}px`;
    beam.style.height = `${(top.y - spot.y - h / 2 + 6).toFixed(1)}px`;
  }

  private noteFor(key: string, { file, added, removed, more, by }: Note, color: string): Tag {
    const words = [file, added && `+${added}`, removed && `−${removed}`, more && `${more} more ${more > 1 ? 'files' : 'file'}`, by].map((part) => part || '');
    let tag = this.tags.get(key);
    if (tag?.element.dataset.words !== words.join('|')) {
      tag?.element.remove();
      const element = document.createElement('div');
      element.dataset.words = words.join('|');
      element.style.cssText = `position:absolute;left:0;top:0;display:flex;gap:6px;padding:2px 7px;white-space:nowrap;
        border:1px solid ${color};border-radius:5px;color:var(--text);background:var(--background);font:500 12px/16px var(--font)`;
      words.forEach((part, i) => {
        if (!part) return;
        const span = document.createElement('span');
        span.textContent = part;
        span.style.cssText = i ? `color:${['', '#6fe39a', '#ff9d8a', '#9db6cc', '#9db6cc'][i]};${i === 4 ? 'max-width:130px;overflow:hidden;text-overflow:ellipsis;font-weight:400' : ''}` : 'max-width:190px;overflow:hidden;text-overflow:ellipsis';
        element.append(span);
      });
      const beam = document.createElement('i');
      beam.style.cssText = `position:absolute;top:100%;width:2px;border-radius:1px;background:${color};box-shadow:0 0 8px 1px ${color}`;
      element.append(beam);
      this.overlay.append(element);
      tag = { element, w: element.offsetWidth, h: element.offsetHeight };
      this.tags.set(key, tag);
    }
    return tag;
  }

  private tagFor(key: string, words: string, border: string | null): Tag {
    let tag = this.tags.get(key);
    if (tag?.element.textContent !== words) {
      tag?.element.remove();
      const element = document.createElement('div');
      element.textContent = words;
      element.style.cssText = `position:absolute;left:0;top:0;${key.startsWith('item ') ? `width:max-content;max-width:${ITEM_TAG_WIDEST}px;text-align:center` : `max-width:${TAG_WIDEST}px;white-space:nowrap`};padding:1px 4px;
        overflow:hidden;text-overflow:ellipsis;border-radius:4px;color:var(--text);
        background:${key.startsWith('item ') ? 'color-mix(in srgb, var(--background) 72%, transparent)' : 'var(--background)'};
        font:${border ? '600 11px/13px' : key.startsWith('item ') ? '500 11px/12px' : '500 11px/14px'} var(--font)`;
      this.overlay.append(element);
      tag = { element, w: element.offsetWidth + (border ? 2 : 0), h: element.offsetHeight + (border ? 2 : 0) };
      this.tags.set(key, tag);
    }
    tag.element.style.border = border ? `1px solid ${border}` : 'none';
    return tag;
  }

  private sweep(names: Name[]): void {
    for (const [key, { element }] of this.tags) element.style.visibility = this.used.has(key) ? 'visible' : 'hidden';
    const live = new Set(names.map((n) => n.key));
    for (const [key, text] of this.texts) {
      if (live.has(key)) continue;
      this.batch.removeText(text);
      text.dispose();
      this.texts.delete(key);
    }
    for (const [key, { element }] of this.tags) {
      if (live.has(key) || this.used.has(key)) continue;
      element.remove();
      this.tags.delete(key);
    }
  }

  dispose(): void {
    for (const text of this.texts.values()) text.dispose();
    this.batch.dispose();
    this.batch.material.dispose();
  }
}

function overlap(a: Box, b: Box): boolean {
  return Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;
}
