import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { Camera } from './camera.ts';
import type { Box } from './types.ts';

const SMALL: Box[] = [{ x: 0, y: 0, z: 0, w: 4, d: 3 }];
const LARGE: Box[] = [...SMALL, { x: 14, y: 0, z: 6, w: 5, d: 4 }, { x: -9, y: 0, z: 9, w: 5, d: 4 }];
const EDGES = { top: 44, right: 360, bottom: 60 };

function looking(boxes: Box[]): Camera {
  const camera = new Camera();
  camera.resize(1280, 560);
  camera.cover(EDGES);
  camera.frame(boxes);
  camera.step(0, 2);
  return camera;
}

const shows = (camera: Camera, boxes: Box[]) =>
  boxes.every(({ x, y, z, w, d }) =>
    [-1, 1].every((side) =>
      [-1, 1].every((end) => {
        const at = camera.project(new Vector3(x + (side * w) / 2, y, z + (end * d) / 2));
        return at.x >= 0 && at.x <= 1280 - EDGES.right && at.y >= EDGES.top && at.y <= 560 - EDGES.bottom;
      }),
    ),
  );

/** Seconds until all of `boxes` is in view, clear of the edges. */
function secondsToShow(camera: Camera, boxes: Box[], speed: number): number {
  for (let i = 0; i < 300; i++) {
    if (shows(camera, boxes)) return i / 60;
    camera.step(1 / 60, speed);
  }
  return Infinity;
}

test('a map that grows comes into view by itself, clear of what covers the picture', () => {
  const camera = looking(SMALL);
  expect(shows(camera, SMALL)).toBe(true);
  camera.frame(LARGE);
  expect(shows(camera, LARGE)).toBe(false);
  expect(secondsToShow(camera, LARGE, 2)).toBeLessThan(2.5);
  expect(camera.moved).toBe(false);
});

test('the camera keeps up with a film that plays faster', () => {
  const at = (speed: number) => {
    const camera = looking(SMALL);
    camera.frame(LARGE);
    return secondsToShow(camera, LARGE, speed);
  };
  expect(at(2 * 1.4 * 4)).toBeLessThan(at(2) / 2);
});

test('it stays where the user put it, until it is handed back', () => {
  const camera = looking(SMALL);
  camera.pan(40, 0);
  camera.frame(LARGE);
  expect(camera.moved).toBe(true);
  expect(secondsToShow(camera, LARGE, 2)).toBe(Infinity);
  camera.showAll();
  expect(secondsToShow(camera, LARGE, 2)).toBeLessThan(1);
});
