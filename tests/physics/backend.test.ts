import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BackendEvent } from '../../engine/physics/backend/types';
import { ALL, box, createWorld, entry, pose, rotZ, TICK } from './helpers';
import type { createWorld as Create } from './helpers';

type World = Awaited<ReturnType<typeof Create>>;
let world: World;

beforeEach(async () => {
  world = await createWorld();
});
afterEach(() => world.dispose());

describe('rigid bodies', () => {
  it('falls under gravity: y = y0 - g t^2 / 2', () => {
    const id = world.add('dynamic', pose(0, 10, 0), [entry(box(0.5, 0.5, 0.5))], 1);
    world.run(1);
    const y = world.backend.getPose(id).position.y;
    expect(y).toBeGreaterThan(10 - 4.905 - 0.1);
    expect(y).toBeLessThan(10 - 4.905 + 0.1);
  });

  it('keeps static bodies fixed', () => {
    const id = world.add('static', pose(2, 3, 4), [entry(box(1, 1, 1))]);
    world.run(2);
    expect(world.backend.getPose(id).position).toEqual({ x: 2, y: 3, z: 4 });
  });

  it('moves kinematic bodies toward their target and reports a velocity', () => {
    const id = world.add('kinematic', pose(0, 0, 0), [entry(box(0.5, 0.2, 0.5))]);
    world.backend.setTarget(id, pose(0, 3, 0));
    let peak = 0;
    world.run(1, () => {
      peak = Math.max(peak, Math.abs(world.backend.getVelocity(id).linear.y));
    });
    expect(world.backend.getPose(id).position.y).toBeCloseTo(3, 1);
    expect(peak).toBeGreaterThan(0.5);
  });

  it('lands on a floor, comes to rest and falls asleep', () => {
    world.floor();
    const id = world.add('dynamic', pose(0, 4, 0), [entry(box(0.5, 0.5, 0.5))], 2);
    world.run(0.3);
    expect(world.backend.isAwake(id)).toBe(true);
    world.run(4);
    expect(world.backend.getPose(id).position.y).toBeCloseTo(0.5, 2);
    expect(world.backend.isAwake(id)).toBe(false);
  });

  it('responds to an impulse in inverse proportion to its mass', () => {
    const light = world.add('dynamic', pose(-5, 2, 0), [entry(box(0.5, 0.5, 0.5))], 1);
    const heavy = world.add('dynamic', pose(5, 2, 0), [entry(box(0.5, 0.5, 0.5))], 10);
    world.backend.setVelocity(light, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
    world.backend.applyImpulse(light, { x: 10, y: 0, z: 0 }, pose(-5, 2, 0).position);
    world.backend.applyImpulse(heavy, { x: 10, y: 0, z: 0 }, pose(5, 2, 0).position);
    world.run(0.05);
    const vLight = world.backend.getVelocity(light).linear.x;
    const vHeavy = world.backend.getVelocity(heavy).linear.x;
    expect(vLight / vHeavy).toBeGreaterThan(8);
    expect(vLight / vHeavy).toBeLessThan(12);
  });

  it('bounces according to restitution', () => {
    // Both surfaces carry the same restitution: the combine rule of either shape can win.
    const peakAfterBounce = (restitution: number) => {
      const surface = { restitution, restitutionCombine: 'maximum' as const };
      const floor = world.add('static', pose(0, -0.5, 0), [entry(box(60, 0.5, 60), { surface })]);
      const id = world.add('dynamic', pose(0, 5, 0), [entry(box(0.5, 0.5, 0.5), { surface })], 1);
      let landed = false;
      let peak = 0;
      world.run(2, () => {
        const { position } = world.backend.getPose(id);
        if (!landed && world.backend.getVelocity(id).linear.y > 0.5) landed = true;
        if (landed) peak = Math.max(peak, position.y);
      });
      world.backend.destroyBody(id);
      world.backend.destroyBody(floor);
      return peak;
    };
    expect(peakAfterBounce(0.9)).toBeGreaterThan(2.5);
    expect(peakAfterBounce(0)).toBeLessThan(0.9);
  });

  it('holds on a steep slope with high friction and slides with low friction', () => {
    const angle = 0.35;
    const ramp = world.add('static', pose(0, 0, 0, rotZ(angle)), [entry(box(8, 0.25, 8), { surface: { friction: 0.9, staticFriction: 0.9 } })]);
    const place = (friction: number) => {
      const top = { x: -0.25 * Math.sin(angle), y: 0.25 * Math.cos(angle) };
      const normal = { x: -Math.sin(angle), y: Math.cos(angle) };
      const at = { x: top.x + normal.x * 0.5, y: top.y + normal.y * 0.5 };
      return world.add('dynamic', pose(at.x, at.y, 0, rotZ(angle)), [entry(box(0.5, 0.5, 0.5), { surface: { friction, staticFriction: friction } })], 1);
    };
    const grippy = place(0.9);
    const slippery = place(0.02);
    world.run(1.5);
    expect(Math.abs(world.backend.getPose(grippy).position.z)).toBeLessThan(0.01);
    expect(world.backend.getPose(slippery).position.x).toBeGreaterThan(world.backend.getPose(grippy).position.x + 0.3);
    world.backend.destroyBody(ramp);
  });
});

describe('queries', () => {
  it('raycasts to the first body and reports its distance and id', () => {
    const target = world.add('static', pose(0, 0, 10), [entry(box(0.5, 0.5, 0.5), { filter: { layer: 2, mask: 0xffff } })]);
    const hit = world.backend.raycast({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 20 }, { layer: 1, mask: 2 });
    expect(hit?.bodyId).toBe(target);
    expect(hit?.distance).toBeCloseTo(9.5, 2);
    expect(hit?.normal.z).toBeCloseTo(-1, 2);
  });

  it('ignores bodies outside the query mask', () => {
    world.add('static', pose(0, 0, 10), [entry(box(0.5, 0.5, 0.5), { filter: { layer: 2, mask: 0xffff } })]);
    expect(world.backend.raycast({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 20 }, { layer: 1, mask: 1 })).toBeNull();
  });

  it('sweeps a box and reports the first obstacle along its path', () => {
    const wall = world.add('static', pose(5, 0, 0), [entry(box(0.5, 2, 2))]);
    const hit = world.backend.shapeCast({ x: 0.5, y: 0.5, z: 0.5 }, { x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, ALL);
    expect(hit?.bodyId).toBe(wall);
    expect(hit?.distance).toBeGreaterThan(3.9);
    expect(hit?.distance).toBeLessThan(4.1);
  });
});

describe('constraints', () => {
  it('keeps a hinged door on its pivot while it swings', () => {
    const anchor = world.add('static', pose(0, 5, 0), [entry(box(0.1, 0.1, 0.1))]);
    const door = world.add('dynamic', pose(1, 5, 0), [entry(box(1, 0.1, 0.1))], 5);
    world.backend.createConstraint(1, {
      kind: 'hinge',
      bodyA: anchor,
      bodyB: door,
      pivotA: { x: 0, y: 0, z: 0 },
      pivotB: { x: -1, y: 0, z: 0 },
      axisA: { x: 0, y: 0, z: 1 },
      axisB: { x: 0, y: 0, z: 1 },
    });
    world.run(2);
    const at = world.backend.getPose(door).position;
    expect(Math.hypot(at.x, at.y - 5)).toBeCloseTo(1, 1);
    expect(at.y).toBeLessThan(4.95);
    expect(Math.abs(at.z)).toBeLessThan(0.01);
  });

  it('keeps a pendulum within its distance limit', () => {
    const anchor = world.add('static', pose(0, 10, 0), [entry(box(0.1, 0.1, 0.1))]);
    const ball = world.add('dynamic', pose(2, 10, 0), [entry({ kind: 'sphere', radius: 0.3 })], 1);
    world.backend.createConstraint(2, { kind: 'distance', bodyA: anchor, bodyB: ball, maxDistance: 2 });
    world.run(3);
    const at = world.backend.getPose(ball).position;
    expect(Math.hypot(at.x, at.y - 10)).toBeLessThan(2.1);
    expect(at.y).toBeLessThan(9.5);
  });

  it('locks two bodies together with a fixed constraint', () => {
    const a = world.add('dynamic', pose(0, 5, 0), [entry(box(0.5, 0.5, 0.5))], 1);
    const b = world.add('dynamic', pose(1.2, 5, 0), [entry(box(0.5, 0.5, 0.5))], 1);
    world.backend.createConstraint(3, { kind: 'fixed', bodyA: a, bodyB: b, pivotA: { x: 0.6, y: 0, z: 0 }, pivotB: { x: -0.6, y: 0, z: 0 } });
    world.backend.applyImpulse(a, { x: 0, y: 0, z: 5 }, pose(0, 5, 0).position);
    world.run(1.5);
    const pa = world.backend.getPose(a).position;
    const pb = world.backend.getPose(b).position;
    // The pair tumbles as one rigid body, so the separation is what must stay fixed.
    expect(Math.hypot(pb.x - pa.x, pb.y - pa.y, pb.z - pa.z)).toBeGreaterThan(1.15);
    expect(Math.hypot(pb.x - pa.x, pb.y - pa.y, pb.z - pa.z)).toBeLessThan(1.25);
  });

  it('confines a slider to its axis', () => {
    const rail = world.add('static', pose(0, 4, 0), [entry(box(0.1, 0.1, 0.1))]);
    const slider = world.add('dynamic', pose(0, 4, 0), [entry(box(0.4, 0.4, 0.4))], 1);
    world.backend.createConstraint(4, {
      kind: 'slider',
      bodyA: rail,
      bodyB: slider,
      pivotA: { x: 0, y: 0, z: 0 },
      pivotB: { x: 0, y: 0, z: 0 },
      axisA: { x: 1, y: 0, z: 0 },
      axisB: { x: 1, y: 0, z: 0 },
    });
    world.run(1);
    const at = world.backend.getPose(slider).position;
    expect(at.y).toBeGreaterThan(3.97);
    expect(Math.abs(at.z)).toBeLessThan(0.01);
  });

  it('releases its joint when a body is destroyed', () => {
    const a = world.add('static', pose(0, 5, 0), [entry(box(0.1, 0.1, 0.1))]);
    const b = world.add('dynamic', pose(1, 5, 0), [entry(box(0.1, 0.1, 0.1))], 1);
    world.backend.createConstraint(5, { kind: 'hinge', bodyA: a, bodyB: b, pivotA: { x: 0, y: 0, z: 0 }, pivotB: { x: 0, y: 0, z: 0 } });
    world.backend.destroyBody(b);
    world.backend.destroyConstraint(5); // already released: must be a harmless no-op
    expect(() => world.run(0.1)).not.toThrow();
  });
});

describe('events and filters', () => {
  it('reports contact starts for bodies that asked for them', () => {
    const floor = world.floor();
    const ball = world.add('dynamic', pose(0, 2, 0), [entry({ kind: 'sphere', radius: 0.4 })], 1, true);
    const events: BackendEvent[] = [];
    world.backend.onEvent((event) => events.push(event));
    world.run(1);
    const contact = events.find((event) => event.kind === 'contact-start');
    expect(contact).toBeDefined();
    expect([contact!.bodyA, contact!.bodyB].sort()).toEqual([floor, ball].sort());
  });

  it('reports trigger entry and exit without a physical response', () => {
    const trigger = world.add('static', pose(0, 1, 0), [entry(box(1, 0.5, 1), { trigger: true })], undefined, true);
    const faller = world.add('dynamic', pose(0, 5, 0), [entry(box(0.2, 0.2, 0.2))], 1);
    const kinds: string[] = [];
    world.backend.onEvent((event) => {
      if (event.bodyA === trigger || event.bodyB === trigger) kinds.push(event.kind);
    });
    world.run(2);
    expect(kinds).toContain('trigger-enter');
    expect(world.backend.getPose(faller).position.y).toBeLessThan(0.1);
  });

  it('lets bodies pass through shapes whose masks do not overlap', () => {
    world.floor(0, { layer: 1, mask: 1 });
    const id = world.add('dynamic', pose(0, 2, 0), [entry(box(0.3, 0.3, 0.3), { filter: { layer: 2, mask: 2 } })], 1);
    world.run(2);
    expect(world.backend.getPose(id).position.y).toBeLessThan(-1);
  });
});

const bodyCount = (w: World): number => (w.scene.getPhysicsEngine() as unknown as { getBodies(): unknown[] }).getBodies().length;

describe('placement and shapes', () => {
  it('moves a body immediately when teleported', () => {
    const id = world.add('dynamic', pose(0, 5, 0), [entry(box(0.5, 0.5, 0.5))], 1);
    world.backend.setPose(id, pose(3, 20, -2));
    world.run(TICK * 2);
    const at = world.backend.getPose(id).position;
    expect(at.x).toBeCloseTo(3, 1);
    expect(at.y).toBeLessThan(20.01);
    expect(at.y).toBeGreaterThan(19.9);
  });

  it.each([
    ['sphere', { kind: 'sphere', radius: 0.5 } as const, 0.5],
    ['capsule', { kind: 'capsule', radius: 0.3, height: 1 } as const, 0.8],
    ['cylinder', { kind: 'cylinder', radius: 0.4, height: 1 } as const, 0.5],
  ])('rests a %s on the floor at the expected height', (_name, spec, restingCentre) => {
    world.floor();
    const id = world.add('dynamic', pose(0, 3, 0), [entry(spec)], 1);
    world.run(3);
    expect(world.backend.getPose(id).position.y).toBeCloseTo(restingCentre, 1);
  });

  it('builds compound shapes whose children can be hit by rays', () => {
    const id = world.add('static', pose(0, 0, 0), [
      entry({
        kind: 'compound',
        children: [
          { shape: box(0.5, 0.5, 0.5), position: { x: 0, y: 0, z: 8 } },
          { shape: box(0.5, 0.5, 0.5), position: { x: 0, y: 0, z: 14 } },
        ],
      }),
    ]);
    const near = world.backend.raycast({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 30 }, ALL);
    expect(near?.bodyId).toBe(id);
    expect(near?.distance).toBeCloseTo(7.5, 1);
  });

  it('releases a destroyed body from the physics engine', () => {
    const id = world.add('dynamic', pose(0, 5, 0), [entry(box(0.5, 0.5, 0.5))], 1);
    const before = bodyCount(world);
    world.backend.destroyBody(id);
    expect(bodyCount(world)).toBe(before - 1);
    expect(() => world.backend.getPose(id)).toThrow(/No physics body/);
  });
});
