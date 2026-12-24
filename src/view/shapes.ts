import {
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  EdgesGeometry,
  ExtrudeGeometry,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Path,
} from 'three';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ItemKind } from '../atlas/types.ts';
import type { Point } from '../layout/types.ts';

/** Sizes from the film, in world units. */
export const ISLAND = { height: 0.34, radius: 0.12 };
export const ITEM = { w: 0.86, h: 0.28, d: 0.62 };
/** Machinery is modelled at full size and drawn at this scale on top of its item. */
export const MACHINE_SCALE = 0.8;

export interface Solid {
  position: Float32Array;
  normal: Float32Array;
  index: ArrayLike<number>;
  /** Line segments along the sharp edges. */
  edges: Float32Array;
}

/** One piece of machinery. `glow` runs from 0, plain glass, to 1, fully lit. */
export interface Piece {
  solid: Solid;
  x: number;
  y: number;
  z: number;
  glow: number;
}

const { PI } = Math;

function solid(geometry: BufferGeometry): Solid {
  const edges = new EdgesGeometry(geometry, 30).getAttribute('position').array as Float32Array;
  geometry.deleteAttribute('uv');
  const g = mergeVertices(geometry);
  return {
    position: g.getAttribute('position').array as Float32Array,
    normal: g.getAttribute('normal').array as Float32Array,
    index: g.getIndex()!.array,
    edges,
  };
}

function box(w: number, h: number, d: number, radius = 0.07): BufferGeometry {
  const r = Math.min(radius, w / 2.1, d / 2.1);
  const bevel = Math.min(0.018, h / 4);
  const x = w / 2 - bevel;
  const z = d / 2 - bevel;
  const s = new Shape();
  s.moveTo(-x + r, -z).lineTo(x - r, -z).quadraticCurveTo(x, -z, x, -z + r);
  s.lineTo(x, z - r).quadraticCurveTo(x, z, x - r, z);
  s.lineTo(-x + r, z).quadraticCurveTo(-x, z, -x, z - r);
  s.lineTo(-x, -z + r).quadraticCurveTo(-x, -z, -x + r, -z);
  const small = Math.max(w, d) < 0.3;
  const extruded = new ExtrudeGeometry(s, {
    depth: h - 2 * bevel,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: small ? 1 : 2,
    curveSegments: small ? 1 : 5,
  });
  return toCreasedNormals(extruded, PI / 7)
    .rotateX(-PI / 2)
    .translate(0, bevel, 0);
}

const disc = (top: number, bottom: number, h: number, sides = 28) =>
  new CylinderGeometry(top, bottom, h, sides).translate(0, h / 2, 0);

const ring = (r: number, tube: number, sides = 36) => new TorusGeometry(r, tube, 8, sides);

function cog(radius: number, teeth: number, h: number): BufferGeometry {
  const s = new Shape();
  const step = (2 * PI) / teeth;
  for (let i = 0; i < teeth; i++) {
    const out = radius;
    const root = radius * 0.78;
    [
      [-0.3, root],
      [-0.18, out],
      [0.18, out],
      [0.3, root],
    ].forEach(([a, r], j) => {
      const angle = (i + a!) * step;
      const x = Math.cos(angle) * r!;
      const y = Math.sin(angle) * r!;
      if (i === 0 && j === 0) s.moveTo(x, y);
      else s.lineTo(x, y);
    });
  }
  s.closePath();
  s.holes.push(new Path().absarc(0, 0, radius * 0.42, 0, 2 * PI, true));
  return new ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 14 }).rotateX(-PI / 2);
}

/** Wireframes for `page`: x, y, width, height of each panel. */
const SCREENS: [number, number, number, number][][] = [
  [[0, 0.36, 0.46, 0.1], [-0.12, 0.1, 0.22, 0.2], [0.14, 0.1, 0.2, 0.2]],
  [[0, 0.3, 0.2, 0.2], [0, 0.08, 0.4, 0.09]],
  [[0, 0.4, 0.46, 0.07], [0, 0.25, 0.46, 0.07], [0, 0.08, 0.46, 0.1]],
  [[0, 0.24, 0.46, 0.22], [0, 0.07, 0.3, 0.08]],
  [[0, 0.2, 0.46, 0.28], [0, 0.07, 0.46, 0.07]],
];

