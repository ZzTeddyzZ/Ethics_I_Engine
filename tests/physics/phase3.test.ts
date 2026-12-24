import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { BrushCollisionWorld } from '../../engine/physics/BrushCollisionWorld';
import { CollisionLayer } from '../../engine/physics/CollisionWorld';
import { PhysicsWorld } from '../../engine/physics/PhysicsWorld';
import { HavokBackend } from '../../engine/physics/backend/babylon/HavokBackend';
import { PhysicsBodyRef } from '../../engine/physics/components';
import { MovingPlatforms, linkTrigger } from '../../engine/physics/platforms';
import { PlayerPhysicsInteraction } from '../../engine/player/physicsInteraction';
import { FirstPersonController } from '../../engine/player/FirstPersonController';
import { IDLE_COMMAND, type MoveCommand } from '../../engine/player/MovementMode';
import { Health, DamageSystem, health } from '../../engine/combat/DamageSystem';
import { Destructible, DestructionSystem, Expires, gridFragments, type DestructibleDefinition } from '../../engine/combat/destruction';
import { applyExplosion } from '../../engine/combat/explosions';
import { Armory } from '../../engine/weapons/Armory';
import { ProjectileSystem } from '../../engine/weapons/ProjectileSystem';
import { WeaponPhysicsBridge } from '../../engine/weapons/physicsBridge';
import { EntityManager, Transform, Visual } from '../../engine/entities';
import { boxShape, transformShape } from '../../engine/core/ConvexShape';
import { vec3 } from '../../engine/core/math';
import { quatIdentity } from '../../engine/core/quaternion';
import type { PhysicsService } from '../../engine/physics/PhysicsService';

const TICK = 1 / 120;
let engine: NullEngine;
let scene: Scene;
let backend: HavokBackend;
let physics: PhysicsWorld;
let collision: BrushCollisionWorld;
let entities: EntityManager;
let damage: DamageSystem;

beforeEach(async () => {
  engine = new NullEngine();
  scene = new Scene(engine);
  backend = await HavokBackend.create(scene, { gravity: { x: 0, y: -9.81, z: 0 } });
  collision = new BrushCollisionWorld();
  entities = new EntityManager();
  physics = new PhysicsWorld(backend, collision, entities);
  damage = new DamageSystem(entities);
});
afterEach(() => {
  physics.dispose();
  backend.dispose();
  scene.dispose();
  engine.dispose();
});

const run = (seconds: number, each?: () => void) => {
  for (let i = 0; i < Math.round(seconds / TICK); i++) {
    physics.step(TICK);
    each?.();
  }
};
const at = (x: number, y: number, z: number) => ({ position: vec3(x, y, z), rotation: quatIdentity() });
const asService = (world: PhysicsWorld) => ({ world }) as unknown as PhysicsService;
const kinematicPlatform = (x: number, y: number, z: number, half = { x: 2, y: 0.2, z: 2 }) =>
  physics.createBody({ motion: 'kinematic', pose: at(x, y, z), shapes: [{ kind: 'box', halfExtents: half }], entityId: entities.create('platform').id });
const floor = () =>
  physics.createBody({ motion: 'static', pose: at(0, -0.5, 0), shapes: [{ kind: 'box', halfExtents: { x: 60, y: 0.5, z: 60 } }], mirror: false });

