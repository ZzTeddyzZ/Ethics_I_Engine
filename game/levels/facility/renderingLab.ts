/**
 * Rendering laboratory: x -45..45, z 238..334, entered from the north side of the
 * physics laboratory. Six chambers in one hall, and the shader chamber beyond.
 * game/systems/RenderingLab.ts supplies the controls and the moving parts.
 */
import {
  SURFACE_PRESETS,
  vec3,
  type DecalDefinition,
  type LevelPiece,
  type LevelProp,
  type LightDefinition,
  type MaterialDefinition,
  type ReadonlyVec3,
} from '../../../engine';
import { block, type LevelSection } from '../laboratory/section';

/** Fixed viewpoints, so that settings can be compared from the same place. */
export interface Station {
  position: ReadonlyVec3;
  yaw: number;
  pitch: number;
}

export const STATIONS = {
  materials: { position: vec3(-24.8, 0, 240.6), yaw: 0, pitch: 0.04 },
  lights: { position: vec3(24.5, 0.02, 243), yaw: 0, pitch: 0.1 },
  shadows: { position: vec3(-25, 0, 263.2), yaw: 0, pitch: 0.12 },
  reflections: { position: vec3(24, 0.03, 265.4), yaw: 0, pitch: 0.1 },
  effects: { position: vec3(24.5, 0, 286), yaw: 0, pitch: 0.03 },
  performance: { position: vec3(-24.5, 0, 285), yaw: 0, pitch: 0.12 },
  shaders: { position: vec3(0, 0, 309.5), yaw: 0, pitch: 0.02 },
} as const satisfies Record<string, Station>;
export type StationId = keyof typeof STATIONS;

/** Ground reserved for the stress test. */
export const STRESS_AREA = { x: [-43, -6], z: [288, 304] } as const;

const PRESETS = Object.keys(SURFACE_PRESETS) as (keyof typeof SURFACE_PRESETS)[];
const PRESET_LABELS: Record<keyof typeof SURFACE_PRESETS, string> = {
  concrete: 'Concrete', paintedMetal: 'Painted metal', brushedSteel: 'Brushed steel', wood: 'Wood', rubber: 'Rubber',
  clearGlass: 'Glass', ceramic: 'Ceramic', plastic: 'Plastic', glowPanel: 'Emissive', liquid: 'Liquid',
};
const SERIES = [0, 0.25, 0.5, 0.75, 1];
const indoors = (material: MaterialDefinition): MaterialDefinition => ({ ...material, indoor: true });

/** Shaders on show, in order. Each has a material called "shader <id>". */
export const SHOWN_SHADERS = ['unlit', 'fresnel', 'hologram', 'dissolve', 'pulse'] as const;
const SHADER_LABELS = ['Unlit', 'Fresnel rim', 'Hologram', 'Dissolve', 'Animated glow'];