type Put = (geometry: BufferGeometry, x: number, y: number, z: number, glow: number) => void;

const MACHINES: Record<ItemKind, (put: Put, variant: number) => void> = {
  page(put, variant) {
    put(box(0.62, 0.56, 0.05, 0.02), 0, 0, -0.05, 0.5);
    for (const [x, y, w, h] of SCREENS[variant % SCREENS.length]!) put(box(w, h, 0.03, 0.01), x, y, 0, 1);
  },
  api(put) {
    put(box(0.78, 0.16, 0.5, 0.04), 0, 0, 0, 0.3);
    for (let i = 0; i < 4; i++) put(box(0.08, 0.05, 0.03, 0.01), -0.24 + i * 0.16, 0.055, 0.262, 1);
  },
  db(put) {
    for (let i = 0; i < 3; i++) {
      put(disc(0.27, 0.27, 0.12), 0, i * 0.155, 0, 0.35);
      put(disc(0.274, 0.274, 0.018), 0, i * 0.155 + 0.13, 0, 1);
    }
  },
  cache(put) {
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        put(box(0.17, 0.13, 0.14, 0.03), -0.23 + i * 0.23, 0, -0.2 + j * 0.2, (i + j) % 2 ? 1 : 0.4);
      }
    }
  },
  auth(put) {
    put(disc(0.2, 0.23, 0.13), 0, 0, 0, 0.3);
    put(new TorusGeometry(0.13, 0.035, 10, 28, PI).translate(0, 0.24, 0), 0, 0, 0, 0.9);
    put(box(0.34, 0.19, 0.16, 0.04), 0, 0.1, 0, 0.9);
  },
  rules(put) {
    for (let i = 0; i < 5; i++) put(box(0.46, 0.04, 0.34, 0.03).rotateY((i % 2 ? 1 : -1) * 0.12), 0, i * 0.05, 0, 0.6);
  },
  live(put) {
    put(disc(0.035, 0.06, 0.5, 12), 0, 0, 0, 0.3);
    put(new SphereGeometry(0.08, 18, 12), 0, 0.53, 0, 1);
    for (const r of [0.2, 0.32]) put(ring(r, 0.015).rotateX(PI / 2), 0, 0.53, 0, 1);
  },
  /** A cog around a spindle: work that turns over by itself. */
  job(put) {
    put(cog(0.33, 9, 0.12), 0, 0.03, 0, 0.45);
    put(ring(0.2, 0.014).rotateX(PI / 2), 0, 0.16, 0, 1);
    put(disc(0.075, 0.09, 0.28, 20), 0, 0, 0, 0.8);
  },
  /** A turbine on its side: what keeps everything turning. */
  engine(put) {
    put(box(0.6, 0.07, 0.4, 0.03), 0, 0, 0, 0.3);
    put(disc(0.15, 0.15, 0.56).rotateZ(PI / 2).translate(0.28, 0, 0), 0, 0.27, 0, 0.35);
    for (const x of [-0.2, 0, 0.2]) put(disc(0.2, 0.2, 0.06).rotateZ(PI / 2).translate(0.03, 0, 0), x, 0.27, 0, 0.9);
  },
  /** Cut stones on a tray: what the work is made of. */
  asset(put) {
    put(box(0.66, 0.06, 0.46, 0.05), 0, 0, 0, 0.3);
    for (const [x, z, h] of [[-0.19, 0.08, 0.3], [0.03, -0.08, 0.46], [0.22, 0.09, 0.24]] as const) {
      put(disc(0.07, 0.11, h * 0.68, 6), x, 0.06, z, 0.55);
      put(new ConeGeometry(0.07, h * 0.32, 6).translate(0, h * 0.16, 0), x, 0.06 + h * 0.68, z, 1);
    }
  },
  /** A toolbox with its handle up. */
  tool(put) {
    put(box(0.6, 0.2, 0.36, 0.04), 0, 0, 0, 0.4);
    put(box(0.62, 0.05, 0.38, 0.04), 0, 0.2, 0, 1);
    put(new TorusGeometry(0.13, 0.025, 8, 24, PI), 0, 0.25, 0, 0.9);
    for (const x of [-0.17, 0.17]) put(box(0.07, 0.09, 0.03, 0.01), x, 0.13, 0.19, 1);
  },
  /** A globe on a stand: somewhere out there. */
  outside(put) {
    put(disc(0.2, 0.24, 0.07), 0, 0, 0, 0.3);
    put(new ConeGeometry(0.07, 0.12, 20).translate(0, 0.06, 0), 0, 0.07, 0, 0.6);
    put(new SphereGeometry(0.2, 24, 16), 0, 0.36, 0, 0.35);
    put(ring(0.204, 0.01).rotateX(PI / 2), 0, 0.36, 0, 1);
    put(ring(0.204, 0.01).rotateY(-0.5), 0, 0.36, 0, 1);
    put(ring(0.204, 0.01).rotateY(1.07), 0, 0.36, 0, 1);
  },
  unknown(put) {
    put(box(0.46, 0.24, 0.36, 0.05), 0, 0, 0, 0.4);
  },
};

