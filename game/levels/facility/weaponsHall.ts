/** Weapons laboratory geometry: x -30 to 30, z 40 to 90. Targets live in targets.ts. */
import { vec3, type DecalDefinition } from '../../../engine';
import { block, type LevelSection } from '../laboratory/section';

/** The z coordinate of the range firing line; target distances are measured from it. */
export const FIRING_LINE = 46;
export const RANGE_DISTANCES = [5, 10, 20, 35];

const floorText = (text: string, x: number, z: number, caption?: string, height = 0.6): DecalDefinition => ({
  text,
  caption,
  position: vec3(x, 0, z),
  surface: 'floor',
  height,
});

export const weaponsHall: LevelSection = {
  pieces: [
    // Corridor from the movement laboratory.
    block('armoury corridor floor', 'weaponsFloor', [-3, 3], [-1, 0], [31, 40]),
    block('armoury corridor west', 'corridor', [-3.5, -3], [0, 4], [31, 39]),
    block('armoury corridor east', 'corridor', [3, 3.5], [0, 4], [31, 39]),
    block('armoury corridor beam', 'weaponsTrim', [-3.5, 3.5], [4, 4.4], [34, 36]),

    block('weapons floor', 'weaponsFloor', [-30, 30], [-1, 0], [40, 90]),
    block('weapons south wall', 'wall', [-31, -3], [0, 5], [39, 40]),
    block('weapons south wall', 'wall', [3, 31], [0, 5], [39, 40]),
    block('weapons door lintel', 'weaponsTrim', [-3, 3], [3.6, 5], [39, 40]),
    block('weapons west wall', 'wall', [-31, -30], [0, 5], [40, 90]),
    block('weapons east wall', 'wall', [30, 31], [0, 5], [40, 90]),
    block('weapons north wall', 'wall', [-31, -3], [0, 5], [90, 91]),
    block('weapons north wall', 'wall', [3, 31], [0, 5], [90, 91]),
    block('weapons exit lintel', 'weaponsTrim', [-3, 3], [3.6, 5], [90, 91]),

    // Shooting range on the east side.
    block('firing counter', 'weaponsTrim', [8, 29], [0, 0.95], [FIRING_LINE - 0.5, FIRING_LINE]),
    block('range divider', 'corridor', [6, 6.5], [0, 1.4], [FIRING_LINE, 88]),

    // Projectile area on the west side: a barrier to lob over and a splash bay.
    block('lob barrier', 'weaponsTrim', [-27, -16], [0, 2.4], [72, 72.6]),
    block('splash bay wall', 'corridor', [-14, -13.5], [0, 2], [70, 86]),
    { kind: 'ramp', name: 'firing ramp', material: 'traversal', position: vec3(-9, 0, 66), size: vec3(3, 1.5, 5), yaw: 0 },
    block('firing ledge', 'corridor', [-10.5, -7.5], [0, 1.5], [68.5, 72]),

    // Melee bay.
    block('melee bay rail', 'weaponsTrim', [-29, -9], [0, 0.4], [56, 56.4]),
  ],
  decals: [
    floorText('Weapons laboratory', 0, 43.5, '1 pistol, 2 launcher, 3 baton', 0.55),
    floorText('Range', 17.5, 43.5, 'distances from the counter'),
    ...RANGE_DISTANCES.map((distance) => floorText(`${distance} m`, 7.8, FIRING_LINE + distance, undefined, 0.5)),
    floorText('Melee', -19, 43.5, 'baton, or F from any weapon'),
    floorText('Projectiles', -19, 59.5, 'arc over the barrier, splash the cluster'),
    floorText('AI laboratory', 0, 86, 'enemies are live beyond this corridor', 0.45),
  ],
};