export const renderingMaterials: Record<string, MaterialDefinition> = {
  renderFloor: { color: '#8a8f92', accent: '#262b2e', pattern: 'grid' },
  renderTrim: { color: '#5b6f8c' },
  plinth: { color: '#4d5356' },
  darkWall: { color: '#1a1c1e' },
  shaderFloor: { color: '#3b4044', accent: '#101315', pattern: 'grid' },

  ...Object.fromEntries(PRESETS.map((name) => [`gallery ${name}`, SURFACE_PRESETS[name]])),
  ...Object.fromEntries(SERIES.map((value) => [`roughness ${value}`, { color: '#d9dcdf', pattern: 'solid', surface: { metallic: 1, roughness: Math.max(0.03, value) } }])),
  ...Object.fromEntries(SERIES.map((value) => [`metallic ${value}`, { color: '#b5562f', pattern: 'solid', surface: { metallic: value, roughness: 0.32 } }])),

  // The dark room is lit only by its own lamps.
  'studio floor': indoors({ color: '#85888a', pattern: 'solid', surface: { metallic: 0, roughness: 0.55 } }),
  'studio wall': indoors({ color: '#85888a', pattern: 'solid', surface: { metallic: 0, roughness: 0.9 } }),
  'studio ceramic': indoors(SURFACE_PRESETS.ceramic),
  'studio steel': indoors(SURFACE_PRESETS.brushedSteel),
  'studio rubber': indoors(SURFACE_PRESETS.rubber),
  'studio wood': indoors(SURFACE_PRESETS.wood),

  'polished floor': { color: '#26292b', pattern: 'solid', surface: { metallic: 0, roughness: 0.07, coat: 1 } },
  mirror: { color: '#f2f4f5', pattern: 'solid', surface: { metallic: 1, roughness: 0.02 } },
  'tinted glass': { color: '#d08a3c', pattern: 'solid', surface: { metallic: 0, roughness: 0.04, opacity: 0.45 } },

  'bright emitter': { color: '#101010', pattern: 'solid', surface: { metallic: 0, roughness: 0.6, emission: '#7fd9ff', emissionStrength: 7 } },
  'warm emitter': { color: '#101010', pattern: 'solid', surface: { metallic: 0, roughness: 0.6, emission: '#ffae4a', emissionStrength: 5 } },

  'stress block': { color: '#3f7f78' },
  'stress metal': { color: '#b9bec2', pattern: 'solid', surface: { metallic: 1, roughness: 0.4 } },
  'stress glass': { color: '#a9dbe0', pattern: 'solid', surface: { metallic: 0, roughness: 0.05, opacity: 0.35 } },

  hologramImage: { color: '#103a36', accent: '#e8fffb', pattern: 'fiducial' },
  'shader unlit': { color: '#ffffff', pattern: 'fiducial', shader: { id: 'unlit', parameters: { map: { material: 'target' } } } },
  'shader fresnel': { color: '#63dcff', shader: { id: 'fresnel' } },
  'shader hologram': { color: '#2fd6c3', pattern: 'fiducial', shader: { id: 'hologram', parameters: { map: { material: 'hologramImage' } } } },
  'shader dissolve': { color: '#a9713d', pattern: 'wood', shader: { id: 'dissolve', parameters: { map: { material: 'gallery wood' }, progress: 0.35 } } },
  'shader pulse': { color: '#ffb02e', shader: { id: 'pulse' } },
};

const STUDIO = ['studio floor', 'studio wall', 'studio ceramic', 'studio steel', 'studio rubber', 'studio wood'];
export const renderingLights: readonly LightDefinition[] = [
  { id: 'warm lamp', kind: 'point', position: vec3(15, 3.2, 248), color: '#ffb066', intensity: 5, range: 13, materials: STUDIO },
  { id: 'cool lamp', kind: 'point', position: vec3(34, 3.2, 248), color: '#6fb4ff', intensity: 5, range: 13, materials: STUDIO },
  { id: 'spotlight', kind: 'spot', position: vec3(24.5, 4.7, 245), direction: vec3(0, -0.55, 0.85), color: '#fff4dc', intensity: 14, range: 24, angle: 58, shadows: true, materials: STUDIO },
  { id: 'side light', kind: 'directional', direction: vec3(0.8, -0.6, 0.3), color: '#b8ffcf', intensity: 1.2, enabled: false, materials: STUDIO },
];

const sphere = (name: string, material: string, x: number, y: number, z: number, radius: number): LevelProp => ({
  kind: 'sphere', name, material, position: vec3(x, y, z), radius,
});
const label = (text: string, x: number, z: number, height = 0.3, caption?: string, y = 0): DecalDefinition => ({
  text, caption, position: vec3(x, y, z), surface: 'floor', height,
});
const place = (i: number): number => -41 + i * 3.6;