const machines = new Map<string, Piece[]>();

/** Pieces are built once per kind and shared by every item and every view. */
export function machinery(kind: ItemKind, key: string): Piece[] {
  let variant = 0;
  if (kind === 'page') for (const c of key) variant = (variant * 31 + c.charCodeAt(0)) % SCREENS.length;
  const id = `${kind}/${variant}`;
  let pieces = machines.get(id);
  if (!pieces) {
    const list: Piece[] = [];
    MACHINES[kind]((geometry, x, y, z, glow) => list.push({ solid: solid(geometry), x, y, z, glow }), variant);
    machines.set(id, (pieces = list));
  }
  return pieces;
}

/** One unit wide and deep. The shader moves its corners apart to fit each island. */
export const SLAB = solid(box(1, ISLAND.height, 1, ISLAND.radius));
export const BLOCK = solid(box(ITEM.w, ITEM.h, ITEM.d));

/** A deck, one plank per run, in world positions. */
export function causeway(points: Point[]): Solid {
  const WIDTH = 0.4;
  const THICK = 0.07;
  const runs = points.slice(1).map((b, i) => b.map((v, k) => v - points[i]![k]!));
  const axes = runs.map((run) => run.findIndex((v) => Math.abs(v) > 1e-6));
  const planks = runs.map((run, i) => {
    const axis = axes[i]!;
    const [before, after] = [axes[i - 1] ?? 1, axes[i + 1] ?? 1];
    const length = Math.abs(run[axis]!);
    const size = [WIDTH, THICK, WIDTH];
    let [from, to] = [0, 0];
    if (axis === 1) size[before === 0 || after === 0 ? 0 : 2] = THICK;
    // At a flat corner one plank reaches across and the next starts after it.
    else [from, to] = [before === 1 ? 0 : WIDTH / 2, after === 1 ? 0 : WIDTH / 2];
    size[axis] = Math.max(0.01, length - from + to);
    const middle = points[i]!.map((v, k) => v + run[k]! / 2);
    middle[axis]! += (Math.sign(run[axis]!) * (from + to)) / 2;
    if (axis !== 1) middle[1]! -= THICK / 2;
    return new BoxGeometry(...(size as Point)).translate(...(middle as Point));
  });
  return solid(mergeGeometries(planks));
}

const [w, d] = [ITEM.w / 2, ITEM.d / 2];
/** The outline that marks an item's place before the block rises. Lines only. */
export const FOOTPRINT: Solid = {
  position: new Float32Array(),
  normal: new Float32Array(),
  index: [],
  edges: new Float32Array([-w, 0, d, w, 0, d, w, 0, d, w, 0, -d, w, 0, -d, -w, 0, -d, -w, 0, -d, -w, 0, d]),
};

/** Lies under an item and holds the light it throws when busy. The normals carry each corner's place in the pool. */
export const HALO: Solid = {
  position: new Float32Array([-1.7 * w, 0, -2 * d, -1.7 * w, 0, 2 * d, 1.7 * w, 0, 2 * d, 1.7 * w, 0, -2 * d]),
  normal: new Float32Array([-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1]),
  index: [0, 1, 2, 0, 2, 3],
  edges: new Float32Array(),
};
