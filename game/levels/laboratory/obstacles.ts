import { vec3, type DecalDefinition, type LevelPiece } from '../../../engine';
import type { LevelSection } from './section';

/**
 * Obstacles sized around the limits of the default movement settings: 0.45 m
 * steps, 1.1 m jumps, 46 degree slopes and a 0.8 x 1.8 m hull.
 */
const HEIGHTS = [
  { height: 0.25, caption: 'step', material: 'traversal' },
  { height: 0.45, caption: 'step limit', material: 'traversal' },
  { height: 0.6, caption: 'jump', material: 'structure' },
  { height: 1.0, caption: 'jump', material: 'structure' },
  { height: 1.5, caption: 'too high', material: 'wall' },
] as const;

const heightRow = {
  pieces: HEIGHTS.map(({ height, material }, i): LevelPiece => ({
    kind: 'box',
    name: `${height} m block`,
    material,
    position: vec3(8 + i * 3.4, 0, -14.5),
    size: vec3(2, height, 2),
  })),
  decals: HEIGHTS.map(({ height, caption }, i): DecalDefinition => ({
    text: `${height.toFixed(2)} m`,
    caption,
    position: vec3(8 + i * 3.4, 0, -16.2),
    surface: 'floor',
    height: 0.42,
  })),
};

const passage = (x: number, clearance: number, caption: string): LevelSection => ({
  pieces: [
    { kind: 'box', name: `${clearance} m passage post`, material: 'structure', position: vec3(x - 1.25, 0, -21.5), size: vec3(0.5, clearance, 2) },
    { kind: 'box', name: `${clearance} m passage post`, material: 'structure', position: vec3(x + 1.25, 0, -21.5), size: vec3(0.5, clearance, 2) },
    { kind: 'box', name: `${clearance} m passage lintel`, material: 'hazard', position: vec3(x, clearance, -21.5), size: vec3(3, 0.4, 2) },
  ],
  decals: [
    { text: `${clearance.toFixed(1)} m`, caption, position: vec3(x, 0, -23.5), surface: 'floor', height: 0.42 },
  ],
});

const low = passage(-10, 1.9, 'just clears the hull');
const crouch = passage(-15, 1.2, 'crouch');

export const obstacles: LevelSection = {
  pieces: [
    ...heightRow.pieces,
    ...low.pieces!,
    ...crouch.pieces!,

    // Gaps of 0.9 m and 1.2 m between solid blocks.
    { kind: 'box', name: 'gap block', material: 'wall', position: vec3(7, 0, -22), size: vec3(1.4, 2.2, 1.4) },
    { kind: 'box', name: 'gap block', material: 'wall', position: vec3(9.3, 0, -22), size: vec3(1.4, 2.2, 1.4) },
    { kind: 'box', name: 'gap block', material: 'wall', position: vec3(11.9, 0, -22), size: vec3(1.4, 2.2, 1.4) },

    // Geometry that is not aligned with the collision hull.
    { kind: 'box', name: 'rotated block', material: 'corridor', position: vec3(15.4, 0, -22), size: vec3(1.8, 1.2, 1.8), yaw: 30 },
    { kind: 'prism', name: 'octagonal column', material: 'wall', position: vec3(18.4, 0, -22), sides: 8, height: 3.2, radius: 0.6 },
    { kind: 'ramp', name: '40° slope', material: 'traversal', position: vec3(22, 0, -22), size: vec3(2.4, 2, 2.384) },
    { kind: 'ramp', name: '55° slope', material: 'wall', position: vec3(26, 0, -22), size: vec3(2.4, 2, 1.4) },

    // Rising jumps, each 0.9 m up across a 1.5 m gap.
    { kind: 'box', name: 'jump block 1', material: 'traversal', position: vec3(-10, 0, -14), size: vec3(3, 0.9, 3) },
    { kind: 'box', name: 'jump block 2', material: 'structure', position: vec3(-14.5, 0, -15), size: vec3(3, 1.8, 3) },
    { kind: 'box', name: 'jump block 3', material: 'structure', position: vec3(-19, 0, -14), size: vec3(3, 2.7, 3) },
  ],
  decals: [
    ...heightRow.decals,
    ...low.decals!,
    ...crouch.decals!,
    { text: '0.9 m', caption: 'gap', position: vec3(8.15, 0, -23.7), surface: 'floor', height: 0.36 },
    { text: '1.2 m', caption: 'gap', position: vec3(10.6, 0, -23.7), surface: 'floor', height: 0.36 },
    { text: '40°', caption: 'walkable', position: vec3(22, 0, -24.4), surface: 'floor', height: 0.42 },
    { text: '55°', caption: 'too steep', position: vec3(26, 0, -24.4), surface: 'floor', height: 0.42 },
  ],
};