const shell: LevelPiece[] = [
  block('render corridor floor', 'renderFloor', [-3, 3], [-1, 0], [230, 238]),
  block('render corridor west', 'wall', [-3.5, -3], [0, 4], [231, 237]),
  block('render corridor east', 'wall', [3, 3.5], [0, 4], [231, 237]),
  block('render corridor beam', 'renderTrim', [-3.5, 3.5], [4, 4.4], [233, 235]),
  block('render floor', 'renderFloor', [-45, 45], [-1, 0], [238, 307]),
  block('render south wall', 'wall', [-46, -3], [0, 6], [237, 238]),
  block('render south wall', 'wall', [3, 46], [0, 6], [237, 238]),
  block('render south lintel', 'renderTrim', [-3, 3], [3.6, 6], [237, 238]),
  block('render west wall', 'wall', [-46, -45], [0, 6], [238, 307]),
  block('render east wall', 'wall', [45, 46], [0, 6], [238, 307]),
  block('render north wall', 'wall', [-46, -4], [0, 6], [306, 307]),
  block('render north wall', 'wall', [4, 46], [0, 6], [306, 307]),
  block('render north lintel', 'renderTrim', [-4, 4], [3.8, 6], [306, 307]),
  block('shader floor', 'shaderFloor', [-24, 24], [-1, 0], [307, 334]),
  block('shader west wall', 'darkWall', [-25, -24], [0, 6], [307, 335]),
  block('shader east wall', 'darkWall', [24, 25], [0, 6], [307, 335]),
  block('shader north wall', 'darkWall', [-25, 25], [0, 6], [334, 335]),
];

const gallery: LevelSection = {
  pieces: [
    ...PRESETS.flatMap((name, i) => [
      block('gallery plinth', 'plinth', [place(i) - 0.55, place(i) + 0.55], [0, 0.8], [246.45, 247.55]),
      block(`${PRESET_LABELS[name]} panel`, `gallery ${name}`, [place(i) - 1.3, place(i) + 1.3], [0.5, 3.1], [257.9, 258.1]),
    ]),
    ...[...SERIES, ...SERIES].map((_, i) => block('series plinth', 'plinth', [place(i) - 0.45, place(i) + 0.45], [0, 0.5], [251.05, 251.95])),
  ],
  props: [
    ...PRESETS.map((name, i) => sphere(`${PRESET_LABELS[name]} sphere`, `gallery ${name}`, place(i), 0.8, 247, 0.72)),
    ...SERIES.map((value, i) => sphere(`metal, roughness ${value}`, `roughness ${value}`, place(i), 0.5, 251.5, 0.6)),
    ...SERIES.map((value, i) => sphere(`roughness 0.32, metallic ${value}`, `metallic ${value}`, place(i + 5), 0.5, 251.5, 0.6)),
  ],
  decals: [
    label('A: materials', -24.8, 243.2, 0.6),
    ...PRESETS.map((name, i) => label(PRESET_LABELS[name], place(i), 245.5, 0.3)),
    ...SERIES.map((value, i) => label(`Rough ${value}`, place(i), 249.7, 0.26)),
    ...SERIES.map((value, i) => label(`Metal ${value}`, place(i + 5), 249.7, 0.26)),
  ],
};

