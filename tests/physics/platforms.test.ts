/**
 * Riding moving surfaces. Before the repair a player on a turntable stayed at the
 * same place in the world, because only linear velocity reached the controller.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { lengthOf, sub, vec3, type Vec3 } from '../../engine/core/math';
import { quatConjugate, quatIdentity, quatRotate } from '../../engine/core/quaternion';
import { MovingPlatforms, prismSpec, type PlatformHandle, type PlatformOptions, type ShapeSpec } from '../../engine/physics';
import { IDLE_COMMAND, type MoveCommand } from '../../engine/player';
import { BoxLab, TICK } from './boxLab';

let lab: BoxLab;
let platforms: MovingPlatforms;
let owned: number[] = [];

beforeAll(async () => {
  lab = await BoxLab.create();
});
afterAll(() => lab.dispose());
afterEach(() => {
  for (const id of owned.splice(0)) lab.physics.destroyBody(id);
  lab.clear();
  lab.substeps = 1;
  lab.controller.configure({ platformMomentum: 1, platformLift: 1 });
  owned = [];
});

const DISC = prismSpec({ sides: 24, radius: 2.5, height: 0.3 });
const SLAB: ShapeSpec = { kind: 'box', halfExtents: vec3(1.5, 0.15, 1.5) };

/** A platform with the player resting on it at an offset from its centre. */
function board(shape: ShapeSpec, at: Vec3, offset: Vec3, options: PlatformOptions): { id: number; handle: PlatformHandle } {
  for (const previous of owned.splice(0)) lab.physics.destroyBody(previous);
  platforms = new MovingPlatforms(() => ({ world: lab.physics }));
  const id = lab.physics.createBody({ motion: 'kinematic', pose: { position: at, rotation: quatIdentity() }, shapes: [shape] });
  owned.push(id);
  const handle = platforms.attach(id, { ...options, startsActive: false });
  lab.controller.teleport(vec3(at.x + offset.x, at.y + 0.152, at.z + offset.z));
  play(0.2);
  handle.activate();
  return { id, handle };
}

function play(seconds: number, command: Partial<MoveCommand> = {}, each?: () => void): void {
  for (let i = 0; i < Math.round(seconds / TICK); i++) {
    // A press lasts one tick, as it does from real input.
    lab.command = { ...IDLE_COMMAND, ...command, jumpPressed: i === 0 && !!command.jumpPressed };
    lab.tick();
    platforms.fixedUpdate(TICK);
    each?.();
  }
}

/** The player's position as seen from the platform. */
function relative(id: number): Vec3 {
  const pose = lab.physics.poseOf(id);
  return quatRotate(quatConjugate(pose.rotation), sub(lab.controller.motion.position, pose.position));
}

/** Rides without input and reports the largest drift across the platform. */
function ride(id: number, seconds: number): { drift: number; airborne: number } {
  const start = relative(id);
  let drift = 0;
  let airborne = 0;
  play(seconds, {}, () => {
    drift = Math.max(drift, lengthOf(sub(relative(id), start)));
    if (!lab.controller.motion.ground) airborne++;
  });
  return { drift, airborne };
}

const speedOf = (v: { x: number; z: number }) => Math.hypot(v.x, v.z);

