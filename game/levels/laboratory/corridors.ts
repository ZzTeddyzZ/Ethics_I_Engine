import { vec3, type LevelPiece } from '../../../engine';
import type { LevelSection } from './section';

const HEIGHT = 3;
const THICKNESS = 0.5;

/** Wall given by its extents on the ground plane. */
const wall = (name: string, x: [number, number], z: [number, number]): LevelPiece => ({
  kind: 'box',
  name: `corridor ${name}`,
  material: 'corridor',
  position: vec3((x[0] + x[1]) / 2, 0, (z[0] + z[1]) / 2),
  size: vec3(x[1] - x[0], HEIGHT, z[1] - z[0]),
});

const roof = (index: number, x: [number, number]): LevelPiece => ({
  kind: 'box',
  name: `corridor roof ${index}`,
  material: 'wall',
  position: vec3((x[0] + x[1]) / 2, HEIGHT, 14.75),
  size: vec3(x[1] - x[0], 0.3, 9.5),
});

/** An S-shaped passage of three 2.5 m corridors, lit through gaps in the roof. */
export const corridors: LevelSection = {
  pieces: [
    wall('south wall', [-26, -6], [10, 10 + THICKNESS]),
    wall('west wall', [-26, -25.5], [10.5, 19.5]),
    wall('east wall', [-6.5, -6], [13, 19]),
    wall('first divider', [-23, -6.5], [13, 13.5]),
    wall('second divider', [-25.5, -9], [16, 16.5]),
    wall('north wall', [-23, -6], [19, 19.5]),
    roof(1, [-26, -20.5]),
    roof(2, [-19, -13.5]),
    roof(3, [-12, -6]),
  ],
  decals: [
    { text: 'Corridors', caption: '2.5 m wide, 3 m high', position: vec3(-3.6, 0, 11.75), surface: 'floor', yaw: -90, height: 0.55 },
    { text: 'Exit', position: vec3(-25.5, 1.8, 17.75), surface: 'wall', yaw: -90, height: 0.4 },
  ],
};