const studio: LevelSection = {
  pieces: [
    // An ordinary shell outside, and a lining that only the lamps can light.
    block('studio shell', 'wall', [7.6, 8], [0, 5.4], [240.6, 249]),
    block('studio shell', 'wall', [7.6, 8], [0, 5.4], [253, 261.4]),
    block('studio shell', 'renderTrim', [7.6, 8], [3, 5.4], [249, 253]),
    block('studio shell', 'wall', [42, 42.4], [0, 5.4], [240.6, 261.4]),
    block('studio shell', 'wall', [8, 42], [0, 5.4], [240.6, 241]),
    block('studio shell', 'wall', [8, 42], [0, 5.4], [261, 261.4]),
    block('studio shell', 'wall', [7.6, 42.4], [5.4, 5.7], [240.6, 261.4]),
    block('studio floor', 'studio floor', [8, 42], [0, 0.02], [241, 261]),
    block('studio lining', 'studio wall', [8, 8.2], [0, 5.2], [241, 249]),
    block('studio lining', 'studio wall', [8, 8.2], [0, 5.2], [253, 261]),
    block('studio lining', 'studio wall', [41.8, 42], [0, 5.2], [241, 261]),
    block('studio lining', 'studio wall', [8.2, 41.8], [0, 5.2], [241, 241.2]),
    block('studio lining', 'studio wall', [8.2, 41.8], [0, 5.2], [260.8, 261]),
    block('studio ceiling', 'studio wall', [8, 42], [5.2, 5.4], [241, 261]),
    block('studio column', 'studio wall', [19.7, 20.3], [0.02, 2.8], [254.7, 255.3]),
    block('studio column', 'studio wall', [28.7, 29.3], [0.02, 2.8], [254.7, 255.3]),
  ],
  props: [
    sphere('studio ceramic', 'studio ceramic', 16, 0.02, 251.5, 0.9),
    sphere('studio steel', 'studio steel', 21.7, 0.02, 251.5, 0.9),
    sphere('studio rubber', 'studio rubber', 27.3, 0.02, 251.5, 0.9),
    sphere('studio wood', 'studio wood', 33, 0.02, 251.5, 0.9),
  ],
  decals: [label('B: lights', 5.8, 247, 0.45)],
};

const shadowYard: LevelSection = {
  pieces: [
    ...[0.08, 0.2, 0.5, 1].map((width, i) => block(`${width} m post`, 'renderTrim', [-40 + i * 3, -40 + i * 3 + width], [0, 3], [272, 272 + width])),
    ...Array.from({ length: 13 }, (_, i) => block('grille bar', 'renderTrim', [-27 + i * 0.25, -26.95 + i * 0.25], [0, 2.4], [272, 272.05])),
    block('grille rail', 'renderTrim', [-27, -23.95], [2.4, 2.5], [271.98, 272.07]),
    block('raised slab', 'plinth', [-20, -16], [2.3, 2.5], [271, 275]),
    block('slab leg', 'plinth', [-18.2, -17.8], [0, 2.3], [272.8, 273.2]),
    { kind: 'stairs', name: 'shadow steps', material: 'plinth', position: vec3(-11, 0, 273), size: vec3(3, 2, 4), steps: 5 },
  ],
  props: [sphere('shadow ball', 'plinth', -22, 0, 277.5, 1.1)],
  decals: [
    label('C: shadows', -25, 265.8, 0.6),
    label('Posts 8 cm to 1 m', -35, 270.6, 0.28), label('Grille', -25.4, 270.6, 0.28), label('Contact and distance', -18, 269.6, 0.28), label('Turning cross', -33, 276.2, 0.28),
  ],
};

const mirrors: LevelSection = {
  pieces: [
    block('polished floor', 'polished floor', [8, 42], [0, 0.03], [266, 284]),
    block('glass panel', 'gallery clearGlass', [36.6, 39.6], [0.03, 2.6], [274, 274.08]),
    block('tinted panel', 'tinted glass', [36.6, 39.6], [0.03, 2.6], [276.5, 276.58]),
    block('basin wall', 'plinth', [10, 15], [0.03, 0.55], [277, 277.2]),
    block('basin wall', 'plinth', [10, 15], [0.03, 0.55], [281, 281.2]),
    block('basin wall', 'plinth', [10, 10.2], [0.03, 0.55], [277.2, 281]),
    block('basin wall', 'plinth', [14.8, 15], [0.03, 0.55], [277.2, 281]),
    block('basin liquid', 'gallery liquid', [10.2, 14.8], [0.03, 0.42], [277.2, 281]),
  ],
  props: [
    sphere('mirror', 'mirror', 24, 0.03, 278, 1.7),
    ...SERIES.map((value, i) => sphere(`metal, roughness ${value}`, `roughness ${value}`, 14 + i * 3.4, 0.03, 272.5, 0.75)),
    sphere('glass ball', 'gallery clearGlass', 32, 0.03, 272.5, 0.8),
    sphere('tinted ball', 'tinted glass', 34.2, 0.03, 272.5, 0.8),
  ],
  decals: [label('D: reflections', 24.5, 264.2, 0.6)],
};

