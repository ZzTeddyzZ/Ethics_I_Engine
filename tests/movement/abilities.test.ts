import { describe, expect, it } from 'vitest';
import { degToRad, horizontalLength, rampShape, transformShape, vec3 } from '../../engine/core';
import { MOVEMENT_PRESETS, NoclipMode, WalkMode, type FirstPersonController } from '../../engine/player';
import { TICK, box, jump, onFloor, run } from './helpers';

const FORWARD = { forward: 1 };
const SPRINT = { forward: 1, sprintHeld: true };
const CROUCH = { crouchHeld: true };
const speed = (c: FirstPersonController): number => horizontalLength(c.motion.velocity);
/** A lintel 1.2 m above the floor, spanning z 4 to 10. */
const tunnel = () => [box(vec3(0, 1.2, 7), vec3(6, 1, 6))];

/** Sprints up to speed, then holds crouch. */
function startSlide(controller: FirstPersonController): void {
  run(controller, 0.8, SPRINT);
  controller.tick({ forward: 1, right: 0, up: 0, jumpPressed: false, jumpHeld: false, yaw: 0, pitch: 0, sprintHeld: true, crouchHeld: true, crouchPressed: true }, TICK);
}

describe('sprinting', () => {
  it('builds up to sprint speed gradually and falls back gradually', () => {
    const { controller } = onFloor();
    run(controller, 1, FORWARD);
    run(controller, 0.1, SPRINT);
    expect(speed(controller)).toBeCloseTo(8, 0);
    run(controller, 0.5, SPRINT);
    expect(speed(controller)).toBeCloseTo(10, 1);
    run(controller, 0.1, FORWARD);
    expect(speed(controller)).toBeGreaterThan(8);
    run(controller, 0.4, FORWARD);
    expect(speed(controller)).toBeCloseTo(7, 1);
  });

  it('applies only when moving forward', () => {
    const { controller } = onFloor();
    run(controller, 1, { right: 1, sprintHeld: true });
    expect(speed(controller)).toBeCloseTo(7, 1);
    expect(controller.motion.sprinting).toBe(false);
  });

  it('carries its momentum through a jump', () => {
    const { controller } = onFloor();
    run(controller, 1, SPRINT);
    jump(controller, SPRINT);
    run(controller, 0.4, SPRINT);
    expect(controller.motion.ground).toBeNull();
    expect(speed(controller)).toBeCloseTo(10, 1);
  });

  it('uses configured speeds', () => {
    const { controller } = onFloor([], { sprintSpeed: 14, sprintAcceleration: 100 });
    run(controller, 1, SPRINT);
    expect(speed(controller)).toBeCloseTo(14, 1);
  });
});

describe('crouching', () => {
  it('lowers the hull, keeps the feet in place and slows movement', () => {
    const { controller } = onFloor();
    run(controller, 1, { ...FORWARD, ...CROUCH });
    expect(controller.motion.halfExtents.y * 2).toBeCloseTo(1.1);
    expect(controller.motion.position.y).toBeCloseTo(0, 2);
    expect(speed(controller)).toBeCloseTo(3.5, 1);
    run(controller, 0.5, FORWARD);
    expect(controller.motion.crouched).toBe(false);
    expect(speed(controller)).toBeCloseTo(7, 1);
  });

  it('passes under a low ceiling only when crouched', () => {
    const standing = onFloor(tunnel()).controller;
    run(standing, 2, FORWARD);
    expect(standing.motion.position.z).toBeLessThan(3.6);

    const crouched = onFloor(tunnel()).controller;
    run(crouched, 2, { ...FORWARD, ...CROUCH });
    expect(crouched.motion.position.z).toBeGreaterThan(5);
  });

  it('refuses to stand up without head clearance, then stands once clear', () => {
    const { controller, world } = onFloor(tunnel());
    run(controller, 1.9, { ...FORWARD, ...CROUCH });
    run(controller, 0.3);
    expect(controller.motion.crouched).toBe(true);
    const { position, halfExtents } = controller.motion;
    expect(world.computePushOut(vec3(position.x, position.y + halfExtents.y, position.z), halfExtents)).toBeNull();
    run(controller, 3, FORWARD);
    expect(controller.motion.position.z).toBeGreaterThan(10);
    expect(controller.motion.crouched).toBe(false);
  });

  it('crouches automatically when teleported or restored into a low space', () => {
    const { controller } = onFloor(tunnel());
    controller.teleport(vec3(0, 0, 7));
    expect(controller.motion.crouched).toBe(true);
    expect(controller.motion.position.y).toBeCloseTo(0, 2);

    controller.teleport(vec3(0, 0, 0));
    expect(controller.motion.crouched).toBe(false);
    controller.registerMode(new NoclipMode());
    controller.setMode(NoclipMode.id);
    controller.motion.position = vec3(0, 0, 7);
    controller.setMode(WalkMode.id);
    expect(controller.motion.crouched).toBe(true);
  });

  it('rejects a crouch height taller than the standing height', () => {
    expect(() => onFloor([], { crouchHeight: 2 })).toThrow(/crouchHeight/);
  });
});

