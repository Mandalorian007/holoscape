import {
  AdditiveBlending,
  Color,
  DoubleSide,
  ShaderMaterial,
  Vector3,
  type DataTexture,
  type IUniform,
} from 'three';
import type { Theme } from './theme.ts';

/** Texels per row of the two state textures. The writers are in glass.ts and bridges.ts. */
export const PART_TEXELS = 5;
export const BRIDGE_TEXELS = 3;

type Uniforms = Record<string, IUniform>;

/** Shared by every material of one view, so a theme change is one write. */
export function lightUniforms(): Uniforms {
  return {
    keyDirection: { value: new Vector3(-4, 8, 5).normalize() },
    rimDirection: { value: new Vector3(5, 3, -6).normalize() },
    keyColor: { value: new Color() },
    rimColor: { value: new Color() },
    skyColor: { value: new Color() },
    groundColor: { value: new Color() },
    edgeGlow: { value: new Color() },
    bridgeBody: { value: new Color() },
    scanLines: { value: 0 },
    pixelRatio: { value: 1 },
  };
}

export function applyTheme(uniforms: Uniforms, theme: Theme): void {
  const { light, glass } = theme;
  const set = (name: string, hex: string, strength: number) =>
    (uniforms[name]!.value as Color).set(hex).multiplyScalar(strength);
  set('keyColor', light.key, light.keyStrength);
  set('rimColor', light.rim, light.rimStrength);
  set('skyColor', light.sky, light.ambient);
  set('groundColor', light.ground, light.ambient);
  set('edgeGlow', glass.edgeGlow, glass.edgeGlowStrength);
  set('bridgeBody', theme.bridge.body, 1);
  uniforms.scanLines!.value = glass.scanLines;
}

const OUTPUT = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

const LIGHT = /* glsl */ `
  uniform vec3 keyDirection, rimDirection, keyColor, rimColor, skyColor, groundColor;
  vec3 lightOn(vec3 n) {
    return mix(groundColor, skyColor, .5 * n.y + .5)
      + keyColor * max(dot(n, keyDirection), 0.) + rimColor * max(dot(n, rimDirection), 0.);
  }
`;

const PART_VERTEX = /* glsl */ `
  attribute float row;
  uniform highp sampler2D state;
  flat varying vec4 vSurface, vGlow, vLine;
  varying vec3 vNormal, vWorld;
  void main() {
    int r = int(row + .5);
    vec4 place = texelFetch(state, ivec2(0, r), 0);
    vec4 size = texelFetch(state, ivec2(1, r), 0);
    vSurface = texelFetch(state, ivec2(2, r), 0);
    vGlow = texelFetch(state, ivec2(3, r), 0);
    vLine = texelFetch(state, ivec2(4, r), 0);
    // Moving each corner outward keeps it round at any island size.
    vec3 p = position;
    p.xz += sign(p.xz) * vec2(place.w, size.w);
    vNormal = normal;
    vWorld = p * size.xyz + place.xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
  }
`;

export function glassMaterial(state: IUniform<DataTexture | null>, light: Uniforms): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    uniforms: { ...light, state },
    vertexShader: PART_VERTEX,
    fragmentShader: /* glsl */ `
      flat varying vec4 vSurface, vGlow;
      varying vec3 vNormal, vWorld;
      uniform vec3 edgeGlow;
      uniform float scanLines, pixelRatio;
      ${LIGHT}
      float sheen(vec3 n, vec3 v, vec3 l) {
        vec3 h = normalize(l + v);
        float a2 = .3164, nh = max(dot(n, h), 0.), nl = max(dot(n, l), 0.), nv = max(dot(n, v), 0.);
        float d = nh * nh * (a2 - 1.) + 1.;
        float shade = .5 / max(nl * sqrt(a2 + (1. - a2) * nv * nv) + nv * sqrt(a2 + (1. - a2) * nl * nl), 1e-4);
        return a2 / (d * d) * shade * (.04 + .96 * pow(1. - max(dot(v, h), 0.), 5.)) * nl;
      }
      void main() {
        vec3 n = normalize(vNormal), v = normalize(cameraPosition - vWorld);
        float turn = pow(1. - min(1., abs(dot(n, v))), 2.2);
        float scan = 1. - scanLines + scanLines * sin(gl_FragCoord.y * 1.1 / pixelRatio);
        vec3 color = vSurface.rgb * lightOn(n) + (vGlow.rgb + edgeGlow * turn) * scan
          + keyColor * sheen(n, v, keyDirection) + rimColor * sheen(n, v, rimDirection);
        gl_FragColor = vec4(color, min(1., vSurface.a + turn * .35));
        ${OUTPUT}
      }
    `,
  });
}