const effectsStage: LevelSection = {
  pieces: [
    block('effects backdrop', 'darkWall', [9, 42], [0, 5], [303.5, 304]),
    ...[0, 1, 2].map((i) => block('light bar', 'bright emitter', [15 + i * 2.2, 15.18 + i * 2.2], [0, 2.8], [300, 300.18])),
    block('warm bar', 'warm emitter', [22, 27], [3.2, 3.36], [302, 302.16]),
    block('near post', 'plinth', [22.4, 22.8], [0, 1], [289.2, 289.6]),
    block('middle post', 'plinth', [24.6, 25], [0, 1], [294.4, 294.8]),
    ...[[31, 297], [32.05, 297], [31.5, 298.1], [33.4, 298.4]].map(([x, z], i) => block('occlusion block', 'wall', [x, x + 1], [0, 0.7 + i * 0.3], [z, z + 1])),
    ...Array.from({ length: 11 }, (_, i) => block('fine rail', 'wall', [36 + i * 0.3, 36.03 + i * 0.3], [0, 2.2], [296, 296.03])),
  ],
  props: [
    sphere('near ball', 'gallery brushedSteel', 22.6, 1, 289.4, 0.35),
    sphere('middle ball', 'gallery plastic', 24.8, 1, 294.6, 0.35),
    sphere('far ball', 'gallery ceramic', 28.5, 0, 301.5, 0.7),
    sphere('glowing ball', 'warm emitter', 20.6, 0, 297, 0.4),
  ],
  decals: [label('E: effects', 24.5, 287.4, 0.5)],
};

const shaderX = (i: number): number => -15 + i * 7.5;
const shaderChamber: LevelSection = {
  pieces: SHOWN_SHADERS.flatMap((id, i) => [
    block('shader pedestal', 'plinth', [shaderX(i) - 1.1, shaderX(i) + 1.1], [0, 0.5], [318.9, 321.1]),
    block(`${SHADER_LABELS[i]} panel`, `shader ${id}`, [shaderX(i) - 1.1, shaderX(i) + 1.1], [0.5, 3.1], [324, 324.12]),
  ]),
  props: [
    ...SHOWN_SHADERS.map((id, i) => sphere(`${SHADER_LABELS[i]} sphere`, `shader ${id}`, shaderX(i), 0.5, 320, 0.85)),
    // Ordinary materials beside them, lit by the same sun.
    { kind: 'box', name: 'ordinary wood', material: 'gallery wood', position: vec3(-7.5, 0, 315), size: vec3(1, 1, 1), yaw: 25 },
    sphere('ordinary steel', 'gallery brushedSteel', 0, 0, 315, 0.5),
    sphere('ordinary ceramic', 'gallery ceramic', 7.5, 0, 315, 0.5),
  ],
  decals: [
    label('G: shaders', 0, 311.6, 0.55),
    ...SHADER_LABELS.map((text, i) => label(text, shaderX(i), 317.9, 0.34)),
    label('Ordinary materials', 0, 313.6, 0.24),
  ],
};

const sections: LevelSection[] = [gallery, studio, shadowYard, mirrors, effectsStage, shaderChamber];
export const renderingLab: LevelSection = {
  pieces: [...shell, ...sections.flatMap(({ pieces = [] }) => pieces)],
  props: sections.flatMap(({ props = [] }) => props),
  decals: [
    label('Rendering laboratory', 0, 240.8, 0.55, 'tune everything from the pause menu, Laboratory tab'),
    label('F: performance', -24.5, 286.4, 0.5),
    ...sections.flatMap(({ decals = [] }) => decals),
  ],
};