describe('turntables', () => {
  for (const [place, radius] of [['centre', 0], ['middle', 1.1], ['edge', 2.2]] as const) {
    it.each([0.6, -0.6, 1.5, -1.5, 3, -3])(`carries a player at the ${place} at %d rad/s`, (spin) => {
      const { id } = board(DISC, vec3(0, 0.15, 0), vec3(radius, 0, 0), { spin });
      const { drift, airborne } = ride(id, 3);
      expect(drift).toBeLessThan(0.005);
      expect(airborne).toBe(0);
      // Positive spin turns right seen from above: from +X toward -Z.
      const angle = spin * (3 - TICK);
      const { x, z } = lab.controller.motion.position;
      expect(x).toBeCloseTo(radius * Math.cos(angle), 1);
      expect(z).toBeCloseTo(-radius * Math.sin(angle), 1);
    });
  }

  it('carries through starting and stopping, whether sudden or gradual', () => {
    for (const ramp of [0, 1]) {
      const { id, handle } = board(DISC, vec3(0, 0.15, 0), vec3(2, 0, 0), { spin: 2, ramp });
      const start = relative(id);
      let drift = 0;
      const watch = () => (drift = Math.max(drift, lengthOf(sub(relative(id), start))));
      play(1.5, {}, watch);
      handle.deactivate();
      play(1.5, {}, watch);
      const resting = { ...lab.controller.motion.position };
      play(0.5, {}, watch);
      expect(drift).toBeLessThan(0.005);
      expect(lengthOf(sub(lab.controller.motion.position, resting))).toBeLessThan(1e-5);
      expect(speedOf(lab.controller.surfaceVelocity)).toBeCloseTo(0, 3);
      handle.activate();
      play(0.5, {}, watch);
      expect(drift).toBeLessThan(0.005);
    }
  });

  it('does not creep while stopped', () => {
    const { id, handle } = board(DISC, vec3(0, 0.15, 0), vec3(2, 0, 0), { spin: 2 });
    play(0.7);
    handle.deactivate();
    play(0.1);
    const stopped = lab.physics.poseOf(id);
    const resting = { ...lab.controller.motion.position };
    play(20);
    expect(Math.abs(lab.physics.poseOf(id).rotation.y - stopped.rotation.y)).toBeLessThan(1e-5);
    expect(lengthOf(sub(lab.controller.motion.position, resting))).toBeLessThan(1e-4);
  });

  it('gives a jumping player the speed of the point they stood on', () => {
    for (const spin of [1.5, -1.5]) {
      const { id } = board(DISC, vec3(0, 0.15, 0), vec3(2, 0, 0), { spin });
      play(1);
      const offset = sub(lab.controller.motion.position, lab.physics.poseOf(id).position);
      play(TICK, { jumpPressed: true });
      const { velocity, ground } = lab.controller.motion;
      expect(ground).toBeNull();
      // Tangential velocity: spin about the vertical, crossed with the offset.
      expect(velocity.x).toBeCloseTo(spin * offset.z, 1);
      expect(velocity.z).toBeCloseTo(-spin * offset.x, 1);
      expect(speedOf(velocity)).toBeCloseTo(3, 1);
      play(1.2);
      expect(lab.controller.motion.ground).not.toBeNull();
      expect(lab.overlap()).toBe(0);
    }
  });

  it('lets the player walk about on it, and off it, without falling through', () => {
    const { id } = board(DISC, vec3(0, 0.15, 0), vec3(0, 0, 0), { spin: 1.5 });
    let airborne = 0;
    play(0.25, { forward: 1 }, () => (airborne += lab.controller.motion.ground ? 0 : 1));
    expect(airborne).toBe(0);
    expect(lengthOf(relative(id))).toBeGreaterThan(0.8);
    play(1.2, { forward: 1 });
    expect(lab.controller.motion.position.y).toBeCloseTo(0, 1);
    expect(lab.controller.motion.ground?.collider.name).toBe('static');
    expect(lab.overlap()).toBe(0);
  });
});

