import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  FloatType,
  LineSegments,
  Mesh,
  RGBAFormat,
  type IUniform,
  type Object3D,
  type Vector3,
} from 'three';
import { BLOCK, FOOTPRINT, HALO, ISLAND, ITEM, MACHINE_SCALE, SLAB, causeway, machinery, type Piece, type Solid } from './shapes.ts';
import { PART_TEXELS, glassMaterial, haloMaterial, lineMaterial } from './shaders.ts';
import { BEAT, type Stage, type StageCauseway, type StageIsland, type StageItem } from './stage.ts';
import type { Theme } from './theme.ts';

interface Part {
  solid: Solid;
  row: number;
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));
export const smooth = (x: number) => clamp(x) * clamp(x) * (3 - 2 * clamp(x));
/** Grows from nothing, overshoots a little, settles at 1. */
const pop = (x: number) => 1 + 2.2 * (clamp(x) - 1) ** 3 + 1.2 * (clamp(x) - 1) ** 2;

/** Theme colors in linear light, looked up often enough per frame to be worth keeping. */
export class Palette {
  readonly domains: Color[];
  readonly outside: Color;
  constructor(readonly theme: Theme) {
    this.domains = theme.domains.map((c) => new Color(c));
    this.outside = new Color(theme.outside);
  }
  of(island: StageIsland | undefined): Color {
    if (!island || island.domain === 'outside') return this.outside;
    return this.domains[island.color % this.domains.length]!;
  }
  css(island: StageIsland | undefined): string {
    return `#${this.of(island).getHexString()}`;
  }
}

/**
 * All glass, merged: one mesh for islands, one for items, one set of edge lines.
 * Every part reads its live state from one row of a texture.
 */
export class Glass {
  readonly objects: Object3D[];
  private readonly state: IUniform<DataTexture | null> = { value: null };
  private readonly slabs: Mesh;
  private readonly blocks: Mesh;
  private readonly lines: LineSegments;
  private readonly halos: Mesh;
  private data = new Float32Array();
  private islands: StageIsland[] = [];
  private causeways: StageCauseway[] = [];
  private items: { item: StageItem; pieces: Piece[] }[] = [];

  constructor(light: Record<string, IUniform>, private readonly toViewer: Vector3) {
    const material = glassMaterial(this.state, light);
    this.slabs = new Mesh(new BufferGeometry(), material);
    this.blocks = new Mesh(new BufferGeometry(), material);
    this.lines = new LineSegments(new BufferGeometry(), lineMaterial(this.state));
    this.halos = new Mesh(new BufferGeometry(), haloMaterial(this.state));
    this.slabs.renderOrder = 0;
    this.halos.renderOrder = 1;
    this.blocks.renderOrder = 2;
    this.lines.renderOrder = 4;
    this.objects = [this.slabs, this.halos, this.blocks, this.lines];
    for (const o of this.objects) o.frustumCulled = false;
  }

  /** Call when the set of things on stage changed. */
  rebuild(stage: Stage): void {
    this.islands = [...stage.islands.values()];
    this.causeways = [...stage.causeways.values()];
    this.items = [...stage.items.values()].map((item) => ({ item, pieces: machinery(item.kind, item.key) }));

    let row = 0;
    const depth = ([x, y, z]: number[]) => x! * this.toViewer.x + y! * this.toViewer.y + z! * this.toViewer.z;
    const slabs = this.islands.map((o) => ({ solid: SLAB, row: row++, depth: depth(o.to) }));
    for (const o of this.causeways) slabs.push({ solid: causeway(o.points), row: row++, depth: depth(o.points[0]!) });
    const footprints: Part[] = [];
    const halos: Part[] = [];
    const blocks: (Part & { depth: number })[] = [];
    for (const { item, pieces } of this.items) {
      const at = depth(item.to);
      halos.push({ solid: HALO, row });
      footprints.push({ solid: FOOTPRINT, row: row++ });
      blocks.push({ solid: BLOCK, row: row++, depth: at });
      for (const p of pieces) {
        const offset = [p.x * MACHINE_SCALE, ITEM.h + p.y * MACHINE_SCALE, p.z * MACHINE_SCALE];
        blocks.push({ solid: p.solid, row: row++, depth: at + depth(offset) });
      }
    }
    // The viewing direction never changes, so back to front is fixed until the layout is.
    slabs.sort((a, b) => a.depth - b.depth);
    blocks.sort((a, b) => a.depth - b.depth);

    replace(this.slabs, solids(slabs));
    replace(this.halos, solids(halos));
    replace(this.blocks, solids(blocks));
    replace(this.lines, edges([...slabs, ...footprints, ...blocks]));

    this.data = new Float32Array(Math.max(1, row) * PART_TEXELS * 4);
    this.state.value?.dispose();
    this.state.value = new DataTexture(this.data, PART_TEXELS, Math.max(1, row), RGBAFormat, FloatType);
  }