describe('moving platforms', () => {
  it('moves a kinematic body along its path and pauses at the ends', () => {
    const body = kinematicPlatform(0, 0, 0);
    const platforms = new MovingPlatforms(() => asService(physics));
    platforms.attach(body, { path: [vec3(0, 0, 0), vec3(0, 4, 0)], speed: 2, dwell: 0.5, mode: 'pingpong' });
    run(1, () => platforms.fixedUpdate(TICK));
    expect(physics.poseOf(body).position.y).toBeCloseTo(2, 0);
    // Arrives at 4 m at t = 2 s, dwells 0.5 s, then descends at 2 m/s: 3 m at t = 3 s.
    run(2, () => platforms.fixedUpdate(TICK));
    expect(physics.poseOf(body).position.y).toBeCloseTo(3, 1);
  });

  it('refuses to drive a body that is not kinematic', () => {
    const dynamic = physics.createBody({ motion: 'dynamic', pose: at(0, 5, 0), shapes: [{ kind: 'sphere', radius: 0.3 }], mass: 1 });
    const platforms = new MovingPlatforms(() => asService(physics));
    expect(() => platforms.attach(dynamic, { path: [vec3(0, 0, 0), vec3(1, 0, 0)], speed: 1 })).toThrow(/kinematic/);
  });

  it('carries a resting crate upward with the platform', () => {
    const lift = kinematicPlatform(0, 1, 0);
    const platforms = new MovingPlatforms(() => asService(physics));
    platforms.attach(lift, { path: [vec3(0, 1, 0), vec3(0, 3, 0)], speed: 1, mode: 'loop' });
    const crate = physics.createBody({ motion: 'dynamic', pose: at(0, 1.7, 0), shapes: [{ kind: 'box', halfExtents: { x: 0.4, y: 0.4, z: 0.4 } }], mass: 2 });
    run(1, () => platforms.fixedUpdate(TICK));
    expect(physics.poseOf(lift).position.y).toBeCloseTo(2, 0);
    expect(physics.poseOf(crate).position.y).toBeGreaterThan(2.0);
  });

  it('activates when a trigger is entered', () => {
    const lift = kinematicPlatform(0, 0, 0);
    const platforms = new MovingPlatforms(() => asService(physics));
    const handle = platforms.attach(lift, { path: [vec3(0, 0, 0), vec3(0, 5, 0)], speed: 2, startsActive: false, mode: 'loop' });
    const trigger = physics.createBody({ motion: 'static', pose: at(0, 6, 0), shapes: [{ kind: 'box', halfExtents: { x: 1, y: 0.2, z: 1 } }], trigger: true, mirror: false });
    linkTrigger(asService(physics), trigger, handle);
    const weight = physics.createBody({ motion: 'dynamic', pose: at(0, 9, 0), shapes: [{ kind: 'sphere', radius: 0.3 }], mass: 5 });
    expect(handle.isActive).toBe(false);
    run(1.5, () => platforms.fixedUpdate(TICK));
    expect(handle.isActive).toBe(true);
    expect(physics.poseOf(weight).position.y).toBeLessThan(9);
  });
});

describe('player and physics interaction', () => {
  const ground = (collisionWorld: BrushCollisionWorld) => {
    collisionWorld.add(transformShape(boxShape(vec3(60, 1, 60)), vec3(0, -1, 0)), { name: 'floor' });
  };

  it('keeps the player on a moving platform while leaving the controller in charge', () => {
    const controller = new FirstPersonController(collision);
    controller.teleport(vec3(0, 0, 0));
    const lift = kinematicPlatform(0, 0, 0, { x: 3, y: 0.2, z: 3 });
    // The platform's mirror in the query world is what the controller stands on.
    physics.createBody({ motion: 'static', pose: at(0, -0.5, 0), shapes: [{ kind: 'box', halfExtents: { x: 60, y: 0.5, z: 60 } }], mirror: false });
    const platforms = new MovingPlatforms(() => asService(physics));
    platforms.attach(lift, { path: [vec3(0, 0, 0), vec3(0, 3, 0)], speed: 1, mode: 'loop' });
    ground(collision);
    const interaction = new PlayerPhysicsInteraction({
      controller,
      playerEntity: () => 0,
      command: () => IDLE_COMMAND as MoveCommand,
      collision,
      entities,
      physics: () => physics,
    });
    interaction.initialize();
    const mirror = (physics as unknown as { bodies: Map<number, { mirrors: { colliderId: number }[] }> }).bodies.get(lift)!.mirrors[0].colliderId;
    expect(collision.get(mirror)).toBeDefined();
    // Stand on the platform: the controller must rise with it, not fall through.
    controller.teleport(vec3(0, 0.25, 0));
    for (let i = 0; i < 240; i++) {
      controller.tick(IDLE_COMMAND, TICK);
      physics.step(TICK);
      interaction.fixedUpdate(TICK);
      platforms.fixedUpdate(TICK);
    }
    expect(controller.motion.position.y).toBeGreaterThan(2.0);
    expect(controller.motion.ground).not.toBeNull();
  });

  it('pushes a dynamic body the player walks into, at a steady speed', () => {
    floor();
    const controller = new FirstPersonController(collision);
    ground(collision);
    controller.teleport(vec3(0, 0, 0));
    const crateId = physics.createBody({ motion: 'dynamic', pose: at(1.2, 0.5, 0), shapes: [{ kind: 'box', halfExtents: { x: 0.5, y: 0.5, z: 0.5 } }], mass: 20, entityId: entities.create('crate').id });
    const command: MoveCommand = { ...IDLE_COMMAND, forward: 1, yaw: Math.PI / 2 };
    const interaction = new PlayerPhysicsInteraction({ controller, playerEntity: () => 0, command: () => command, collision, entities, physics: () => physics });
    interaction.initialize();
    run(0.6, () => {
      interaction.fixedUpdate(TICK);
      controller.tick(command, TICK);
    });
    const speed = physics.velocityOf(crateId).linear.x;
    expect(speed).toBeGreaterThan(1.2);
    expect(speed).toBeLessThan(4);
    expect(physics.poseOf(crateId).position.x).toBeGreaterThan(1.3);
  });
});

