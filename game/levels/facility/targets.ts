/** Destructible targets. They are spawned by game/systems/TargetSystem.ts. */
import { vec3, type LevelProp, type ReadonlyVec3 } from '../../../engine';
import { FIRING_LINE, RANGE_DISTANCES } from './weaponsHall';

export interface TargetDefinition {
  prop: LevelProp;
  health: number;
  /** Moving targets travel between their start and each of these points. */
  path?: { points: readonly ReadonlyVec3[]; speed: number };
  respawnSeconds: number;
}

const board = (name: string, x: number, y: number, z: number, size = 1.2): LevelProp => ({
  kind: 'box',
  name,
  material: 'target',
  position: vec3(x, y, z),
  size: vec3(size, size, 0.2),
  tags: ['target'],
});

const dummy = (name: string, x: number, z: number): LevelProp => ({
  kind: 'prism',
  name,
  material: 'crate',
  position: vec3(x, 0, z),
  sides: 8,
  height: 1.7,
  radius: 0.35,
  tags: ['target', 'melee-dummy'],
});

const target = (prop: LevelProp, health: number, path?: TargetDefinition['path']): TargetDefinition => ({
  prop,
  health,
  path,
  respawnSeconds: 3,
});

/** Lanes with 50, 100 and 200 health at every marked distance. */
const range = RANGE_DISTANCES.flatMap((distance) =>
  [50, 100, 200].map((health, lane) =>
    target(
      board(`target ${distance} m, ${health} HP`, 11 + lane * 5 + (distance % 10 === 0 ? 1.4 : 0), 0.5, FIRING_LINE + distance),
      health,
    ),
  ),
);

export const TARGETS: readonly TargetDefinition[] = [
  ...range,
  target(board('moving target 15 m', 9, 1.9, FIRING_LINE + 15, 1), 100, { points: [vec3(27, 1.9, FIRING_LINE + 15)], speed: 3 }),
  target(board('moving target 28 m', 27, 2.2, FIRING_LINE + 28, 1), 100, { points: [vec3(9, 2.2, FIRING_LINE + 28)], speed: 6 }),

  target(board('barrier target', -21.5, 0.4, 76), 120),
  ...[-20, -18.8, -19.4].map((x, i) => target(board(`cluster target ${i + 1}`, x, 0.4, 83 + (i % 2), 0.9), 60)),
  target(board('far wall target', -26, 2.5, 89.5), 100),

  target(dummy('melee dummy, 60 HP', -24, 50), 60),
  target(dummy('melee dummy, 120 HP', -19, 50), 120),
  target(dummy('melee dummy, 240 HP', -14, 50), 240),
];
