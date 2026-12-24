/**
 * Physics laboratory, east annex: x 41..85, z 160..230. Chamber G repeats the
 * situations that once trapped the player against boxes. Chamber H holds the
 * turning and travelling platforms, which game/systems/PhysicsLab.ts builds.
 */
import { vec3, type DecalDefinition, type LevelPiece, type LevelProp } from '../../../engine';
import { block, type LevelSection } from '../laboratory/section';

/** A loose box, given its size in metres, mass in kg and position on the floor. */
const loose = (name: string, [x, y, z]: readonly [number, number, number], mass: number, atX: number, atZ: number, yaw = 0): LevelProp => ({
  kind: 'box',
  name: `${name}, ${mass} kg`,
  material: 'crateWood',
  position: vec3(atX, 0, atZ),
  size: vec3(x, y, z),
  yaw,
  tags: ['chamber:boxes', 'pushable'],
  physics: { motion: 'dynamic', mass, material: 'wood' },
});

/** Floor text read by someone walking east, away from the doorway. */
const eastward = (text: string, x: number, z: number, caption?: string, height = 0.5): DecalDefinition => ({
  text,
  caption,
  position: vec3(x, 0, z),
  surface: 'floor',
  yaw: 90,
  height,
});

const northward = (text: string, x: number, z: number, caption?: string, height = 0.4): DecalDefinition => ({
  text,
  caption,
  position: vec3(x, 0, z),
  surface: 'floor',
  height,
});

const pieces: LevelPiece[] = [
  block('physics annex floor', 'physicsFloor', [41, 85], [-1, 0], [160, 230]),
  block('physics annex south wall', 'wall', [41, 86], [0, 5], [159, 160]),
  block('physics annex north wall', 'wall', [41, 86], [0, 5], [230, 231]),
  block('physics annex east wall', 'wall', [85, 86], [0, 5], [160, 230]),
  block('annex curb', 'physicsCurb', [41, 85], [0, 0.4], [197, 197.5]),
  // A passage 1.6 m wide with a box inside it.
  block('passage wall', 'physicsStructure', [73, 73.5], [0, 2.2], [165, 175]),
  block('passage wall', 'physicsStructure', [75.1, 75.6], [0, 2.2], [165, 175]),
];

const props: LevelProp[] = [
  loose('cube', [1, 1, 1], 12, 46, 172),
  loose('long box', [2, 1, 0.6], 25, 50, 172),
  loose('tall box', [1.2, 1.5, 0.8], 60, 54, 172, 20),
  loose('small box', [0.6, 0.6, 0.6], 4, 58, 172, 45),
  loose('row left', [1, 1, 1], 12, 64, 170),
  loose('row right', [1, 1, 1], 12, 65.02, 170),
  loose('row back', [1, 1, 1], 12, 64.5, 171.02),
  loose('wall box', [1, 1, 1], 12, 64, 160.56),
  loose('corner box', [1.4, 1, 0.8], 18, 84.25, 160.45),
  loose('passage box', [0.9, 1, 0.9], 12, 74.3, 169, 15),
  loose('diagonal one', [1, 1, 1], 12, 80, 170, 45),
  loose('diagonal two', [1, 1, 1], 12, 81.5, 171.2, 45),
];

const decals: DecalDefinition[] = [
  eastward('G: boxes', 44, 184.5, 'push from any side, at any speed'),
  eastward('H: platforms', 44, 190, 'over the curb: turntables and shuttles'),
  northward('Sizes and masses', 52, 168.6, '4 to 60 kg'),
  northward('Touching row', 64.5, 167.6),
  northward('Against a wall', 64, 163.4),
  northward('Passage 1.6 m', 74.3, 163.6),
  northward('In a corner', 82, 163.4),
  northward('Turned 45°', 80.7, 167.6),
  northward('0.6 rad/s', 47, 199.4, 'clockwise'),
  northward('1.2 rad/s', 55, 199.4, 'counterclockwise'),
  northward('2.5 rad/s', 63, 199.4, 'clockwise'),
  northward('Start and stop', 72, 199.4, 'stand on the pad'),
  northward('1.5 m/s', 43.6, 213, undefined, 0.5),
  northward('3 m/s', 43.6, 218, undefined, 0.5),
  northward('5 m/s', 43.6, 223, undefined, 0.5),
];

export const physicsAnnex: LevelSection = { pieces, props, decals };
