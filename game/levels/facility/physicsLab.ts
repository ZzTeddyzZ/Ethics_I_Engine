/**
 * Physics laboratory: x -40..40, z 160..230, entered from the north side of the
 * AI laboratory. Chambers: rigid bodies (A), friction (B), constraints (C), forces
 * (D), destruction (E) and the moving-platform course (F). Mechanisms that need
 * joints are built at run time by game/systems/PhysicsLab.ts.
 */
import { vec3, type DecalDefinition, type LevelPiece, type LevelProp } from '../../../engine';
import { block, type LevelSection } from '../laboratory/section';

const crate = (name: string, x: number, y: number, z: number, mass: number, tags: string[] = [], physicsMaterial = 'wood'): LevelProp => ({
  kind: 'box',
  name,
  material: 'crateWood',
  position: vec3(x, y, z),
  size: vec3(1, 1, 1),
  tags: ['chamber:rigid', ...tags],
  physics: { motion: 'dynamic', mass, material: physicsMaterial },
});

const ball = (name: string, x: number, y: number, z: number, radius: number, mass: number, material: string, physicsMaterial: string, tags: string[] = []): LevelProp => ({
  kind: 'sphere',
  name,
  material,
  position: vec3(x, y, z),
  radius,
  tags,
  physics: { motion: 'dynamic', mass, material: physicsMaterial },
});

const barrel = (name: string, x: number, z: number, tags: string[] = [], y = 0): LevelProp => ({
  kind: 'prism',
  name,
  material: 'steelBarrel',
  position: vec3(x, y, z),
  sides: 10,
  height: 1.05,
  radius: 0.36,
  tags,
  physics: { motion: 'dynamic', mass: 25, material: 'metal' },
});

const ramp = (name: string, x: number, material: string, physicsMaterial: string): LevelPiece => ({
  kind: 'ramp',
  name,
  material,
  physicsMaterial,
  // Centred on z = 165, so the ramp spans z 162..168 and rises toward +z.
  position: vec3(x, 0, 165),
  size: vec3(3, 2.4, 6),
});

const label = (text: string, x: number, z: number, caption?: string, height = 0.55): DecalDefinition => ({
  text,
  caption,
  position: vec3(x, 0, z),
  surface: 'floor',
  height,
});

const roomPieces: LevelPiece[] = [
  block('physics floor', 'physicsFloor', [-40, 40], [-1, 0], [160, 230]),
  block('physics west wall', 'wall', [-41, -40], [0, 5], [160, 231]),
  block('physics east wall', 'wall', [40, 41], [0, 5], [160, 179]),
  block('physics east wall', 'wall', [40, 41], [0, 5], [184, 231]),
  block('physics east lintel', 'hazard', [40, 41], [3.6, 5], [179, 184]),
  block('physics east threshold', 'physicsFloor', [40, 41], [-1, 0], [179, 184]),
  block('physics north wall', 'wall', [-41, -3], [0, 5], [230, 231]),
  block('physics north wall', 'wall', [3, 41], [0, 5], [230, 231]),
  block('physics north lintel', 'hazard', [-3, 3], [3.6, 5], [230, 231]),
  block('physics south wall', 'wall', [-41, -3], [0, 5], [159, 160]),
  block('physics south wall', 'wall', [3, 41], [0, 5], [159, 160]),
  block('physics south lintel', 'hazard', [-3, 3], [3.6, 5], [159, 160]),
  // Corridor from the AI laboratory.
  block('physics corridor floor', 'physicsFloor', [-3, 3], [-1, 0], [153, 160]),
  block('physics corridor west', 'wall', [-3.5, -3], [0, 4], [153, 160]),
  block('physics corridor east', 'wall', [3, 3.5], [0, 4], [153, 160]),
  // Low curbs separating the chambers.
  block('chamber curb', 'physicsCurb', [-11.5, -11], [0, 0.4], [160, 230]),
  block('chamber curb', 'physicsCurb', [11, 11.5], [0, 0.4], [160, 230]),
  block('chamber curb', 'physicsCurb', [-40, 40], [0, 0.4], [192, 192.5]),
  // A: rigid-body platforms, each a different height.
  block('drop platform 1', 'physicsStructure', [-40, -36], [0, 1], [174, 178]),
  block('drop platform 2', 'physicsStructure', [-36, -32], [0, 2], [180, 184]),
  block('drop platform 3', 'physicsStructure', [-28, -24], [0, 3], [182, 186]),
  // B: four ramps of one angle, four surfaces.
  { ...ramp('concrete ramp', -7, 'rampConcrete', 'concrete') },
  { ...ramp('metal ramp', -2.5, 'rampMetal', 'metal') },
  { ...ramp('wood ramp', 2.5, 'rampWood', 'wood') },
  { ...ramp('ice ramp', 7, 'rampIce', 'ice') },
  // Stops at the foot of the ramps, so that nothing rolls out through the doorway.
  block('ramp stop', 'physicsCurb', [-8.5, -1], [0, 0.3], [160.9, 161.2]),
  block('ramp stop', 'physicsCurb', [1, 8.5], [0, 0.3], [160.9, 161.2]),
  // D: a wedge for knockback and launch tests.
  { kind: 'ramp', name: 'launch wedge', material: 'physicsStructure', physicsMaterial: 'metal', position: vec3(-38, 0, 214), size: vec3(4, 2, 6) },
  // F: stairs and low obstacles for the course.
  { kind: 'stairs', name: 'course stairs', material: 'physicsStructure', physicsMaterial: 'concrete', position: vec3(36, 0, 196), size: vec3(3, 1.8, 6), steps: 6, yaw: 0 },
  block('course wall', 'physicsStructure', [16, 18], [0, 1.2], [222, 228]),
  block('course wall', 'physicsStructure', [22, 24], [0, 1.2], [222, 228]),
];

