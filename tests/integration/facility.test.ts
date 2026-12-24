import { describe, expect, it } from 'vitest';
import {
  BrushCollisionWorld,
  EntityManager,
  FirstPersonController,
  IDLE_COMMAND,
  WorldSystem,
  degToRad,
  horizontalLength,
  validateLevel,
  vec3,
} from '../../engine';
import { facility } from '../../game/levels/facility';
import { run } from '../movement/helpers';

const collision = new BrushCollisionWorld();
new WorldSystem(collision, new EntityManager()).loadLevel(facility);

function at(x: number, y: number, z: number, yaw = 0) {
  const controller = new FirstPersonController(collision);
  controller.teleport(vec3(x, y, z));
  run(controller, 0.1);
  return { controller, forward: { forward: 1, yaw: degToRad(yaw) } };
}

/** Walks straight at each waypoint in turn, failing if one cannot be reached. */
function walkRoute(controller: FirstPersonController, route: [x: number, z: number][], crouchHeld = false) {
  for (const [x, z] of route) {
    for (let tick = 0; ; tick++) {
      const dx = x - controller.motion.position.x;
      const dz = z - controller.motion.position.z;
      if (Math.hypot(dx, dz) < 0.5) break;
      expect(tick, `stuck on the way to ${x}, ${z}`).toBeLessThan(2400);
      run(controller, 1 / 120, { forward: 1, yaw: Math.atan2(dx, dz), crouchHeld });
    }
  }
}

describe('facility', () => {
  it('is a valid level', () => {
    expect(validateLevel(facility)).toEqual([]);
  });

  it('can be walked from the start through all three laboratories', () => {
    const { controller } = at(0, 0, -25);
    walkRoute(controller, [
      [2, -12], [2, 10], [0, 20], [0, 35], [0, 45], [2, 80], [0, 92], [0, 103], [9, 105], [9, 112],
    ]);
    expect(controller.motion.position.z).toBeGreaterThan(111);
  });

  it('can be walked into the movement annex', () => {
    const { controller } = at(0, 0, -25);
    walkRoute(controller, [[-10, -25], [-25, -12], [-29, -1], [-32.5, -1], [-32.5, -8]]);
  });

  it('spawns in every area on solid ground', () => {
    for (const spawn of facility.spawns) {
      const { controller } = at(spawn.position.x, spawn.position.y, spawn.position.z);
      run(controller, 0.3);
      expect(controller.motion.ground, spawn.id).not.toBeNull();
    }
  });

  it('honours the gate clearance labels', () => {
    const through = (x: number, crouch: boolean): boolean => {
      const { controller } = at(x, 0, 18);
      run(controller, 2.5, { forward: 1, crouchHeld: crouch });
      return controller.motion.position.z > 23.5;
    };
    expect([through(-37, false), through(-42, false), through(-42, true)]).toEqual([true, false, true]);
    expect([through(-47, true), through(-52, true)]).toEqual([true, false]);
  });

  it('can be crawled from one end of the crouch corridor to the other', () => {
    const { controller } = at(-60, 0, 19.75);
    walkRoute(controller, [[-79, 19.75], [-79, 23], [-63.2, 23], [-63.2, 26.5], [-82, 26.5]], true);
    expect(controller.motion.crouched).toBe(true);
  });

  it.each([
    [3, 1], [6, 2], [9, 3],
  ])('can slide under the %d m roof in lane %d', (length, lane) => {
    const { controller, forward } = at(-33, 0, 1.5 + lane * 4, -90);
    const sprint = { ...forward, sprintHeld: true };
    while (controller.motion.position.x > -49) run(controller, 1 / 120, sprint);
    controller.tick({ ...IDLE_COMMAND, ...sprint, crouchHeld: true, crouchPressed: true }, 1 / 120);
    run(controller, 2.5, { ...sprint, crouchHeld: true });
    expect(controller.motion.position.x).toBeLessThan(-50 - length);
  });

  it('has jump gaps that match their captions', () => {
    // Stand on the platform before each gap and jump at its far edge.
    const edges = [-41, -48, -56, -65, -75];
    const gaps = [3, 4, 5, 6, 7];
    const clears = (i: number, sprint: boolean): boolean => {
      const { controller, forward } = at(edges[i] + 3.5, 1.5, -1, -90);
      const command = { ...forward, sprintHeld: sprint };
      let guard = 0;
      while (controller.motion.position.x > edges[i] - 0.2 && guard++ < 600) run(controller, 1 / 120, command);
      controller.tick({ ...IDLE_COMMAND, ...command, jumpPressed: true, jumpHeld: true }, 1 / 120);
      run(controller, 0.75, command);
      return controller.motion.position.y > 1.4 && controller.motion.position.x < edges[i] - gaps[i];
    };
    // A 3.5 m run-up is short, so sprinting starts from walking pace at best.
    expect([0, 1, 2].map((i) => clears(i, false))).toEqual([true, true, true]);
    expect([clears(3, true), clears(4, true)]).toEqual([true, true]);
    expect(clears(4, false)).toBe(false);
  });

  it('lets a slide down the momentum ramp exceed sprint speed', () => {
    const { controller, forward } = at(-40.5, 3, -16.5, -90);
    const sprint = { ...forward, sprintHeld: true };
    while (controller.motion.position.x > -44) run(controller, 1 / 120, sprint);
    controller.tick({ ...IDLE_COMMAND, ...sprint, crouchHeld: true, crouchPressed: true }, 1 / 120);
    let fastest = 0;
    for (let i = 0; i < 120; i++) {
      run(controller, 1 / 120, { ...sprint, crouchHeld: true });
      fastest = Math.max(fastest, horizontalLength(controller.motion.velocity));
    }
    expect(fastest).toBeGreaterThan(11.5);
  });

  it('never lets a crouching, sliding, jumping player escape or become embedded', () => {
    for (const [seed, spawn] of [1, 2, 3, 4].map((s) => [s, facility.spawns[s + 2]] as const)) {
      let state = seed * 7919;
      const next = () => (state = (state * 1664525 + 1013904223) >>> 0) / 2 ** 32;
      const { controller } = at(spawn.position.x, spawn.position.y, spawn.position.z);
      for (let i = 0; i < 200; i++) {
        const crouch = next() < 0.35;
        run(controller, 0.2 + next() * 0.4, {
          forward: next() < 0.8 ? 1 : -1,
          right: Math.round(next() * 2 - 1),
          yaw: next() * Math.PI * 2,
          jumpPressed: next() < 0.3,
          sprintHeld: next() < 0.6,
          crouchHeld: crouch,
          crouchPressed: crouch,
        });
        const { position, halfExtents } = controller.motion;
        const center = vec3(position.x, position.y + halfExtents.y, position.z);
        const where = `seed ${seed}, move ${i}, at ${JSON.stringify(position)}`;
        expect(collision.computePushOut(center, halfExtents), where).toBeNull();
        expect(position.y, where).toBeGreaterThan(-0.01);
        expect(position.x > -92 && position.x < 31 && position.z > -31 && position.z < 153, where).toBe(true);
      }
    }
  });
});
