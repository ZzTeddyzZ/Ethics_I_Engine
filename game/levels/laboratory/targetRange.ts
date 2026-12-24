import { vec3, type LevelProp } from '../../../engine';
import type { LevelSection } from './section';

const FIRING_LINE = 12;
const LANES = [12, 17, 22];
const DISTANCES = [5, 10, 15];

/**
 * Props are entities, so later weapon and physics work can find them by tag.
 * In this release they are static and do not react to anything.
 */
const targets = DISTANCES.flatMap((distance, row) =>
  LANES.map((x, lane): LevelProp => ({
    kind: 'box',
    name: `target ${distance} m, lane ${lane + 1}`,
    material: 'target',
    position: vec3(x + (row - 1) * 1.2, 0.35, FIRING_LINE + distance),
    size: vec3(1.2, 1.2, 0.12),
    tags: ['target'],
  })),
);

const crate = (name: string, x: number, y: number, z: number, yaw = 0): LevelProp => ({
  kind: 'box',
  name,
  material: 'crate',
  position: vec3(x, y, z),
  size: vec3(1, 1, 1),
  yaw,
  tags: ['physics-candidate'],
});

const barrel = (name: string, x: number, z: number): LevelProp => ({
  kind: 'prism',
  name,
  material: 'structure',
  position: vec3(x, 0, z),
  sides: 10,
  height: 1.05,
  radius: 0.36,
  tags: ['physics-candidate'],
});

export const targetRange: LevelSection = {
  pieces: [
    { kind: 'box', name: 'firing line counter', material: 'corridor', position: vec3(17, 0, FIRING_LINE - 0.25), size: vec3(15, 0.95, 0.5) },
    ...targets.map((target) => ({
      kind: 'box' as const,
      name: `${target.name} stand`,
      material: 'corridor',
      position: vec3(target.position.x, 0, target.position.z),
      size: vec3(0.5, 0.35, 0.3),
    })),
  ],
  props: [
    ...targets,
    crate('crate 1', 27, 0, 14.5, 8),
    crate('crate 2', 27.1, 0, 15.8, -4),
    crate('crate 3', 27, 1, 15.1, 20),
    barrel('barrel 1', 7.6, 15),
    barrel('barrel 2', 8.5, 15.5),
    barrel('barrel 3', 7.8, 16),
  ],
  decals: [
    { text: 'Target range', caption: 'Static targets for future weapon work', position: vec3(17, 0, FIRING_LINE - 2.2), surface: 'floor', height: 0.6 },
    ...DISTANCES.map((distance) => ({
      text: `${distance} m`,
      position: vec3(9.6, 0, FIRING_LINE + distance),
      surface: 'floor' as const,
      height: 0.5,
    })),
  ],
};