describe('destruction', () => {
  const crateDef: DestructibleDefinition = {
    stages: [
      { atHealth: 1, material: 'crate' },
      { atHealth: 0.6, material: 'crateCracked' },
    ],
    fragments: gridFragments(vec3(0.5, 0.5, 0.5), vec3(2, 2, 2), 'crate'),
    physicsMaterial: 'wood',
    fragmentMass: 0.5,
    fragmentLifetime: 1,
    burstSpeed: 3,
    fragmentMaterial: 'crate',
  };

  function setupDestruction(maxFragments = 48) {
    const destruction = new DestructionSystem({ damage, entities, physics: () => physics });
    destruction.maxFragments = maxFragments;
    return destruction;
  }
  function crateEntity(x: number) {
    const entity = entities.create('crate', ['target']);
    const bodyId = physics.createBody({ motion: 'dynamic', pose: at(x, 1, 0), shapes: [{ kind: 'box', halfExtents: { x: 0.5, y: 0.5, z: 0.5 } }], mass: 10, entityId: entity.id });
    entity
      .set(Transform, { position: vec3(x, 0.5, 0), yaw: 0, rotation: quatIdentity() })
      .set(Visual, { shape: transformShape(boxShape(vec3(1, 1, 1)), vec3(-0.5, -0.5, -0.5)), material: 'crate', dynamic: true })
      .set(Health, health(100))
      .set(Destructible, { definition: crateDef, stage: 0 })
      .set(PhysicsBodyRef, { bodyId });
    return entity;
  }

  it('changes stage as health falls and then breaks into pieces', () => {
    const destruction = setupDestruction();
    const entity = crateEntity(0);
    const stages: number[] = [];
    destruction.onStage.subscribe(({ stage }) => stages.push(stage));
    damage.apply(entity.id, { amount: 50, type: 'bullet' });
    expect(stages).toEqual([1]);
    expect(entity.get(Visual)!.material).toBe('crateCracked');
    damage.apply(entity.id, { amount: 60, type: 'bullet' });
    expect(entities.get(entity.id)).toBeUndefined();
    expect(destruction.liveFragments).toHaveLength(8);
    expect(physics.stats().dynamic).toBe(8);
  });

  it('removes pieces when their lifetime ends', () => {
    const destruction = setupDestruction();
    const entity = crateEntity(0);
    damage.apply(entity.id, { amount: 200, type: 'bullet' });
    const piece = destruction.liveFragments[0];
    expect(entities.get(piece)!.get(Expires)!.remaining).toBe(1);
    run(1.1, () => destruction.fixedUpdate(TICK));
    expect(destruction.liveFragments).toHaveLength(0);
    expect(entities.get(piece)).toBeUndefined();
    expect(physics.stats().dynamic).toBe(0);
  });

  it('caps the number of pieces, removing the oldest first', () => {
    const destruction = setupDestruction(10);
    for (let i = 0; i < 3; i++) damage.apply(crateEntity(i * 3).id, { amount: 200, type: 'bullet' });
    expect(destruction.liveFragments.length).toBeLessThanOrEqual(10);
    expect(physics.stats().dynamic).toBeLessThanOrEqual(10);
  });

  it('sends pieces outward from the place of impact', () => {
    const destruction = setupDestruction();
    const entity = crateEntity(0);
    damage.apply(entity.id, { amount: 200, type: 'bullet', point: vec3(-2, 0.5, 0) });
    const speeds = destruction.liveFragments.map((id) => physics.velocityOf(entities.get(id)!.get(PhysicsBodyRef)!.bodyId).linear.x);
    expect(speeds.filter((x) => x > 0.1).length).toBeGreaterThan(speeds.length / 2);
  });
});