export function lineMaterial(state: IUniform<DataTexture | null>): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { state },
    vertexShader: PART_VERTEX,
    fragmentShader: /* glsl */ `
      flat varying vec4 vLine;
      void main() {
        gl_FragColor = vLine;
        ${OUTPUT}
      }
    `,
  });
}

/** Light a busy item throws on the glass under it. The quad's normals hold its corners, from -1 to 1. */
export function haloMaterial(state: IUniform<DataTexture | null>): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { state },
    vertexShader: PART_VERTEX,
    fragmentShader: /* glsl */ `
      flat varying vec4 vGlow;
      varying vec3 vNormal;
      void main() {
        float far = length(vNormal.xz);
        float fade = max(0., 1. - far);
        float light = fade * fade;
        if (vGlow.a > 0.) {
          float edge = (far - .25 - .7 * vGlow.a) * 22.;
          light = exp(-edge * edge) * (1. - vGlow.a) * step(far, 1.);
        }
        gl_FragColor = vec4(vGlow.rgb, light);
        ${OUTPUT}
      }
    `,
  });
}

/**
 * Bridges are drawn twice. Lit ones go down before the items, so glass blends over them.
 * Faded ones go last and leave no hole in the glass behind them.
 */
export function bridgeMaterial(
  state: IUniform<DataTexture | null>,
  light: Uniforms,
  worldPerPixel: IUniform<number>,
  faded: boolean,
): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: !faded,
    side: DoubleSide,
    uniforms: { ...light, state, worldPerPixel },
    vertexShader: /* glsl */ `
      attribute vec3 offset;
      attribute float lid; // 1 on top of the block it leaves, 2 on top of the one it reaches
      attribute vec4 info; // row, distance along the bridge, 1 for a plug, 1 for a side wall
      uniform highp sampler2D state;
      uniform float worldPerPixel;
      flat varying vec4 vColor, vDraw, vFlow;
      varying float vAt, vSide;
      void main() {
        int r = int(info.x + .5);
        vColor = texelFetch(state, ivec2(0, r), 0);
        vDraw = texelFetch(state, ivec2(1, r), 0);
        vFlow = texelFetch(state, ivec2(2, r), 0);
        vAt = info.y;
        vSide = info.w;
        // Never thinner than a pixel or so, or far bridges break up.
        float size = info.z > .5 ? max(.055, 1.7 * worldPerPixel) : max(.023, .66 * worldPerPixel);
        if (info.z > .5) vDraw.y = 0.;
        vec3 p = position + offset * size;
        // Blocks grow, and whatever is plugged in on top goes up with them.
        p.y += lid > 1.5 ? vDraw.w : lid > .5 ? vDraw.z : 0.;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      flat varying vec4 vColor, vDraw, vFlow; // vFlow: how far the light got, how bright, which way, how far apart
      varying float vAt, vSide;
      ${LIGHT}
      uniform vec3 bridgeBody;
      void main() {
        if (vAt > vDraw.x || vColor.a < .004) discard;
        if (vDraw.y > 0. && fract(vAt / vDraw.y) > .5) discard;
        if (vColor.a ${faded ? '>=' : '<'} .7) discard;
        float behind = vFlow.y > 0. ? fract((vFlow.x - vFlow.z * vAt) / vFlow.w) * vFlow.w : 0.;
        float run = vFlow.y * exp(-behind * 4.);
        gl_FragColor = vec4(bridgeBody * lightOn(vec3(0., 1., 0.)) + vColor.rgb * (1. - .45 * vSide) + (vColor.rgb * 2. + .5) * run, vColor.a);
        ${OUTPUT}
      }
    `,
  });
}
