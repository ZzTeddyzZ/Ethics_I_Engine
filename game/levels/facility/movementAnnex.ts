/** Movement laboratory, west annex: x -91 to -31. Entered through the old west wall. */
import { vec3, type DecalDefinition, type LevelPiece } from '../../../engine';
import { block, type LevelSection } from '../laboratory/section';

/** Floor text read by someone facing west, the direction of travel in the annex. */
const westward = (text: string, x: number, z: number, caption?: string, y = 0, height = 0.5): DecalDefinition => ({
  text,
  caption,
  position: vec3(x, y, z),
  surface: 'floor',
  yaw: -90,
  height,
});

const shell: LevelPiece[] = [
  block('annex floor', 'annexFloor', [-91, -31], [-1, 0], [-30, 30]),
  block('annex west wall', 'wall', [-92, -91], [0, 5], [-30, 30]),
  block('annex south wall', 'wall', [-92, -31], [0, 5], [-31, -30]),
  block('annex north wall', 'wall', [-92, -31], [0, 5], [30, 31]),
];

const sprintLane: LevelSection = {
  pieces: [block('sprint lane divider', 'annexStructure', [-86, -40], [0, 0.6], [-23, -22.6])],
  decals: [
    westward('Sprint lane', -36, -26, 'walk 7, sprint 10 m/s', 0, 0.7),
    ...[0, 8, 16, 24, 32, 40].map((d) => westward(`${d} m`, -42 - d, -26)),
    westward('Release', -86, -26, 'measure stopping distance'),
  ],
};

/** Stairs up, a downhill slide, a ramp jump and a slide under a beam. */
const momentumTrack: LevelSection = {
  pieces: [
    { kind: 'stairs', name: 'momentum stairs', material: 'traversal', position: vec3(-35, 0, -16.5), size: vec3(5, 3, 6), steps: 12, yaw: -90 },
    block('momentum platform', 'annexStructure', [-44, -38], [0, 3], [-19, -14]),
    { kind: 'ramp', name: 'downhill ramp', material: 'traversal', position: vec3(-48, 0, -16.5), size: vec3(5, 3, 8), yaw: 90 },
    { kind: 'ramp', name: 'jump ramp', material: 'traversal', position: vec3(-66, 0, -16.5), size: vec3(5, 1.2, 4), yaw: -90 },
    block('beam post', 'annexStructure', [-84, -80], [0, 1.2], [-19.5, -19]),
    block('beam post', 'annexStructure', [-84, -80], [0, 1.2], [-14, -13.5]),
    block('slide beam', 'hazard', [-84, -80], [1.2, 1.6], [-19.5, -13.5]),
  ],
  decals: [
    westward('Momentum', -41, -16.5, 'slide down the ramp', 3),
    westward('Ramp jump', -60, -16.5),
    westward('1.2 m', -77.5, -16.5, 'slide or crouch'),
  ],
};

/** Raised blocks separated by widening gaps. Fall in and walk back to the stairs. */
const GAPS = [3, 4, 5, 6, 7];
const gapRow = (): LevelSection => {
  const pieces: LevelPiece[] = [
    { kind: 'stairs', name: 'gap row stairs', material: 'traversal', position: vec3(-35.5, 0, -1), size: vec3(3, 1.5, 3), steps: 6, yaw: -90 },
    block('gap platform 0', 'annexStructure', [-41, -37], [0, 1.5], [-2.5, 0.5]),
  ];
  const decals: DecalDefinition[] = [];
  let edge = -41;
  GAPS.forEach((gap, i) => {
    decals.push(westward(`${gap} m`, edge + 1.4, -1, gap > 5 ? 'sprint' : 'gap', 1.5, 0.42));
    const near = edge - gap;
    pieces.push(block(`gap platform ${i + 1}`, 'annexStructure', [near - 4, near], [0, 1.5], [-2.5, 0.5]));
    edge = near - 4;
  });
  return { pieces, decals };
};

