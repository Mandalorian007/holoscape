import { ACESFilmicToneMapping, PerspectiveCamera, Scene as World, Vector3, WebGLRenderer } from 'three';
import type { Atlas, ItemKind } from '../atlas/types.ts';
import type { Scene } from '../layout/types.ts';
import { Camera } from './camera.ts';
import { Glass, Palette } from './glass.ts';
import { applyTheme, lightUniforms } from './shaders.ts';
import { Stage } from './stage.ts';
import { film, type Theme } from './theme.ts';

const DISTANCE = 3.3;

/** One small transparent picture per kind, as data URLs, drawn with the same models as the map. */
export function kindPictures(kinds: ItemKind[], size: number, theme: Theme = film): Map<ItemKind, string> {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(2);
  renderer.setSize(size, size);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = theme.exposure;
  const light = lightUniforms();
  applyTheme(light, theme);
  const { toViewer } = new Camera();
  const eye = new PerspectiveCamera(24, 1, 0.1, 100);
  const middle = new Vector3(0, 0.36, 0);
  eye.position.copy(middle).addScaledVector(toViewer, DISTANCE);
  eye.lookAt(middle);
  const palette = new Palette(theme);

  const pictures = new Map<ItemKind, string>();
  for (const kind of kinds) {
    const atlas = { domains: [{ id: 'a', items: [{ key: 'a.b', id: 'b', kind, paths: [] }] }], outside: [], links: [] } as unknown as Atlas;
    // The island only has to exist; it is too small to see under the block.
    const scene: Scene = {
      islands: [{ id: 'a', domain: 'a', part: 1, x: 0, y: 0, z: 0, w: 0.3, d: 0.3, color: 0 }],
      items: [{ key: 'a.b', island: 'a', x: 0, y: 0, z: 0 }],
      bridges: [],
      causeways: [],
    };
    const stage = new Stage();
    stage.set(atlas, scene, theme.motion);
    stage.finish(theme);
    stage.islands.clear();
    const glass = new Glass(light, toViewer);
    const world = new World();
    world.add(...glass.objects);
    glass.rebuild(stage);
    glass.write(stage, palette);
    renderer.render(world, eye);
    pictures.set(kind, renderer.domElement.toDataURL());
    glass.dispose();
  }
  renderer.dispose();
  renderer.forceContextLoss();
  return pictures;
}
