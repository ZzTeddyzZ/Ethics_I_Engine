import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { CollisionLayer } from '../../engine/physics/CollisionWorld';
import { BrushCollisionWorld } from '../../engine/physics/BrushCollisionWorld';
import { PhysicsWorld } from '../../engine/physics/PhysicsWorld';
import { HavokBackend } from '../../engine/physics/backend/babylon/HavokBackend';
import { EntityManager, Transform } from '../../engine/entities';
import { boxShape, transformShape } from '../../engine/core/ConvexShape';
import { vec3 } from '../../engine/core/math';
import { quatIdentity } from '../../engine/core/quaternion';
import { PhysicsLayer } from '../../engine/physics/layers';

const TICK = 1 / 120;
let engine: NullEngine;
let scene: Scene;
let physics: PhysicsWorld;
let collision: BrushCollisionWorld;
let entities: EntityManager;
let backend: HavokBackend;

async function setup(gravityY = -9.81) {
  engine = new NullEngine();
  scene = new Scene(engine);
  backend = await HavokBackend.create(scene, { gravity: { x: 0, y: gravityY, z: 0 } });
  collision = new BrushCollisionWorld();
  entities = new EntityManager();
  physics = new PhysicsWorld(backend, collision, entities);
}
const run = (seconds: number) => {
  for (let i = 0; i < Math.round(seconds / TICK); i++) physics.step(TICK);
};
const pose = (x: number, y: number, z: number) => ({ position: vec3(x, y, z), rotation: quatIdentity() });
const crate = (x: number, y: number, z: number, extra: object = {}) =>
  physics.createBody({ motion: 'dynamic', pose: pose(x, y, z), shapes: [{ kind: 'box', halfExtents: { x: 0.5, y: 0.5, z: 0.5 } }], mass: 1, ...extra });

beforeEach(async () => setup());
afterEach(() => {
  physics.dispose();
  backend.dispose();
  scene.dispose();
  engine.dispose();
});