describe('travelling platforms', () => {
  it.each([1, 3, 6])('carries a player sideways at %d m/s', (speed) => {
    const { id } = board(SLAB, vec3(0, 0.15, 0), vec3(0.5, 0, -0.4), { path: [vec3(0, 0.15, 0), vec3(30, 0.15, 0)], speed });
    const { drift, airborne } = ride(id, 3);
    expect(drift).toBeLessThan(0.005);
    expect(airborne).toBe(0);
    expect(lab.controller.motion.position.x).toBeCloseTo(0.5 + speed * 3, 0);
  });

  it.each([2, 4])('keeps the player grounded while rising and sinking at %d m/s', (speed) => {
    const { id } = board(SLAB, vec3(0, 0.15, 0), vec3(0, 0, 0), { path: [vec3(0, 0.15, 0), vec3(0, 6.15, 0)], speed });
    const { drift, airborne } = ride(id, (6 / speed) * 2.5);
    expect(drift).toBeLessThan(0.005);
    expect(airborne).toBe(0);
  });

  it('lands a standing jump on the same spot of a moving platform', () => {
    const { id } = board(SLAB, vec3(0, 0.15, 0), vec3(0, 0, 0), { path: [vec3(0, 0.15, 0), vec3(30, 0.15, 0)], speed: 3 });
    play(0.5);
    const before = relative(id);
    play(1, { jumpPressed: true });
    expect(lab.controller.motion.ground).not.toBeNull();
    expect(lengthOf(sub(relative(id), before))).toBeLessThan(0.06);
  });

  it('adds the lift of a rising platform to a jump', () => {
    board(SLAB, vec3(0, 0.15, 0), vec3(0, 0, 0), { path: [vec3(0, 0.15, 0), vec3(0, 20, 0)], speed: 2 });
    play(0.5);
    play(TICK, { jumpPressed: true });
    const own = Math.sqrt(2 * 20 * 1.1);
    expect(lab.controller.motion.velocity.y).toBeCloseTo(own + 2, 0);
  });

  it('can be configured to give no momentum', () => {
    lab.controller.configure({ platformMomentum: 0, platformLift: 0 });
    board(SLAB, vec3(0, 0.15, 0), vec3(0, 0, 0), { path: [vec3(0, 0.15, 0), vec3(30, 0.15, 0)], speed: 4 });
    play(0.5);
    play(TICK, { jumpPressed: true });
    expect(speedOf(lab.controller.motion.velocity)).toBeLessThan(0.01);
  });

  it('keeps momentum when the player walks off the edge into the air', () => {
    board(SLAB, vec3(0, 4, 0), vec3(0, 0, 1.2), { path: [vec3(0, 4, 0), vec3(40, 4, 0)], speed: 5 });
    play(0.4);
    let leaving: Vec3 | null = null;
    play(0.6, { forward: 1 }, () => {
      if (!leaving && !lab.controller.motion.ground) leaving = { ...lab.controller.motion.velocity };
    });
    expect(leaving).not.toBeNull();
    expect(leaving!.x).toBeCloseTo(5, 0);
    expect(leaving!.z).toBeGreaterThan(1);
  });

  it('applies movement once whatever the number of physics substeps', () => {
    lab.substeps = 3;
    const { id } = board(DISC, vec3(0, 0.15, 0), vec3(2, 0, 0), { spin: 1.5, path: [vec3(0, 0.15, 0), vec3(20, 0.15, 0)], speed: 2 });
    const { drift, airborne } = ride(id, 2);
    expect(drift).toBeLessThan(0.005);
    expect(airborne).toBe(0);
    play(TICK, { jumpPressed: true });
    expect(speedOf(lab.controller.motion.velocity)).toBeGreaterThan(0.9);
  });

  it('slides under a player whom a wall holds back', () => {
    lab.solid(vec3(5.25, 0.6, 0), vec3(0.5, 3, 8));
    board(SLAB, vec3(0, 0.15, 0), vec3(0, 0, 0), { path: [vec3(0, 0.15, 0), vec3(12, 0.15, 0)], speed: 2 });
    let deepest = 0;
    play(3, {}, () => (deepest = Math.max(deepest, lab.overlap())));
    expect(lab.controller.motion.position.x).toBeLessThan(4.61);
    expect(lab.controller.motion.position.x).toBeGreaterThan(4.5);
    expect(deepest).toBe(0);
  });

  it('squeezes the player out from under a sinking lift instead of trapping them', () => {
    platforms = new MovingPlatforms(() => ({ world: lab.physics }));
    const id = lab.physics.createBody({ motion: 'kinematic', pose: { position: vec3(0, 4, 0), rotation: quatIdentity() }, shapes: [SLAB] });
    owned.push(id);
    platforms.attach(id, { path: [vec3(0, 4, 0), vec3(0, 0.16, 0)], speed: 1.2, dwell: 60 });
    lab.controller.teleport(vec3(0.3, 0, 0.1));
    let lowest = 0;
    let furthest = 0;
    let last = { ...lab.controller.motion.position };
    play(5, {}, () => {
      const { position } = lab.controller.motion;
      lowest = Math.min(lowest, position.y);
      furthest = Math.max(furthest, Math.hypot(position.x - last.x, position.z - last.z));
      last = { ...position };
    });
    expect(lab.overlap()).toBe(0);
    expect(lowest).toBeGreaterThan(-0.01);
    expect(furthest).toBeLessThan(0.06);
    const from = { ...lab.controller.motion.position };
    play(0.5, { forward: 1 });
    expect(Math.hypot(lab.controller.motion.position.x - from.x, lab.controller.motion.position.z - from.z)).toBeGreaterThan(1);
  });
});
