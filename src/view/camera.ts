import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { ISLAND } from './shapes.ts';
import type { Box, Edges } from './types.ts';

const YAW = -0.2;
const PITCH = 0.72;
/** A small atlas should not fill the picture with three huge blocks. */
const CLOSEST_FIT = 7;
/** How near the user may come to whatever is nearest. */
const CLOSEST_ZOOM = 3;
/** Clear pixels kept around the picture. */
const MARGIN = 18;
/** The most a move may hurry, per second. Faster than this looks like a jump. */
const QUICK = 9;

interface Shot {
  /** Center, along the picture's right and up. */
  x: number;
  y: number;
  distance: number;
}

/**
 * Looks at everything from one locked angle. Only its distance and center ever change, and it keeps the
 * whole map in view by itself until the user zooms or pans.
 */
export class Camera {
  readonly three = new PerspectiveCamera(24, 1, 0.1, 1000);
  readonly toViewer = new Vector3(Math.sin(YAW) * Math.cos(PITCH), Math.sin(PITCH), Math.cos(YAW) * Math.cos(PITCH));
  readonly right = new Vector3(Math.cos(YAW), 0, -Math.sin(YAW));
  readonly up = this.toViewer.clone().cross(this.right);
  width = 1;
  height = 1;
  /** True once the user has zoomed or panned. It then stays put until `showAll`. */
  moved = false;
  /** Extra room above the back rows, for blocks that grow. */
  headroom = 0;
  /** Pixels at the edges to keep clear for something else. */
  private covered: Edges = { top: 0, right: 0, bottom: 0 };

  private boxes: Box[] = [];
  private full: Shot = { x: 0, y: 0, distance: CLOSEST_FIT };
  private now: Shot | null = null;
  private speed: Shot = { x: 0, y: 0, distance: 0 };
  private quick = false;

  frame(boxes: Box[]): void {
    this.boxes = boxes;
    this.fit();
  }

  /** The part of the picture that no control covers, from the top left. */
  get free(): { width: number; height: number } {
    return { width: this.width - this.covered.right, height: this.height - this.covered.bottom };
  }

  cover(edges: Edges): void {
    this.covered = edges;
    this.fit();
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.three.aspect = this.width / this.height;
    this.three.updateProjectionMatrix();
    this.fit();
    if (!this.moved && this.now) {
      this.now = { ...this.full };
      this.speed = { x: 0, y: 0, distance: 0 };
    }
    this.place();
  }

  showAll(): void {
    this.moved = false;
    this.quick = true;
  }

  /** Gets where it is going fast, unless the user has taken over. */
  hurry(): void {
    this.quick = true;
  }

  /** Eases toward the full view. Returns false once it is there, or once the user has taken over. */
  step(dt: number, speed: number): boolean {
    if (!this.boxes.length) return false;
    let moving = false;
    if (!this.now) this.now = { ...this.full };
    else if (!this.moved) {
      // A critically damped spring: it starts and stops softly and never swings past.
      const k = this.quick ? QUICK : Math.min(QUICK, speed * 1.6);
      const shot = this.now;
      for (const key of ['x', 'y', 'distance'] as const) {
        const away = shot[key] - this.full[key];
        if (away === 0 && this.speed[key] === 0) continue;
        moving = true;
        const push = this.speed[key] + k * away;
        const fade = Math.exp(-dt * k);
        const next = (away + push * dt) * fade;
        this.speed[key] = (this.speed[key] - k * push * dt) * fade;
        const near = Math.abs(next) < 0.002 && Math.abs(this.speed[key]) < 0.01;
        if (near) this.speed[key] = 0;
        shot[key] = near ? this.full[key] : this.full[key] + next;
      }
      if (!moving) this.quick = false;
    }
    this.place();
    return moving;
  }

  /** Zooms by `factor`, keeping the point under (px, py) where it is. */
  zoom(factor: number, px: number, py: number): void {
    if (!this.now) return;
    const farthest = Math.max(this.full.distance, CLOSEST_FIT) * 1.4;
    const closest = CLOSEST_ZOOM + Math.max(...this.corners().map((c) => c.dot(this.toViewer)));
    const distance = Math.min(farthest, Math.max(closest, this.now.distance * factor));
    const change = this.worldPerPixel(this.now.distance) - this.worldPerPixel(distance);
    this.take({
      x: this.now.x + (px - this.width / 2) * change,
      y: this.now.y - (py - this.height / 2) * change,
      distance,
    });
  }

