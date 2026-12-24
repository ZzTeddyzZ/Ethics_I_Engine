import { describe, expect, it } from 'vitest';
import { degToRad, horizontalLength, rampShape, transformShape, vec3 } from '../../engine/core';
import { resolveOverlap } from '../../engine/physics';
import { NoclipMode, WalkMode, type MovementMode } from '../../engine/player';
import { TICK, box, jump, onFloor, run } from './helpers';

const FORWARD = { forward: 1 };

describe('walking', () => {
  it('accelerates to the configured speed and holds it', () => {
    const { controller } = onFloor();
    run(controller, 0.05, FORWARD);
    const early = horizontalLength(controller.motion.velocity);
    expect(early).toBeGreaterThan(0.5);
    expect(early).toBeLessThan(6);
    run(controller, 1, FORWARD);
    expect(horizontalLength(controller.motion.velocity)).toBeCloseTo(7, 1);
  });

  it('comes to a complete stop within half a second', () => {
    const { controller } = onFloor();
    run(controller, 1, FORWARD);
    run(controller, 0.5);
    expect(horizontalLength(controller.motion.velocity)).toBe(0);
  });

  it('moves no faster diagonally', () => {
    const { controller } = onFloor();
    run(controller, 1.5, { forward: 1, right: 1 });
    expect(horizontalLength(controller.motion.velocity)).toBeLessThanOrEqual(7.01);
  });

  it('moves relative to the view', () => {
    const { controller } = onFloor();
    run(controller, 1, { forward: 1, yaw: degToRad(90) });
    expect(controller.motion.position.x).toBeGreaterThan(4);
    expect(Math.abs(controller.motion.position.z)).toBeLessThan(0.01);
  });
});

describe('jumping', () => {
  it.each([60, 120, 240])('reaches the configured height at %d ticks per second', (rate) => {
    const { controller } = onFloor();
    controller.tick({ forward: 0, right: 0, up: 0, jumpPressed: true, jumpHeld: true, yaw: 0, pitch: 0 }, 1 / rate);
    let peak = 0;
    for (let i = 0; i < rate; i++) {
      run(controller, 1 / rate, {}, 1 / rate);
      peak = Math.max(peak, controller.motion.position.y);
    }
    expect(peak).toBeCloseTo(1.1, 1);
    expect(controller.motion.ground).not.toBeNull();
  });

  it('reports landing with impact speed', () => {
    const { controller } = onFloor();
    expect(jump(controller).jumped).toBe(true);
    const landing = run(controller, 1).find(({ landedSpeed }) => landedSpeed !== null);
    expect(landing!.landedSpeed).toBeCloseTo(Math.sqrt(2 * 20 * 1.1), 0);
  });

  it('does not jump again in mid-air', () => {
    const { controller } = onFloor();
    jump(controller);
    run(controller, 0.3);
    expect(jump(controller).jumped).toBe(false);
  });

  it('remembers a jump pressed just before landing', () => {
    const { controller } = onFloor();
    jump(controller);
    while (controller.motion.velocity.y > -6 || controller.motion.position.y > 0.3) run(controller, TICK);
    expect(jump(controller).jumped).toBe(false);
    expect(run(controller, 0.1).some(({ jumped }) => jumped)).toBe(true);
  });

  it('allows a jump shortly after leaving a ledge, but not later', () => {
    for (const [delay, expected] of [[0.04, true], [0.2, false]] as const) {
      const { controller } = onFloor([box(vec3(0, 0, 0), vec3(4, 3, 4))]);
      controller.teleport(vec3(0, 3, 0));
      run(controller, 0.05);
      while (controller.motion.ground) run(controller, TICK, FORWARD);
      run(controller, delay, FORWARD);
      expect(jump(controller).jumped).toBe(expected);
    }
  });

  it('stops rising at a ceiling', () => {
    const { controller } = onFloor([box(vec3(0, 2, 0), vec3(10, 1, 10))]);
    jump(controller);
    const heights = Array.from({ length: 60 }, () => {
      run(controller, TICK);
      return controller.motion.position.y;
    });
    expect(Math.max(...heights)).toBeLessThanOrEqual(0.2);
  });
});