  write(stage: Stage, palette: Palette): void {
    const { theme } = palette;
    const { glass, line } = theme;
    const tint = (base: string, color: Color, own: number, added: number) =>
      new Color(base).multiplyScalar(own).add(color.clone().multiplyScalar(added));
    let row = 0;
    const put = (
      [x, y, z]: number[],
      [sx, sy, sz]: number[],
      stretch: [number, number],
      surface: Color,
      opacity: number,
      glow: Color,
      edge: Color,
      edgeOpacity: number,
      ring = 0,
    ) => {
      // prettier-ignore
      this.data.set([
        x!, y!, z!, stretch[0],
        sx!, sy!, sz!, stretch[1],
        surface.r, surface.g, surface.b, opacity,
        glow.r, glow.g, glow.b, ring,
        edge.r, edge.g, edge.b, edgeOpacity,
      ], row++ * PART_TEXELS * 4);
    };
    const none = new Color(0);

    for (const o of this.islands) {
      const color = palette.of(o);
      const [x, y, z, w, d] = o.at as [number, number, number, number, number];
      const grown = Math.max(0.001, smooth(o.p));
      const opacity = o.domain === 'outside' ? glass.outsideOpacity : glass.islandOpacity;
      put(
        [x, y - ISLAND.height, z],
        [grown, 1, grown],
        [(w - 1) / 2, (d - 1) / 2],
        tint(glass.island, color, 0.6, glass.islandTint),
        opacity * (0.3 + 0.7 * o.light),
        none,
        new Color(line.island).lerp(color, line.islandTint),
        0.85 * o.light,
      );
    }

    for (const o of this.causeways) {
      const color = palette.of(stage.islands.get(o.key));
      const shown = smooth(o.p);
      put(
        [0, 0, 0],
        [1, 1, 1],
        [0, 0],
        tint(glass.island, color, 0.6, glass.islandTint),
        glass.islandOpacity * (0.3 + 0.7 * o.light) * shown,
        none,
        new Color(line.island).lerp(color, line.islandTint),
        0.35 * o.light * shown,
      );
    }

    for (const { item, pieces } of this.items) {
      const color = palette.of(stage.islands.get(item.island));
      const { p, light, hot, solid } = item;
      const [x, y, z] = item.at as [number, number, number];
      const fresh = 1 - smooth((p - 0.8) / 0.2);

      const busy = item.heat * smooth((p - 0.3) / 0.4) * (0.15 + 0.85 * light);

      const shown = p > 0 ? 1 : 0;
      // What happens here rings out over the ground around it.
      const ring = item.beat > 0 ? item.beat / BEAT : 0;
      const wide = ring ? 1.9 : 1;
      const halo = color.clone().multiplyScalar(ring ? 2.6 * light : busy * glass.halo);
      put([x, y + 0.02, z], [wide, 1, wide], [0, 0], none, 0, halo, color, smooth(p / 0.12) * fresh * light, ring);
      const flash = ring ? (1 - ring) ** 2 * light : 0;
      put(
        [x, y, z],
        [shown, shown * Math.max(0.01, smooth((p - 0.12) / 0.34)) * (item.tall / ITEM.h), shown],
        [0, 0],
        tint(glass.block, color, 0.15, glass.blockTint),
        glass.blockOpacity * (0.2 + 0.8 * light) * (0.12 + 0.88 * solid),
        color.clone().multiplyScalar(fresh * 0.12 + busy * glass.busy + flash * 0.7),
        new Color(line.item).lerp(color, line.blockTint + (1 - line.blockTint) * fresh),
        (0.75 + 0.25 * fresh) * light + 0.6 * busy,
      );

      const edge = new Color(line.item).lerp(color, line.machineTint).multiplyScalar(1 + hot * 0.8 + busy * 1.2);
      edge.lerp(color, fresh * 0.7);
      pieces.forEach((piece, i) => {
        const size = MACHINE_SCALE * Math.max(0, pop((p - 0.45 - (0.42 * i) / pieces.length) / 0.13));
        // Its machinery runs while someone works on it.
        const stroke = item.run * 0.045 * (1 + Math.sin(stage.clock * 5 - i * 1.1));
        put(
          [x + piece.x * MACHINE_SCALE, y + item.tall + piece.y * MACHINE_SCALE + stroke, z + piece.z * MACHINE_SCALE],
          [size, size, size],
          [0, 0],
          piece.glow > 0.3 ? color.clone().multiplyScalar(glass.machineTint) : new Color(glass.machine),
          (glass.machineOpacity * light + 0.03) * (0.12 + 0.88 * solid),
          color.clone().multiplyScalar(solid * piece.glow * (0.5 + hot * 1.2 + busy) * (0.1 + 0.9 * light) + fresh * 0.2 + busy * 0.35 + flash),
          edge,
          0.9 * light,
        );
      });
    }
    this.state.value!.needsUpdate = true;
  }

