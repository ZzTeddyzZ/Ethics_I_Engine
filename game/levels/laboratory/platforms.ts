import { vec3, type LevelPiece } from '../../../engine';
import type { LevelSection } from './section';

/** Two raised platforms joined by a bridge, reached by stairs and by a ramp. */
const DECK_TOP = 3;
const DECK_THICKNESS = 0.4;

const deck = (side: 'west' | 'east', x: number): LevelPiece[] => [
  {
    kind: 'box',
    name: `${side} platform`,
    material: 'structure',
    position: vec3(x, DECK_TOP - DECK_THICKNESS, 2),
    size: vec3(8, DECK_THICKNESS, 8),
  },
  ...[-3.3, 3.3].flatMap((dx) =>
    [-3.3, 3.3].map(
      (dz): LevelPiece => ({
        kind: 'prism',
        name: `${side} platform column`,
        material: 'wall',
        position: vec3(x + dx, 0, 2 + dz),
        sides: 8,
        height: DECK_TOP - DECK_THICKNESS,
        radius: 0.35,
      }),
    ),
  ),
];

export const platforms: LevelSection = {
  pieces: [
    ...deck('west', -18),
    ...deck('east', 18),
    { kind: 'stairs', name: 'stairs', material: 'traversal', position: vec3(-18, 0, -5), size: vec3(4, DECK_TOP, 6), steps: 12 },
    { kind: 'ramp', name: 'ramp', material: 'traversal', position: vec3(18, 0, -5.5), size: vec3(4, DECK_TOP, 7) },
    { kind: 'box', name: 'bridge', material: 'wall', position: vec3(0, DECK_TOP - 0.3, 2), size: vec3(28, 0.3, 2) },
    { kind: 'box', name: 'bridge west pier', material: 'structure', position: vec3(-6, 0, 2), size: vec3(0.6, DECK_TOP - 0.3, 1.4) },
    { kind: 'box', name: 'bridge east pier', material: 'structure', position: vec3(6, 0, 2), size: vec3(0.6, DECK_TOP - 0.3, 1.4) },
  ],
  decals: [
    { text: 'Stairs', caption: '12 steps, 0.25 m rise, 0.5 m run', position: vec3(-18, 0, -9.3), surface: 'floor', height: 0.6 },
    { text: 'Ramp', caption: '3 m rise over 7 m, 23°', position: vec3(18, 0, -10.3), surface: 'floor', height: 0.6 },
    { text: 'Jump 4.0 m', caption: 'to the corridor roof', position: vec3(-18, DECK_TOP, 4.8), surface: 'floor', height: 0.5 },
  ],
};