const props: LevelProp[] = [
  // A: a stack, a pair, barrels and two spheres dropped onto the platforms.
  crate('stack bottom', -30, 0, 170, 12),
  crate('stack middle', -30, 1, 170, 12),
  crate('stack top', -30, 2, 170, 12),
  crate('pair left', -26, 0, 176, 12),
  crate('pair right', -26, 0, 178, 12),
  barrel('barrel 1', -18, 166, ['chamber:rigid']),
  barrel('barrel 2', -18, 169, ['chamber:rigid']),
  barrel('barrel 3', -18, 172, ['chamber:rigid']),
  ball('rubber ball', -38, 1.5, 176, 0.4, 2, 'rubberBall', 'rubber', ['chamber:rigid']),
  ball('rubber ball high', -34, 3.0, 182, 0.4, 2, 'rubberBall', 'rubber', ['chamber:rigid']),
  ball('concrete boulder', -20, 0, 186, 0.8, 200, 'concreteBall', 'concrete', ['chamber:rigid']),
  // B: one object released on each ramp.
  crate('concrete slide crate', -7, 3.5, 166.5, 10, ['chamber:friction']),
  // Released above the ramp. At floor level it started inside the ramp and was forced through the floor.
  barrel('metal slide barrel', -2.5, 166.5, ['chamber:friction'], 3.5),
  ball('wood slide ball', 2.5, 3.5, 166.5, 0.4, 2, 'rubberBall', 'rubber', ['chamber:friction']),
  crate('ice slide crate', 7, 3.5, 166.5, 10, ['chamber:friction']),
  // D: masses compared under the same impulse, and targets for explosions.
  crate('light crate 5 kg', -37, 0, 198, 5, ['chamber:forces']),
  crate('mid crate 20 kg', -33, 0, 198, 20, ['chamber:forces']),
  crate('heavy crate 80 kg', -29, 0, 198, 80, ['chamber:forces']),
  crate('target 3 m', -17, 0, 212, 8, ['chamber:forces']),
  crate('target 6 m', -14, 0, 212, 8, ['chamber:forces']),
  crate('target 3 m west', -23, 0, 212, 8, ['chamber:forces']),
  // E: a wall of wooden crates, a concrete block, glass panels and an explosive barrel.
  ...[-8, -6, -4].flatMap((x) => [
    crate(`wood crate ${x}/200`, x, 0, 200, 15, ['chamber:destruction', 'destructible-wood']),
    crate(`wood crate ${x}/202`, x, 0, 202, 15, ['chamber:destruction', 'destructible-wood']),
  ]),
  {
    kind: 'box',
    name: 'concrete block',
    material: 'concrete',
    position: vec3(2, 0, 200),
    size: vec3(2, 2, 2),
    tags: ['chamber:destruction', 'destructible-concrete'],
    physics: { motion: 'static', material: 'concrete' },
  },
  {
    kind: 'box',
    name: 'glass panel 1',
    material: 'glass',
    position: vec3(6, 0, 206),
    size: vec3(2.4, 2.2, 0.1),
    tags: ['chamber:destruction', 'destructible-glass'],
    physics: { motion: 'static', material: 'glass' },
  },
  {
    kind: 'box',
    name: 'glass panel 2',
    material: 'glass',
    position: vec3(4, 0, 211),
    size: vec3(0.1, 2.2, 2.4),
    tags: ['chamber:destruction', 'destructible-glass'],
    physics: { motion: 'static', material: 'glass' },
  },
  {
    kind: 'prism',
    name: 'explosive barrel',
    material: 'explosive',
    position: vec3(-2, 0, 214),
    sides: 10,
    height: 1.05,
    radius: 0.36,
    tags: ['chamber:destruction', 'explosive'],
    physics: { motion: 'dynamic', mass: 30, material: 'metal' },
  },
  // F: pushable boxes beside the bridge, and a trigger-activated elevator.
  crate('push box 1', 20, 0, 222, 15, ['chamber:course', 'pushable']),
  crate('push box 2', 21.2, 0, 222, 15, ['chamber:course', 'pushable']),
  crate('push box 3', 36, 0, 220, 15, ['chamber:course', 'pushable']),
];

const decals: DecalDefinition[] = [
  label('Physics laboratory', 0, 228.5, 'A rigid bodies, B friction, C constraints', 0.6),
  label('A: rigid bodies', -26, 160.6, 'stack, pair, barrels, drops'),
  label('B: friction', 0, 160.6, 'concrete, metal, wood, ice'),
  label('C: constraints', 26, 160.6, 'doors, pendulum, rail, rotor'),
  label('D: forces', -26, 193.6, 'mass 5, 20, 80 kg; targets 3 m, 6 m'),
  label('E: destruction', 0, 193.6, 'wood, concrete, glass, explosive'),
  label('F: course', 26, 193.6, 'elevator, bridge, push boxes'),
  label('Concrete 21.8°', -7, 160.6, 'mu 0.7', 0.4),
  label('Metal 21.8°', -2.5, 160.6, 'mu 0.35', 0.4),
  label('Wood 21.8°', 2.5, 160.6, 'mu 0.5', 0.4),
  label('Ice 21.8°', 7, 160.6, 'mu 0.03', 0.4),
];

/** The laboratory's static geometry and dynamic props. */
export const physicsLab: LevelSection = {
  pieces: [...roomPieces],
  props,
  decals,
};