/** Three lanes roofed for 3, 6 and 9 m at 1.2 m: longer roofs need faster slides. */
export const SLIDE_TUNNELS = [3, 6, 9];
const slideLanes: LevelSection = {
  pieces: [
    ...[3, 7, 11, 15].map((z) => block('slide lane wall', 'annexStructure', [-60, -46], [0, 1.2], [z, z + 1])),
    ...SLIDE_TUNNELS.map((length, i) =>
      block(`${length} m slide roof`, 'hazard', [-50 - length, -50], [1.2, 1.5], [3 + i * 4, 8 + i * 4]),
    ),
  ],
  decals: SLIDE_TUNNELS.map((length, i) =>
    westward(`Slide ${length} m`, -41, 5.5 + i * 4, '1.2 m clearance'),
  ),
};

/** Gates walked northward, each lower than the last. */
export const GATE_CLEARANCES = [1.9, 1.5, 1.2, 1.0];
const gates: LevelSection = {
  pieces: GATE_CLEARANCES.flatMap((clearance, i) => {
    const x = -37 - i * 5;
    return [
      block(`${clearance} m gate post`, 'annexStructure', [x - 1.5, x - 1], [0, clearance], [21, 23]),
      block(`${clearance} m gate post`, 'annexStructure', [x + 1, x + 1.5], [0, clearance], [21, 23]),
      block(`${clearance} m gate lintel`, 'hazard', [x - 1.5, x + 1.5], [clearance, clearance + 0.4], [21, 23]),
    ];
  }),
  decals: GATE_CLEARANCES.map((clearance, i) => ({
    text: `${clearance.toFixed(1)} m`,
    caption: clearance >= 1.8 ? 'walk' : clearance > 1.1 ? 'crouch' : 'too low',
    position: vec3(-37 - i * 5, 0, 19.5),
    surface: 'floor' as const,
    height: 0.45,
  })),
};

/** An S-shaped passage 1.3 m high. Roof slots are too narrow to stand in. */
const crouchCorridor: LevelSection = {
  pieces: [
    block('crouch south wall', 'corridor', [-80, -62], [0, 1.3], [18, 18.5]),
    block('crouch north wall', 'corridor', [-80, -62], [0, 1.3], [28, 28.5]),
    block('crouch first divider', 'corridor', [-77.5, -62], [0, 1.3], [21, 21.5]),
    block('crouch second divider', 'corridor', [-80, -64.5], [0, 1.3], [24.5, 25]),
    block('crouch west wall', 'corridor', [-80.5, -80], [0, 1.3], [18, 25]),
    block('crouch east wall', 'corridor', [-62, -61.5], [0, 1.3], [21, 28.5]),
    ...[0, 1, 2, 3].map((i) =>
      block(`crouch roof ${i + 1}`, 'wall', [-80 + i * 4.5, -76 + i * 4.5], [1.3, 1.6], [18, 28.5]),
    ),
  ],
  decals: [westward('Crouch corridor', -59, 19.75, '1.3 m high', 0, 0.4)],
};

/** One-metre tiers, each a standing jump above the last. */
const tiers: LevelSection = {
  pieces: [1, 2, 3].map((height) =>
    block(`${height} m tier`, 'annexStructure', [-90, -83], [0, height], [19 + (height - 1) * 3.3, 19 + height * 3.3]),
  ),
  decals: [1, 2, 3].map((height) =>
    westward(`${height} m`, -84, 20.65 + (height - 1) * 3.3, undefined, height),
  ),
};

/** A launch ramp toward offset blocks that need steering in the air. */
const airControl: LevelSection = {
  pieces: [
    { kind: 'ramp', name: 'air control ramp', material: 'traversal', position: vec3(-66.5, 0, 10), size: vec3(3, 1.2, 5), yaw: -90 },
    block('air block 1', 'annexStructure', [-76, -73], [0, 1.2], [5.5, 8.5]),
    block('air block 2', 'annexStructure', [-82, -79], [0, 1.2], [11, 14]),
    block('air block 3', 'annexStructure', [-89, -86], [0, 1.2], [5.5, 8.5]),
  ],
  decals: [westward('Air control', -62.5, 10, 'steer between blocks', 0, 0.45)],
};

const parts = [sprintLane, momentumTrack, gapRow(), slideLanes, gates, crouchCorridor, tiers, airControl];

export const movementAnnex: LevelSection = {
  pieces: [...shell, ...parts.flatMap((part) => part.pieces ?? [])],
  decals: parts.flatMap((part) => part.decals ?? []),
};