describe('level geometry', () => {
  it('stops at walls and slides along them', () => {
    const { controller } = onFloor([box(vec3(0, 0, 3), vec3(100, 4, 1))]);
    run(controller, 2, { forward: 1, yaw: degToRad(30) });
    expect(controller.motion.position.z).toBeLessThan(2.5 - 0.4);
    expect(controller.motion.position.z).toBeGreaterThan(2.05);
    expect(controller.motion.position.x).toBeGreaterThan(4);
  });

  it('settles in an inside corner without shaking', () => {
    const { controller } = onFloor([
      box(vec3(0, 0, 3), vec3(20, 4, 1)),
      box(vec3(3, 0, 0), vec3(1, 4, 20)),
    ]);
    const command = { forward: 1, yaw: degToRad(45) };
    run(controller, 2, command);
    const { x, z } = controller.motion.position;
    run(controller, 0.5, command);
    expect(controller.motion.position.x).toBeCloseTo(x, 3);
    expect(controller.motion.position.z).toBeCloseTo(z, 3);
  });

  it.each([
    [0.25, true],
    [0.45, true],
    [0.5, false],
  ])('handles a %d m ledge according to the step limit', (height, climbs) => {
    const { controller } = onFloor([box(vec3(0, 0, 5), vec3(6, height, 6))]);
    run(controller, 1, FORWARD);
    expect(controller.motion.position.y > height - 0.01).toBe(climbs);
  });

  it('climbs and descends stairs without leaving the ground', () => {
    const steps = Array.from({ length: 10 }, (_, i) =>
      box(vec3(0, 0, 2 + i * 0.5), vec3(4, 0.25 * (i + 1), 0.5)),
    );
    const { controller } = onFloor([...steps, box(vec3(0, 0, 9), vec3(4, 2.5, 5))]);
    const airborne: number[] = [];
    const walk = (yaw: number, seconds: number): void => {
      for (let t = 0; t < seconds; t += TICK) {
        run(controller, TICK, { forward: 1, yaw });
        if (!controller.motion.ground) airborne.push(controller.motion.position.z);
      }
    };
    walk(0, 1.4);
    expect(controller.motion.position.y).toBeCloseTo(2.5, 1);
    walk(Math.PI, 1.4);
    expect(controller.motion.position.y).toBeCloseTo(0, 1);
    expect(airborne).toEqual([]);
  });

  it('keeps full horizontal speed on a walkable slope', () => {
    const { controller } = onFloor([transformShape(rampShape(vec3(4, 5, 10)), vec3(0, 0, 6))]);
    run(controller, 1.1, FORWARD);
    expect(controller.motion.position.y).toBeGreaterThan(1);
    expect(controller.motion.ground).not.toBeNull();
    expect(horizontalLength(controller.motion.velocity)).toBeCloseTo(7, 1);
  });

  it('stands still on a walkable slope', () => {
    const { controller } = onFloor([transformShape(rampShape(vec3(4, 5, 10)), vec3(0, 0, 6))]);
    run(controller, 1.1, FORWARD);
    run(controller, 0.6);
    const { y, z } = controller.motion.position;
    run(controller, 2);
    expect(controller.motion.position.y).toBeCloseTo(y, 6);
    expect(controller.motion.position.z).toBeCloseTo(z, 6);
  });

  it('cannot climb a slope beyond the limit, and slides off it', () => {
    const { controller } = onFloor([transformShape(rampShape(vec3(4, 6, 3.5)), vec3(0, 0, 4))]);
    run(controller, 2, FORWARD);
    expect(controller.motion.position.y).toBeLessThan(0.5);
    controller.teleport(vec3(0, 4, 4));
    run(controller, 2);
    expect(controller.motion.position.y).toBeCloseTo(0, 1);
    expect(controller.motion.ground).not.toBeNull();
  });

  it('fits through a gap slightly wider than the hull', () => {
    const { controller } = onFloor([
      box(vec3(-1.95, 0, 4), vec3(3, 3, 2)),
      box(vec3(1.95, 0, 4), vec3(3, 3, 2)),
    ]);
    run(controller, 1.5, FORWARD);
    expect(controller.motion.position.z).toBeGreaterThan(6);
  });
});

describe('extension points', () => {
  it('applies and removes modifiers without changing the base configuration', () => {
    const { controller } = onFloor();
    controller.setModifier('sprint', (config) => {
      config.maxSpeed *= 1.5;
    });
    run(controller, 1, FORWARD);
    expect(horizontalLength(controller.motion.velocity)).toBeCloseTo(10.5, 1);
    expect(controller.config.maxSpeed).toBe(7);
    controller.removeModifier('sprint');
    run(controller, 1, FORWARD);
    expect(horizontalLength(controller.motion.velocity)).toBeCloseTo(7, 1);
  });

  it('runs a custom movement mode', () => {
    const { controller } = onFloor();
    const lift: MovementMode = {
      id: 'lift',
      tick: ({ motion, dt }) => {
        motion.position.y += dt;
      },
    };
    controller.registerMode(lift);
    controller.setMode('lift');
    run(controller, 1);
    expect(controller.motion.position.y).toBeCloseTo(1, 1);
    expect(() => controller.setMode('missing')).toThrow(/Unknown movement mode/);
  });

  it('leaves noclip in a valid position even deep inside a solid', () => {
    const { controller, world } = onFloor([box(vec3(0, 0, 20), vec3(20, 20, 20))]);
    controller.registerMode(new NoclipMode());
    controller.setMode(NoclipMode.id);
    run(controller, 1.8, FORWARD);
    expect(world.computePushOut(vec3(0, 0.9, controller.motion.position.z), controller.motion.halfExtents)).not.toBeNull();
    controller.setMode(WalkMode.id);
    const before = { ...controller.motion.position };
    expect(resolveOverlap(world, controller.motion)).toBe(true);
    expect(controller.motion.position).toEqual(before);
  });

  it('validates tuning', () => {
    const { controller } = onFloor();
    expect(() => controller.configure({ gravity: -1 })).toThrow(/gravity/);
    expect(() => controller.configure({ speed: 9 } as never)).toThrow(/unknown option/);
  });
});