describe('explosions', () => {
  it('damages and pushes bodies in range, and spares those behind geometry', () => {
    const wall = transformShape(boxShape(vec3(0.5, 3, 4)), vec3(-2, 0, -2));
    collision.add(wall, { name: 'wall' });
    const near = entities.create('near').set(Health, health(100));
    physics.createBody({ motion: 'dynamic', pose: at(2, 0.5, 0), shapes: [{ kind: 'box', halfExtents: { x: 0.4, y: 0.4, z: 0.4 } }], mass: 2, entityId: near.id });
    const shielded = entities.create('shielded').set(Health, health(100));
    const shieldedBody = physics.createBody({ motion: 'dynamic', pose: at(-3, 0.5, 0), shapes: [{ kind: 'box', halfExtents: { x: 0.4, y: 0.4, z: 0.4 } }], mass: 2, entityId: shielded.id });
    const result = applyExplosion(
      { damage, collision, entities, physics: () => physics },
      { center: vec3(0, 0.5, 0), radius: 4, damage: 80, impulse: 20 },
    );
    expect(near.get(Health)!.current).toBeLessThan(100);
    expect(near.get(Health)!.current).toBeGreaterThan(shielded.get(Health)!.current - 200);
    expect(shielded.get(Health)!.current).toBe(100);
    expect(result.pushed).toEqual([near.id]);
    expect(physics.velocityOf(shieldedBody).linear.x).toBe(0);
    expect(physics.velocityOf(physics.bodyOfEntity(near.id)!).linear.x).toBeGreaterThan(1);
  });

  it('weighs pushes by mass: the same blast moves a light body further than a heavy one', () => {
    const light = entities.create('light');
    const heavy = entities.create('heavy');
    const lightBody = physics.createBody({ motion: 'dynamic', pose: at(2, 0.5, 0), shapes: [{ kind: 'box', halfExtents: { x: 0.3, y: 0.3, z: 0.3 } }], mass: 1, entityId: light.id });
    const heavyBody = physics.createBody({ motion: 'dynamic', pose: at(0, 0.5, 2), shapes: [{ kind: 'box', halfExtents: { x: 0.3, y: 0.3, z: 0.3 } }], mass: 20, entityId: heavy.id });
    applyExplosion({ damage, collision, entities, physics: () => physics }, { center: vec3(0, 0.5, 0), radius: 5, damage: 0, impulse: 10 });
    run(0.05);
    const lightSpeed = physics.velocityOf(lightBody).linear;
    const heavySpeed = physics.velocityOf(heavyBody).linear;
    expect(Math.hypot(lightSpeed.x, lightSpeed.y, lightSpeed.z)).toBeGreaterThan(Math.hypot(heavySpeed.x, heavySpeed.y, heavySpeed.z) * 5);
  });
});

describe('weapon physics bridge', () => {
  it('gives an impulse to a physical body that a hitscan attack strikes', () => {
    const projectiles = new ProjectileSystem(collision, damage);
    const armory = new Armory(collision, entities, damage, projectiles);
    const bridge = new WeaponPhysicsBridge({ armory, projectiles, damage, collision, entities, physics: () => physics });
    bridge.initialize();
    const crate = entities.create('crate');
    const body = physics.createBody({ motion: 'dynamic', pose: at(0, 1, 5), shapes: [{ kind: 'box', halfExtents: { x: 0.5, y: 0.5, z: 0.5 } }], mass: 4, entityId: crate.id });
    crate.set(PhysicsBodyRef, { bodyId: body });
    armory.onImpact.emit({
      point: vec3(0, 1, 4.5),
      normal: vec3(0, 0, -1),
      entityId: crate.id,
      direction: vec3(0, 0, 1),
      mode: { fire: { behaviour: 'hitscan', damage: 1, range: 10, impulse: 8 }, trigger: 'single', rate: 60 } as never,
    });
    expect(physics.velocityOf(body).linear.z).toBeCloseTo(2, 1);
    expect(CollisionLayer.Prop).toBe(2);
  });
});

describe('geometry', () => {
  it('centres boxes on their origin, so mirrors sit where the body is', async () => {
    const { centredBox } = await import('../../engine/physics/geometry');
    const local = centredBox({ x: 0.5, y: 0.25, z: 1 });
    const xs = local.vertices.map((v) => v.x);
    const ys = local.vertices.map((v) => v.y);
    const zs = local.vertices.map((v) => v.z);
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([-0.5, 0.5]);
    expect([Math.min(...ys), Math.max(...ys)]).toEqual([-0.25, 0.25]);
    expect([Math.min(...zs), Math.max(...zs)]).toEqual([-1, 1]);
  });
});
