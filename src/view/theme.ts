/** Written this way, bundlers copy the font along, and it also works without one. */
const interUrl = new URL('./fonts/inter-latin-600-normal.woff', import.meta.url).href;

/** Every look value the renderer reads. Colors are CSS hex, times are seconds. */
export interface Theme {
  background: string;
  /** One per color slot of the layout, `COLOR_SLOTS` long. */
  domains: string[];
  outside: string;
  /** Reserved for problems. No domain color comes near it. */
  problem: string;

  text: string;
  /** `.woff` or `.ttf`; the text library cannot read `.woff2`. */
  font: string;
  /** Used for the few HTML words over the picture. */
  htmlFont: string;

  exposure: number;
  light: {
    sky: string;
    ground: string;
    ambient: number;
    key: string;
    keyStrength: number;
    rim: string;
    rimStrength: number;
  };

  glass: {
    /** Glow where a surface turns away from the viewer. */
    edgeGlow: string;
    edgeGlowStrength: number;
    scanLines: number;
    /** Base glass colors, and how much of the domain color is added to each. */
    island: string;
    islandTint: number;
    islandOpacity: number;
    outsideOpacity: number;
    block: string;
    blockTint: number;
    blockOpacity: number;
    machine: string;
    machineTint: number;
    machineOpacity: number;
    /** Domain color a busy item gives off, and the pool of light it throws on its island. */
    busy: number;
    halo: number;
  };

  line: {
    island: string;
    item: string;
    /** How far each line color leans to the domain color. */
    islandTint: number;
    blockTint: number;
    machineTint: number;
  };

  bridge: {
    body: string;
    glow: string;
    tint: number;
    strength: number;
    /** Light left on bridges between islands when there are too many to read at once. */
    crowded: number;
  };

  /** What is left of anything out of focus. */
  dim: number;

  motion: {
    island: number;
    item: number;
    bridge: number;
    leave: number;
    /** When many items arrive together, the last one starts at most this late. */
    spread: number;
    /** Speeds, per second, at which positions, dimming and the camera ease. */
    move: number;
    fade: number;
    camera: number;
    /** Speeds at which a busy item lights up and calms down. */
    flare: number;
    settle: number;
  };
}

export const film: Theme = {
  background: '#070b12',
  // The film's colors, spread further apart because the navy glass pulls them together.
  // Its Places was #ff6a4d, too close to its red, so pink takes that slot.
  domains: ['#38b0ff', '#4a63ff', '#ff6ab8', '#ffa01c', '#b06bff', '#22dc72', '#8df2ea', '#e6ea3c'],
  outside: '#9db6cc',
  problem: '#ff2414',

  text: '#ffffff',
  font: interUrl,
  htmlFont: '-apple-system, "SF Pro Text", Inter, "Segoe UI", Roboto, sans-serif',

  exposure: 1.5,
  light: {
    sky: '#bcd8f5',
    ground: '#0a0f18',
    ambient: 0.55,
    key: '#bfe0ff',
    keyStrength: 0.8,
    rim: '#4a90d9',
    rimStrength: 0.8,
  },

  glass: {
    edgeGlow: '#3faded',
    edgeGlowStrength: 0.75,
    scanLines: 0.1,
    island: '#0b2a48',
    islandTint: 0.15,
    islandOpacity: 0.6,
    outsideOpacity: 0.25,
    block: '#0d2c4a',
    blockTint: 0.38,
    blockOpacity: 0.75,
    machine: '#1d4a70',
    machineTint: 0.3,
    machineOpacity: 0.48,
    busy: 0.4,
    halo: 2.2,
  },

  line: {
    island: '#2f9be0',
    item: '#86c5ee',
    islandTint: 0.75,
    blockTint: 0.6,
    machineTint: 0.8,
  },

  bridge: { body: '#18344a', glow: '#2f9be0', tint: 0.75, strength: 0.8, crowded: 0.65 },

  dim: 0.1,

  motion: {
    island: 0.9,
    item: 2.7,
    bridge: 1.1,
    leave: 0.5,
    spread: 1.6,
    move: 2.6,
    fade: 5,
    camera: 2,
    flare: 9,
    settle: 1.6,
  },
};
