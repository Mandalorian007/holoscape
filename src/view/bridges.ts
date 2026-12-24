import {
  BufferGeometry,
  Color,
  DataTexture,
  Float32BufferAttribute,
  FloatType,
  Mesh,
  RGBAFormat,
  type IUniform,
  type Object3D,
} from 'three';
import type { Point } from '../layout/types.ts';
import { smooth, type Palette } from './glass.ts';
import { BRIDGE_TEXELS, bridgeMaterial } from './shaders.ts';
import { ITEM } from './shapes.ts';
import type { Stage, StageBridge } from './stage.ts';

/** Keeps a bridge just clear of the glass it lies on. */
const LIFT = 0.012;
const DASH = 0.17;
/** Light that runs along a bridge from a part being worked on: its pace per second, and the distance between two. */
const FLOW = { pace: 1.5, apart: 3 };

/** All bridges as flat ribbons in one geometry, drawn in two passes (see `bridgeMaterial`). */
export class Bridges {
  readonly objects: Object3D[];
  private readonly state: IUniform<DataTexture | null> = { value: null };
  private readonly meshes: Mesh[];
  private data = new Float32Array();
  private bridges: { bridge: StageBridge; length: number }[] = [];

  constructor(light: Record<string, IUniform>, private readonly worldPerPixel: IUniform<number>) {
    this.meshes = [false, true].map((faded) => {
      const mesh = new Mesh(new BufferGeometry(), bridgeMaterial(this.state, light, worldPerPixel, faded));
      mesh.renderOrder = faded ? 3 : 1;
      mesh.frustumCulled = false;
      return mesh;
    });
    this.objects = this.meshes;
  }

  rebuild(stage: Stage): void {
    const position: number[] = [];
    const offset: number[] = [];
    const info: number[] = [];
    const lid: number[] = [];
    const vertex = (p: number[], o: number[], row: number, at: number, plug: number, side: number, on = 0) => {
      position.push(p[0]!, p[1]! + LIFT, p[2]!);
      offset.push(...o);
      info.push(row, at, plug, side);
      lid.push(on);
    };

    this.bridges = [...stage.bridges.values()].map((bridge, row) => {
      const points = bridge.route.points.filter((p, i, all) => !i || Math.hypot(...p.map((v, k) => v - all[i - 1]![k]!)) > 1e-6);
      const lidOf = (key: string) => (stage.items.get(key)?.to[1] ?? -Infinity) + ITEM.h;
      const [first, last] = [lidOf(bridge.from), lidOf(bridge.to)];
      const on = (j: number) =>
        j < 2 && Math.abs(points[j]![1] - first) < 1e-6 ? 1 : j > points.length - 3 && Math.abs(points[j]![1] - last) < 1e-6 ? 2 : 0;
      let at = 0;
      for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1]!, points[i]!];
        const run = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const length = Math.hypot(...run);
        const u = run.map((v) => v / length);
        const alongX = Math.abs(u[0]!) > 0.5;
        const side = alongX ? [0, 0, 1] : [1, 0, 0];
        // Flat turns overlap to fill their corner. At a climb or drop the ribbons already share an edge.
        const upright = (j: number) => Math.abs(points[j]![1] - points[j - 1]![1]) > 1e-6;
        const extend = (next: number) =>
          next > 0 && next < points.length && !upright(i) && (alongX || !upright(next)) ? 1 : 0;
        const ends = [-extend(i - 1), extend(i + 1)] as const;
        const corner = (end: 0 | 1, s: 1 | -1) =>
          vertex(end ? b : a, u.map((v, k) => v * ends[end] + side[k]! * s), row, at + end * length, 0, 0, on(end ? i : i - 1));
        corner(0, 1), corner(1, 1), corner(1, -1);
        corner(0, 1), corner(1, -1), corner(0, -1);
        at += length;
      }
      const plug = (p: Point, distance: number, top: number) => {
        const SIDES = 16;
        for (let k = 0; k < SIDES; k++) {
          const [a, b] = [k, k + 1].map((n) => {
            const angle = (n / SIDES) * 2 * Math.PI;
            return [Math.cos(angle), Math.sin(angle)] as const;
          }) as [readonly [number, number], readonly [number, number]];
          const h = 0.4;
          const put = (x: number, y: number, z: number, wall: number) => vertex(p, [x, y, z], row, distance, 1, wall, top);
          put(0, h, 0, 0), put(a[0], h, a[1], 0), put(b[0], h, b[1], 0);
          put(a[0], h, a[1], 1), put(a[0], -h, a[1], 1), put(b[0], -h, b[1], 1);
          put(a[0], h, a[1], 1), put(b[0], -h, b[1], 1), put(b[0], h, b[1], 1);
        }
      };
      if (points.length > 1) {
        plug(points[0]!, 0, on(0));
        plug(points[points.length - 1]!, at * 0.98, on(points.length - 1));
      }
      return { bridge, length: at };
    });

    const geometry = new BufferGeometry()
      .setAttribute('position', new Float32BufferAttribute(position, 3))
      .setAttribute('offset', new Float32BufferAttribute(offset, 3))
      .setAttribute('lid', new Float32BufferAttribute(lid, 1))
      .setAttribute('info', new Float32BufferAttribute(info, 4));
    this.meshes[0]!.geometry.dispose();
    for (const m of this.meshes) {
      m.geometry = geometry;
      m.visible = position.length > 0;
    }
    const rows = Math.max(1, this.bridges.length);
    this.data = new Float32Array(rows * BRIDGE_TEXELS * 4);
    this.state.value?.dispose();
    this.state.value = new DataTexture(this.data, BRIDGE_TEXELS, rows, RGBAFormat, FloatType);
  }

  write(stage: Stage, palette: Palette): void {
    const { bridge: look } = palette.theme;
    // Far away the dashes grow, so an event still reads as dashed.
    const dash = Math.max(DASH, 7 * this.worldPerPixel.value);
    this.bridges.forEach(({ bridge, length }, row) => {
      const island = stage.items.get(bridge.to)?.island;
      const color = new Color(look.glow)
        .lerp(palette.of(island ? stage.islands.get(island) : undefined), look.tint)
        .multiplyScalar(look.strength + bridge.hot * 0.6);
      const rise = (key: string) => (stage.items.get(key)?.tall ?? ITEM.h) - ITEM.h;
      // It runs away from where the work is.
      const [from, to] = [bridge.from, bridge.to].map((key) => stage.items.get(key)?.run ?? 0) as [number, number];
      const drawn = bridge.p > 0 ? smooth(bridge.p) * length : -1;
      this.data.set(
        [color.r, color.g, color.b, bridge.light, drawn, bridge.type === 'event' ? dash : 0, rise(bridge.from), rise(bridge.to), stage.clock * FLOW.pace, bridge.p === 1 ? Math.max(from, to) * bridge.light : 0, from >= to ? 1 : -1, FLOW.apart],
        row * BRIDGE_TEXELS * 4,
      );
    });
    this.state.value!.needsUpdate = true;
  }

  dispose(): void {
    this.meshes[0]!.geometry.dispose();
    for (const m of this.meshes) (m.material as { dispose(): void }).dispose();
    this.state.value?.dispose();
  }
}
