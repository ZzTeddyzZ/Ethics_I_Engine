/** AI laboratory geometry: x -30 to 30, z 100 to 152. */
import { vec3, type DecalDefinition } from '../../../engine';
import { block, type LevelSection } from '../laboratory/section';

const floorText = (text: string, x: number, z: number, caption?: string, height = 0.6): DecalDefinition => ({
  text,
  caption,
  position: vec3(x, 0, z),
  surface: 'floor',
  height,
});

const crate = (x: number, z: number, height = 1.2, width = 2) =>
  block('cover block', 'aiStructure', [x - width / 2, x + width / 2], [0, height], [z - 1, z + 1]);

export const aiHall: LevelSection = {
  pieces: [
    block('ai corridor floor', 'aiFloor', [-3, 3], [-1, 0], [90, 100]),
    block('ai corridor west', 'corridor', [-3.5, -3], [0, 4], [91, 99]),
    block('ai corridor east', 'corridor', [3, 3.5], [0, 4], [91, 99]),
    block('ai corridor beam', 'aiTrim', [-3.5, 3.5], [4, 4.4], [94, 96]),

    block('ai floor', 'aiFloor', [-30, 30], [-1, 0], [100, 152]),
    block('ai south wall', 'wall', [-31, -3], [0, 5], [99, 100]),
    block('ai south wall', 'wall', [3, 31], [0, 5], [99, 100]),
    block('ai door lintel', 'aiTrim', [-3, 3], [3.6, 5], [99, 100]),
    block('ai west wall', 'wall', [-31, -30], [0, 5], [100, 152]),
    block('ai east wall', 'wall', [30, 31], [0, 5], [100, 152]),
    block('ai north wall', 'wall', [-31, -3], [0, 5], [152, 153]),
    block('ai north wall', 'wall', [3, 31], [0, 5], [152, 153]),
    block('ai north lintel', 'aiTrim', [-3, 3], [3.6, 5], [152, 153]),

    // Screens the doorway so that entering is not instantly seen.
    block('entry screen', 'aiTrim', [-7, 7], [0, 3], [107, 107.6]),

    // West: corridors and corners for line of sight.
    block('maze east wall', 'corridor', [-12, -11.4], [0, 3], [110, 122]),
    block('maze east wall', 'corridor', [-12, -11.4], [0, 3], [126, 140]),
    block('maze first wall', 'corridor', [-25, -12], [0, 3], [118, 118.6]),
    block('maze second wall', 'corridor', [-30, -17], [0, 3], [126, 126.6]),
    block('maze third wall', 'corridor', [-25, -12], [0, 3], [134, 134.6]),

    // Centre: cover and pillars with several ways through.
    crate(-5, 120),
    crate(4, 126, 1.2, 3),
    crate(-3, 134, 2.4),
    crate(6, 138),
    { kind: 'prism', name: 'ai pillar', material: 'wall', position: vec3(3, 0, 116), sides: 8, height: 4, radius: 0.8 },
    { kind: 'prism', name: 'ai pillar', material: 'wall', position: vec3(-6, 0, 128), sides: 8, height: 4, radius: 0.8 },
    block('dividing wall', 'aiStructure', [9, 9.6], [0, 3], [118, 134]),

    // East: open ground, with one block to hide behind.
    crate(20, 130, 2.4, 3),

    // North: a raised deck reached by a ramp.
    block('sentry deck', 'aiStructure', [-8, 8], [0, 1.5], [145, 152]),
    { kind: 'ramp', name: 'sentry deck ramp', material: 'traversal', position: vec3(11, 0, 148.5), size: vec3(4, 1.5, 6), yaw: -90 },
  ],
  decals: [
    floorText('AI laboratory', 0, 104, 'F6 shows senses, F7 the navigation grid', 0.55),
    floorText('Corners', -20, 112, 'break line of sight'),
    floorText('Open ground', 20, 112, 'detection distance'),
    floorText('Sentry', 0, 142.5, 'holds its post', 0.45),
  ],
};

/** Area covered by the navigation grid. */
export const AI_NAV_BOUNDS = { min: vec3(-30, -0.5, 100), max: vec3(30, 2.4, 152) };