describe('sliding', () => {
  it('starts from a sprint, boosts, slows and ends crouched', () => {
    const { controller } = onFloor();
    startSlide(controller);
    expect(controller.motion.slideTime).not.toBeNull();
    expect(controller.motion.crouched).toBe(true);
    expect(speed(controller)).toBeGreaterThan(11.5);
    run(controller, 0.5, { ...SPRINT, ...CROUCH });
    expect(speed(controller)).toBeCloseTo(9, 0);
    run(controller, 1.2, { ...SPRINT, ...CROUCH });
    expect(controller.motion.slideTime).toBeNull();
    expect(speed(controller)).toBeCloseTo(3.5, 1);
    expect(controller.motion.crouched).toBe(true);
  });

  it('needs enough speed and, by default, a sprint', () => {
    for (const lead of [FORWARD, { forward: 1, crouchHeld: true }]) {
      const { controller } = onFloor();
      run(controller, 1, lead);
      run(controller, 0.1, { ...FORWARD, crouchHeld: true, crouchPressed: true });
      expect(controller.motion.slideTime).toBeNull();
    }
    const still = onFloor().controller;
    run(still, 0.1, { ...SPRINT, crouchHeld: true, crouchPressed: true });
    expect(still.motion.slideTime).toBeNull();
  });

  it('stands up on release when there is room', () => {
    const { controller } = onFloor();
    startSlide(controller);
    run(controller, 0.2, { ...SPRINT, ...CROUCH });
    run(controller, 0.05, SPRINT);
    expect(controller.motion.slideTime).toBeNull();
    expect(controller.motion.crouched).toBe(false);
    expect(speed(controller)).toBeGreaterThan(9);
  });

  it('keeps momentum when jumped out of', () => {
    const { controller } = onFloor();
    startSlide(controller);
    const before = speed(controller);
    jump(controller, SPRINT);
    run(controller, 0.2, SPRINT);
    expect(controller.motion.slideTime).toBeNull();
    expect(speed(controller)).toBeCloseTo(before, 0);
  });

  it('can start on landing with crouch held', () => {
    const { controller } = onFloor();
    run(controller, 1, SPRINT);
    jump(controller, SPRINT);
    run(controller, 0.3, SPRINT);
    const events = run(controller, 0.6, { ...SPRINT, ...CROUCH });
    expect(events.some(({ slideStarted }) => slideStarted)).toBe(true);
  });

  it('carries the player under a low ceiling without standing up into it', () => {
    const { controller } = onFloor(tunnel());
    controller.teleport(vec3(0, 0, -5));
    run(controller, 0.7, SPRINT);
    run(controller, TICK, { ...SPRINT, crouchHeld: true, crouchPressed: true });
    run(controller, 0.6, { ...SPRINT, ...CROUCH });
    run(controller, 0.3);
    expect(controller.motion.position.z).toBeGreaterThan(4);
    expect(controller.motion.crouched).toBe(true);
  });

  it('gains speed downhill and lasts longer than on the flat', () => {
    const slope = [transformShape(rampShape(vec3(6, 14, 40)), vec3(0, 0, 20))];
    const { controller } = onFloor(slope);
    // Stand near the top, facing down the ramp.
    controller.teleport(vec3(0, 14, 38));
    run(controller, 0.5);
    const down = { ...SPRINT, yaw: Math.PI };
    run(controller, 0.6, down);
    run(controller, TICK, { ...down, crouchHeld: true, crouchPressed: true });
    const start = speed(controller);
    run(controller, 1, { ...down, ...CROUCH });
    expect(speed(controller)).toBeGreaterThan(start);
    expect(controller.motion.slideTime).not.toBeNull();
  });
});

describe('air control', () => {
  it('loses speed only when air friction is configured', () => {
    for (const [airFriction, expected] of [[0, 10], [1, 6.7]] as const) {
      const { controller } = onFloor([], { airFriction, jumpHeight: 3, airAcceleration: 0 });
      run(controller, 1, SPRINT);
      jump(controller, SPRINT);
      run(controller, 0.4);
      expect(speed(controller)).toBeCloseTo(expected, 0);
    }
  });

  it('steers without changing speed', () => {
    const { controller } = onFloor([], { airControl: 3, airAcceleration: 0, jumpHeight: 3 });
    run(controller, 1, FORWARD);
    jump(controller, FORWARD);
    run(controller, 0.3, { forward: 1, yaw: degToRad(60) });
    const { x, z } = controller.motion.velocity;
    expect((Math.atan2(x, z) * 180) / Math.PI).toBeCloseTo(52, -1);
    expect(speed(controller)).toBeCloseTo(7, 1);
  });

  it('supports strafe-jumping for arena games and can forbid it', () => {
    const gain = (config: object): number => {
      const { controller } = onFloor([], { ...config, autoJump: true });
      run(controller, 1, FORWARD);
      const start = speed(controller);
      for (let i = 0; i < 480; i++) {
        // Strafe right while turning to keep the wish direction across the velocity.
        const { x, z } = controller.motion.velocity;
        const yaw = Math.atan2(x, z) + degToRad(-4);
        run(controller, TICK, { right: 1, jumpHeld: true, yaw });
      }
      return speed(controller) - start;
    };
    // The defaults keep the Quake-style gain that 0.1.0 already had.
    const standard = gain(MOVEMENT_PRESETS.standard);
    expect(standard).toBeGreaterThan(1);
    expect(gain(MOVEMENT_PRESETS.arena)).toBeGreaterThan(standard * 1.5);
    expect(gain({ airSpeedGain: false })).toBeLessThan(0.05);
  });
});