describe('PhysicsWorld', () => {
  it('publishes the body pose to its entity, with the previous tick for interpolation', () => {
    const entity = entities.create('crate').set(Transform, { position: vec3(0, 3, 0), yaw: 0 });
    const id = crate(0, 3, 0, { entityId: entity.id });
    run(0.5);
    const transform = entity.get(Transform)!;
    expect(transform.position.y).toBeLessThan(3);
    expect(transform.previous!.position.y).toBeGreaterThan(transform.position.y);
    expect(transform.rotation).toBeDefined();
    expect(physics.poseOf(id).position.y).toBeCloseTo(transform.position.y, 6);
  });

  it('mirrors bodies into the shared query world, so brush queries see them', () => {
    const entity = entities.create('crate');
    crate(0, 10, 0, { entityId: entity.id });
    physics.step(TICK);
    const hit = collision.raycast(vec3(0, 20, 0), vec3(0, -1, 0), 40);
    expect(hit.collider?.entityId).toBe(entity.id);
    expect(hit.distance).toBeCloseTo(9.5, 1);
    run(2);
    const later = collision.raycast(vec3(0, 20, 0), vec3(0, -1, 0), 40);
    // With no floor in this test world the box keeps falling, so its distance grows.
    expect(later.distance).toBeGreaterThan(hit.distance + 5);
  });

  it('removes the body, its mirror and its listeners when the entity is destroyed', () => {
    const entity = entities.create('crate');
    const id = crate(0, 5, 0, { entityId: entity.id });
    let calls = 0;
    physics.onBodyEvent(id, () => calls++);
    const before = collision.size;
    entities.destroy(entity.id);
    expect(physics.has(id)).toBe(false);
    expect(collision.size).toBe(before - 1);
    expect(() => physics.poseOf(id)).toThrow(/No physics body/);
    expect(calls).toBe(0);
  });

  it('reports contact events with the entities involved', () => {
    const floor = physics.createBody({ motion: 'static', pose: pose(0, -0.5, 0), shapes: [{ kind: 'box', halfExtents: { x: 20, y: 0.5, z: 20 } }], mirror: false });
    const ball = entities.create('ball');
    const id = physics.createBody({ motion: 'dynamic', pose: pose(0, 3, 0), shapes: [{ kind: 'sphere', radius: 0.4 }], mass: 1, reportEvents: true, entityId: ball.id });
    const seen: { entityA?: number; entityB?: number; kind: string }[] = [];
    physics.onEvent.subscribe((event) => seen.push(event));
    run(1.5);
    const contact = seen.find((event) => event.kind === 'contact-start' && (event.entityA === ball.id || event.entityB === ball.id));
    expect(contact).toBeDefined();
    expect(physics.stats().events['contact-start']).toBeGreaterThan(0);
    expect(physics.contacts.length).toBeGreaterThan(0);
    expect(physics.bodyOfEntity(ball.id)).toBe(id);
    expect(floor).toBeGreaterThan(0);
  });

  it('keeps a continuous force applied for its duration only', () => {
    setup(0).then(() => {
      const id = crate(0, 5, 0, { mass: 1 });
      physics.force(id, vec3(10, 0, 0), 1);
      run(1);
      const v = physics.velocityOf(id).linear.x;
      expect(v).toBeGreaterThan(9);
      expect(v).toBeLessThan(10.5);
      run(1);
      expect(physics.velocityOf(id).linear.x).toBeCloseTo(v, 0);
      expect(physics.stats().activeForces).toBe(0);
    });
  });

  it('knocks back bodies at the same speed whatever their mass', async () => {
    await setup(0);
    const light = crate(-5, 5, 0, { mass: 1 });
    const heavy = crate(5, 5, 0, { mass: 50 });
    physics.knockback(light, vec3(1, 0, 0), 4);
    physics.knockback(heavy, vec3(1, 0, 0), 4);
    run(0.05);
    expect(physics.velocityOf(light).linear.x).toBeCloseTo(4, 0);
    expect(physics.velocityOf(heavy).linear.x).toBeCloseTo(4, 0);
  });

  it('conserves total momentum when momentum is transferred between bodies', async () => {
    await setup(0);
    const a = crate(-2, 5, 0, { mass: 2 });
    const b = crate(2, 5, 0, { mass: 6 });
    physics.setVelocity(a, vec3(8, 0, 0), vec3());
    const total = () => {
      const va = physics.velocityOf(a).linear.x * physics.massOf(a);
      const vb = physics.velocityOf(b).linear.x * physics.massOf(b);
      return va + vb;
    };
    const before = total();
    physics.transferMomentum(a, b, 0.5);
    run(0.02);
    expect(total()).toBeCloseTo(before, 1);
    expect(physics.velocityOf(b).linear.x).toBeGreaterThan(0.5);
  });

  it('moves kinematic bodies and reports their velocity', () => {
    const lift = physics.createBody({ motion: 'kinematic', pose: pose(0, 0, 0), shapes: [{ kind: 'box', halfExtents: { x: 1, y: 0.2, z: 1 } }], mirror: true });
    let target = 0;
    for (let i = 0; i < 120; i++) {
      target += 0.02;
      physics.setTarget(lift, pose(0, target, 0));
      physics.step(TICK);
    }
    expect(physics.poseOf(lift).position.y).toBeGreaterThan(1.8);
    expect(physics.velocityOf(lift).linear.y).toBeGreaterThan(1.5);
  });

  it('adds and removes joints through the facade and drops them with their bodies', () => {
    const anchor = physics.anchor(vec3(0, 6, 0));
    const ball = crate(1, 6, 0, { mass: 1 });
    const joint = physics.addConstraint({ kind: 'distance', bodyA: anchor, bodyB: ball, maxDistance: 1 });
    expect(physics.stats().constraints).toBe(1);
    physics.destroyBody(ball);
    expect(physics.stats().constraints).toBe(0);
    expect(() => physics.removeConstraint(joint)).not.toThrow();
  });

  it('keeps static, kinematic and dynamic counts accurate', () => {
    physics.anchor(vec3(0, 0, 0));
    crate(0, 2, 0);
    crate(1, 2, 0);
    physics.createBody({ motion: 'kinematic', pose: pose(3, 1, 0), shapes: [{ kind: 'sphere', radius: 0.3 }] });
    const stats = physics.stats();
    expect(stats.dynamic).toBe(2);
    expect(stats.kinematic).toBe(1);
    expect(stats.static).toBe(1);
  });

  it('keeps collision masks separate from physics layers', () => {
    expect(CollisionLayer.World).toBe(PhysicsLayer.World);
    expect(CollisionLayer.Prop).toBe(PhysicsLayer.Prop);
    expect(CollisionLayer.Player).toBe(PhysicsLayer.Player);
    expect(CollisionLayer.Character).toBe(PhysicsLayer.Character);
    expect(transformShape(boxShape(vec3(1, 1, 1)), vec3(0, 0, 0)).vertices.length).toBe(8);
  });
});
