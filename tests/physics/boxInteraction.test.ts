/**
 * The original fault: pushing a box from an unlucky angle could lock the player
 * and the box together for good. Before the repair, 53 of these 436 walking
 * approaches ended that way, with overlaps up to 0.96 m. See docs/PHYSICS_REFINEMENT.md.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { IDLE_COMMAND, type MoveCommand } from '../../engine/player/MovementMode';
import { ARRANGEMENTS, BoxLab, TICK, sweep, type Gait } from './boxLab';

const ANGLES = Array.from({ length: 12 }, (_, i) => i * 30 + 7);
const OFFSETS = [-0.7, -0.35, 0, 0.35, 0.7];
let lab: BoxLab;
beforeAll(async () => {
  lab = await BoxLab.create();
});
afterAll(() => lab.dispose());

describe.each(ARRANGEMENTS)('box interaction: $name', (arrangement) => {
  it.each<Gait>(['walk', 'sprint', 'crouch'])('never traps the player (%s)', (gait) => {
    const summary = sweep(lab, arrangement, ANGLES, OFFSETS, [gait]);
    if (process.env.BOX_REPORT) {
      console.log('BOX', arrangement.name.padEnd(18), gait.padEnd(7), JSON.stringify(summary, (_, v) => (typeof v === 'number' ? +v.toFixed(3) : v)));
    }
    expect(summary.runs).toBeGreaterThan(30);
    expect(summary.stuck, 'runs that ended stuck').toBe(0);
    expect(summary.cannotRetreat, 'runs that could not walk back').toBe(0);
    expect(summary.frozenRuns, 'runs that froze').toBe(0);
    expect(summary.deepest, 'deepest overlap in metres').toBeLessThan(0.1);
    expect(summary.fastestBox, 'fastest box in m/s').toBeLessThan(7);
    expect(summary.largestStep, 'largest sideways step in one tick').toBeLessThan(0.17);
    expect(summary.largestRise, 'largest climb in one tick').toBeLessThan(0.48);
  }, 60000);
});

describe('boxes that move into the player', () => {
  it.each([4, 12, 60])('stops a %d kg box thrown at the player without trapping or launching them', (mass) => {
    lab.clear();
    const id = lab.box({ size: [1, 1, 1], mass, at: [0.3, -6], yaw: 30 });
    lab.controller.teleport({ x: 0, y: 0, z: 0 });
    lab.command = { ...IDLE_COMMAND };
    lab.physics.setVelocity(id, { x: 0, y: 1.5, z: 12 }, { x: 1, y: 3, z: 0 });
    let deepest = 0;
    let furthest = 0;
    for (let i = 0; i < 240; i++) {
      lab.tick();
      deepest = Math.max(deepest, lab.overlap());
      const { x, z } = lab.controller.motion.position;
      furthest = Math.max(furthest, Math.hypot(x, z));
    }
    expect(deepest).toBeLessThan(0.05);
    expect(furthest).toBeLessThan(0.6);
  });

  it.each([1, 2, 3, 4, 5, 6])('survives random play in a cluttered pen (seed %d)', (seed) => {
    let state = seed * 7919;
    const next = () => (state = (state * 1664525 + 1013904223) >>> 0) / 2 ** 32;
    lab.build({
      name: 'pen',
      boxes: Array.from({ length: 9 }, (_, i) => ({
        size: [0.6 + next(), 0.6 + next() * 0.9, 0.6 + next()] as const,
        mass: 4 + next() * 50,
        at: [((i % 3) - 1) * 2.4, (Math.floor(i / 3) - 1) * 2.4 + 0.2] as const,
        yaw: next() * 90,
      })),
      walls: [[-5, 5, 4.5, 5], [-5, 5, -5, -4.5], [4.5, 5, -5, 5], [-5, -4.5, -5, 5]],
    });
    lab.controller.teleport({ x: 1.2, y: 0, z: -3.6 });
    const travel = (seconds: number, command: Partial<MoveCommand>): number => {
      const from = { ...lab.controller.motion.position };
      for (let t = 0; t < Math.round(seconds / TICK); t++) {
        lab.command = { ...IDLE_COMMAND, ...command, jumpPressed: t === 0 && !!command.jumpPressed, crouchPressed: t === 0 && !!command.crouchHeld };
        lab.tick();
        const overlap = lab.overlap();
        streak = overlap > 0 ? streak + 1 : 0;
        longest = Math.max(longest, streak);
      }
      const { x, z } = lab.controller.motion.position;
      return Math.hypot(x - from.x, z - from.z);
    };
    let streak = 0;
    let longest = 0;
    for (let block = 0; block < 10; block++) {
      for (let i = 0; i < 12; i++) {
        travel(0.3, {
          forward: next() < 0.85 ? 1 : -1, right: Math.round(next() * 2 - 1), yaw: next() * Math.PI * 2,
          sprintHeld: next() < 0.5, crouchHeld: next() < 0.3, jumpPressed: next() < 0.25,
        });
      }
      const best = Math.max(...Array.from({ length: 8 }, (_, i) => travel(0.35, { forward: 1, yaw: (i * Math.PI) / 4 })));
      expect(best, `seed ${seed}, block ${block}: could not get away`).toBeGreaterThan(0.4);
      const { x, y, z } = lab.controller.motion.position;
      expect(Math.max(Math.abs(x), Math.abs(z)), 'left the pen').toBeLessThan(4.5);
      expect(y).toBeGreaterThan(-0.02);
    }
    expect(longest * TICK, 'longest overlap in seconds').toBeLessThan(0.25);
  }, 60000);
});
