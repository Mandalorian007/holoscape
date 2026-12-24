import { MeshBasicMaterial, Vector3, type Object3D } from 'three';
import { BatchedText, Text } from 'troika-three-text';
import type { Camera } from './camera.ts';
import { smooth, type Palette } from './glass.ts';
import { displayName } from './names.ts';
import { ISLAND, ITEM } from './shapes.ts';
import type { Stage, StageIsland, StageItem } from './stage.ts';

/** Letter heights from the film, in world units. */
const ISLAND_SIZE = 0.25;
const ITEM_SIZE = 0.195;
/**
 * Letter heights in pixels, measured at the middle of the view so that all names change over together.
 * Below these, island names, outside services and items in focus become tags. Other item names hide.
 */
const ISLAND_LEAST = 12;
const ITEM_LEAST = 9.5;
/** A long name, squeezed to fit its block, gets some leeway. */
const SQUEEZED_LEAST = 6;
const TAG_WIDEST = 130;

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
  small: 'tag' | 'hide' | null;
  opacity: number;
  light: number;
  color: string;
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

  constructor(
    private readonly camera: Camera,
    private readonly overlay: HTMLElement,
    changed: () => void,
  ) {
    this.batch.material = new MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false });
    this.batch.renderOrder = 5;
    this.batch.frustumCulled = false;
    this.batch.addEventListener('synccomplete' as never, changed);
    this.object = this.batch;
  }

  /** `focus` holds the lit keys. `selected` comes first when tags compete for room. */
  write(stage: Stage, palette: Palette, focus: ReadonlySet<string> | null, selected: string | null): void {
    const islands = [...stage.islands.values()].filter((o) => o.domain !== 'outside');
    const items = [...stage.items.values()].sort((a, b) => +(b.key === selected) - +(a.key === selected));
    const names = [
      ...islands.map((o) => this.islandName(o, palette)),
      ...items.map((o) => this.itemName(o, palette, stage.islands.get(o.island), !!focus?.has(o.key))),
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
      if (name.small === 'tag' && name.opacity > 0.01) tagged.push(name);
    }

    this.used = new Set();
    for (const { key, words, tagAt, opacity, light, color } of tagged) {
      this.placeTag(key, words, tagAt, opacity * (0.3 + 0.7 * light), color, taken, [0, 0.9, -0.9, 1.8, -1.8]);
    }
    for (const { key, route, p, light } of stage.bridges.values()) {
      if (!route.text || p < 0.8 || light < 0.6) continue;
      const at = route.label ?? route.points[route.points.length >> 1]!;
      this.placeTag(key, route.text, new Vector3(...at), smooth((p - 0.8) / 0.2) * light, null, taken, [0]);
    }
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
      small: size / this.camera.worldPerPixel() < ISLAND_LEAST ? 'tag' : null,
      opacity: smooth((o.p - 0.6) / 0.35) * (0.25 + 0.75 * o.light),
      light: o.light,
      color: palette.css(o),
    };
  }

  private itemName(o: StageItem, palette: Palette, island: StageIsland | undefined, inFocus: boolean): Name {
    const [x, y, z] = o.at as [number, number, number];
    const words = displayName(o.key.slice(o.key.indexOf('.') + 1));
    const key = `item ${o.key}`;
    const text = this.textFor(key, words, palette);
    const at = new Vector3(x, y + ITEM.h / 2 + 0.002, z + ITEM.d / 2 + 0.004);
    const size = Math.min(ITEM_SIZE, (ITEM.w - 0.08) / this.widthOf(text));
    const pixel = this.camera.worldPerPixel();
    const readable = ITEM_SIZE / pixel >= ITEM_LEAST && size / pixel >= SQUEEZED_LEAST;
    return {
      text,
      key,
      words,
      at,
      size,
      tagAt: at,
      small: readable ? null : inFocus || island?.domain === 'outside' ? 'tag' : 'hide',
      opacity: smooth((o.p - 0.4) / 0.15) * (0.25 + 0.75 * o.light),
      light: o.light,
      color: palette.css(island),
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
    const { width, height } = this.camera;
    if (middle.x < 0 || middle.x > width || middle.y < 0 || middle.y > height) return;
    const x = Math.min(width - w / 2 - 4, Math.max(w / 2 + 4, middle.x));
    const spot = rows.map((r) => ({ x, y: middle.y + r * h, w, h })).find((b) => !taken.some((t) => overlap(b, t)));
    if (!spot) return;
    taken.push(spot);
    this.used.add(key);
    element.style.opacity = opacity.toFixed(3);
    element.style.transform = `translate(${(spot.x - w / 2).toFixed(1)}px, ${(spot.y - h / 2).toFixed(1)}px)`;
  }

  private tagFor(key: string, words: string, border: string | null): Tag {
    let tag = this.tags.get(key);
    if (tag?.element.textContent !== words) {
      tag?.element.remove();
      const element = document.createElement('div');
      element.textContent = words;
      element.style.cssText = `position:absolute;left:0;top:0;max-width:${TAG_WIDEST}px;padding:1px 4px;
        overflow:hidden;text-overflow:ellipsis;white-space:nowrap;border-radius:4px;color:var(--text);
        background:var(--background);font:${border ? '600 11px/13px' : '500 11px/14px'} var(--font)`;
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