  dispose(): void {
    for (const o of [this.slabs, this.halos, this.blocks, this.lines]) {
      o.geometry.dispose();
      (o.material as { dispose(): void }).dispose();
    }
    this.state.value?.dispose();
  }
}

function replace(o: Mesh | LineSegments, geometry: BufferGeometry): void {
  o.geometry.dispose();
  o.geometry = geometry;
}

function solids(parts: Part[]): BufferGeometry {
  const vertices = parts.reduce((n, p) => n + p.solid.position.length / 3, 0);
  const position = new Float32Array(vertices * 3);
  const normal = new Float32Array(vertices * 3);
  const row = new Float32Array(vertices);
  const index = new Uint32Array(parts.reduce((n, p) => n + p.solid.index.length, 0));
  let v = 0;
  let i = 0;
  for (const p of parts) {
    const count = p.solid.position.length / 3;
    position.set(p.solid.position, v * 3);
    normal.set(p.solid.normal, v * 3);
    row.fill(p.row, v, v + count);
    for (let k = 0; k < p.solid.index.length; k++) index[i++] = p.solid.index[k]! + v;
    v += count;
  }
  return new BufferGeometry()
    .setAttribute('position', new BufferAttribute(position, 3))
    .setAttribute('normal', new BufferAttribute(normal, 3))
    .setAttribute('row', new BufferAttribute(row, 1))
    .setIndex(new BufferAttribute(index, 1));
}

function edges(parts: Part[]): BufferGeometry {
  const vertices = parts.reduce((n, p) => n + p.solid.edges.length / 3, 0);
  const position = new Float32Array(vertices * 3);
  const row = new Float32Array(vertices);
  let v = 0;
  for (const p of parts) {
    const count = p.solid.edges.length / 3;
    position.set(p.solid.edges, v * 3);
    row.fill(p.row, v, v + count);
    v += count;
  }
  return new BufferGeometry()
    .setAttribute('position', new BufferAttribute(position, 3))
    .setAttribute('normal', new BufferAttribute(new Float32Array(vertices * 3), 3))
    .setAttribute('row', new BufferAttribute(row, 1));
}