  pan(dx: number, dy: number): void {
    if (!this.now) return;
    const k = this.worldPerPixel(this.now.distance);
    this.take({ ...this.now, x: this.now.x - dx * k, y: this.now.y + dy * k });
  }

  worldPerPixel(distance = this.now?.distance ?? CLOSEST_FIT): number {
    return (2 * Math.tan(MathUtils.degToRad(this.three.fov) / 2) * distance) / this.height;
  }

  /** Screen position in pixels, and pixels per world unit at that depth. */
  project(p: Vector3): { x: number; y: number; scale: number } {
    const depth = this.three.position.clone().sub(p).dot(this.toViewer);
    const v = p.clone().project(this.three);
    return {
      x: ((v.x + 1) / 2) * this.width,
      y: ((1 - v.y) / 2) * this.height,
      scale: 1 / this.worldPerPixel(depth),
    };
  }

  private take(shot: Shot): void {
    const [x0, x1, y0, y1] = this.bounds();
    this.now = {
      x: Math.min(x1, Math.max(x0, shot.x)),
      y: Math.min(y1, Math.max(y0, shot.y)),
      distance: shot.distance,
    };
    this.moved = true;
    this.speed = { x: 0, y: 0, distance: 0 };
    this.place();
  }

  private corners(): Vector3[] {
    return this.boxes.flatMap(({ x, y, z, w, d }) =>
      [-1, 1].flatMap((side) => [
        new Vector3(x + side * (w / 2 + 0.05), y - ISLAND.height, z + d / 2),
        // Room for the tallest machinery on the back row.
        new Vector3(x + side * (w / 2 + 0.05), y + 0.85 + this.headroom, z - d / 2 + 0.4),
      ]),
    );
  }

  private bounds(): [number, number, number, number] {
    const xs = this.corners().map((c) => c.dot(this.right));
    const ys = this.corners().map((c) => c.dot(this.up));
    return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  }

  private fit(): void {
    if (!this.boxes.length) return;
    const half = Math.tan(MathUtils.degToRad(this.three.fov) / 2);
    const { top, right, bottom } = this.covered;
    // The middle of the free part, as a direction from the middle of the picture. What is near the viewer
    // shifts more than what is far, so the points are slanted that way first, and the result back again.
    const aside = (-half * this.three.aspect * right) / this.width;
    const above = (half * (bottom - top)) / this.height;
    const points = this.corners().map((c) => {
      const near = c.dot(this.toViewer);
      return [c.dot(this.right) + aside * near, c.dot(this.up) + above * near, near] as const;
    });
    const tanY = half * Math.max(0.3, 1 - (2 * MARGIN + top + bottom) / this.height);
    const tanX = half * this.three.aspect * Math.max(0.3, 1 - (2 * MARGIN + right) / this.width);
    const [xs, ys] = [points.map(([px]) => px), points.map(([, py]) => py)];
    let [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    let [x, y, distance] = [(x0 + x1) / 2, (y0 + y1) / 2, CLOSEST_FIT];
    // Perspective shifts the balance as the distance changes, so settle both together.
    for (let round = 0; round < 8; round++) {
      distance = CLOSEST_FIT;
      for (const [px, py, pz] of points) {
        distance = Math.max(distance, pz + Math.max(Math.abs(px - x) / tanX, Math.abs(py - y) / tanY));
      }
      [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
      for (const [px, py, pz] of points) {
        const depth = distance - pz;
        x0 = Math.min(x0, (px - x) / depth);
        x1 = Math.max(x1, (px - x) / depth);
        y0 = Math.min(y0, (py - y) / depth);
        y1 = Math.max(y1, (py - y) / depth);
      }
      x += ((x0 + x1) / 2) * distance;
      y += ((y0 + y1) / 2) * distance;
    }
    this.full = { x: x - aside * distance, y: y - above * distance, distance };
  }

  private place(): void {
    if (!this.now) return;
    const look = this.right.clone().multiplyScalar(this.now.x).addScaledVector(this.up, this.now.y);
    this.three.position.copy(look).addScaledVector(this.toViewer, this.now.distance);
    this.three.lookAt(look);
    this.three.updateMatrixWorld();
  }
}
