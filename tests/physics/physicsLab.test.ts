/** The physics laboratory as shipped, run without a browser. */
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  BrushCollisionWorld, CollisionLayer, DamageSystem, DestructionSystem, EntityManager, FirstPersonController, IDLE_COMMAND, Logger,
  MovingPlatforms, PhysicsService, PlayerPhysicsInteraction, WorldSystem, lengthOf, quatConjugate, quatRotate, sub, vec3,
  type Entity, type MoveCommand,
} from '../../engine';
import { facility } from '../../game/levels/facility';
import { PhysicsLabSystem } from '../../game/systems/PhysicsLab';

const TICK = 1 / 120;

async function open() {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const collision = new BrushCollisionWorld();
  const entities = new EntityManager();
  const world = new WorldSystem(collision, entities);
  const damage = new DamageSystem(entities);
  const physics = new PhysicsService({ renderer: { scene } as never, world, collision, entities });
  await physics.initialize({ logger: new Logger('test', 'error', () => {}) });
  const platforms = new MovingPlatforms(() => physics);
  const destruction = new DestructionSystem({ damage, entities, physics: () => physics.world });
  const controller = new FirstPersonController(collision, {}, CollisionLayer.All & ~CollisionLayer.Player);
  const player = entities.create('player', ['player']);
  let command: MoveCommand = { ...IDLE_COMMAND };
  const interaction = new PlayerPhysicsInteraction({
    controller, playerEntity: () => player.id, command: () => command, collision, entities, physics: () => physics.world,
  });
  interaction.initialize();
  const lab = new PhysicsLabSystem({ platforms, world, entities, collision, damage, physics });
  lab.initialize();
  world.loadLevel(facility);
  controller.teleport(vec3(0, 0, 163));

  const run = (seconds: number, next: Partial<MoveCommand> = {}, each?: () => void) => {
    for (let i = 0; i < Math.round(seconds / TICK); i++) {
      command = { ...IDLE_COMMAND, ...next, jumpPressed: i === 0 && !!next.jumpPressed };
      controller.tick(command, TICK);
      physics.fixedUpdate(TICK);
      interaction.fixedUpdate(TICK);
      platforms.fixedUpdate(TICK);
      lab.fixedUpdate();
      destruction.fixedUpdate(TICK);
      each?.();
    }
  };
  const named = (name: string): Entity => {
    const entity = entities.all.find((candidate) => candidate.name === name);
    if (!entity) throw new Error(`no entity "${name}"`);
    return entity;
  };
  const poseOf = (name: string) => physics.world.poseOf(physics.world.bodyOfEntity(named(name).id)!);
  const overlap = () => {
    const { position, halfExtents } = controller.motion;
    const push = collision.computePushOut(vec3(position.x, position.y + halfExtents.y, position.z), halfExtents, { mask: controller.mask });
    return push ? lengthOf(push) : 0;
  };
  const dispose = () => {
    physics.dispose();
    scene.dispose();
    engine.dispose();
  };
  return { collision, entities, damage, physics, controller, destruction, lab, run, named, poseOf, overlap, dispose };
}

let site: Awaited<ReturnType<typeof open>>;
beforeAll(async () => {
  site = await open();
  site.run(6);
}, 60000);
afterAll(() => site.dispose());

describe('physics laboratory', () => {
  it('settles with every loose object resting inside the room', () => {
    const lost = site.entities.all.flatMap((entity) => {
      const body = site.physics.world.bodyOfEntity(entity.id);
      if (body === undefined || site.physics.world.motionOf(body) !== 'dynamic') return [];
      const { x, y, z } = site.physics.world.poseOf(body).position;
      return y > 0 && y < 6 && Math.abs(x) < 86 && z > 159 && z < 231 ? [] : [`${entity.name} at ${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}`];
    });
    expect(lost).toEqual([]);
    expect(site.poseOf('stack top').position.y).toBeCloseTo(2.5, 1);
  });

  it('shows friction: concrete holds its crate and ice does not', () => {
    expect(site.poseOf('concrete slide crate').position.y).toBeGreaterThan(1);
    expect(site.poseOf('ice slide crate').position.y).toBeLessThan(0.8);
  });

  it('keeps joints within their limits', () => {
    expect(lengthOf(sub(site.poseOf('pendulum bob').position, vec3(20, 5.5, 166)))).toBeLessThan(3.1);
    expect(lengthOf(sub(site.poseOf('suspended crate').position, vec3(28, 5.5, 166)))).toBeLessThan(2.1);
    expect(site.poseOf('rail block').position.y).toBeCloseTo(1.6, 1);
  });

  it.each([
    ['rotor', 1], ['turntable 0.6 rad/s', 2], ['turntable -1.2 rad/s', 2], ['turntable 2.5 rad/s', 2], ['turntable 2.5 rad/s', 0],
    ['shuttle 1.5 m/s', 0.8], ['shuttle 3 m/s', 0.8], ['shuttle 5 m/s', 0.8], ['sliding bridge', 0.6],
  ])('carries the player on "%s", %d m from its centre', (name, offset) => {
    const start = site.poseOf(name).position;
    const top = Math.max(...site.physics.world.debugShapes().find(({ id }) => id === site.physics.world.bodyOfEntity(site.named(name).id))!.shapes[0].vertices.map((v) => v.y));
    site.controller.teleport(vec3(start.x + offset, top + 0.002, start.z));
    // Dropped onto a moving surface at a standstill, the player first skids to rest on it.
    site.run(1);
    const seen = () => {
      const pose = site.poseOf(name);
      return quatRotate(quatConjugate(pose.rotation), sub(site.controller.motion.position, pose.position));
    };
    const first = seen();
    let drift = 0;
    let airborne = 0;
    site.run(4, {}, () => {
      drift = Math.max(drift, lengthOf(sub(seen(), first)));
      airborne += site.controller.motion.ground ? 0 : 1;
    });
    expect(drift).toBeLessThan(0.01);
    expect(airborne).toBe(0);
  });

  it('starts the switched turntable under the player and stops it afterwards', () => {
    const turn = () => site.poseOf('switched turntable').rotation.y;
    const before = turn();
    site.run(1);
    expect(turn()).toBeCloseTo(before, 5);
    const { events } = site.physics.world.stats();
    site.controller.teleport(vec3(73, 0.302, 205));
    site.run(3);
    expect(Math.abs(turn() - before)).toBeGreaterThan(0.3);
    expect(site.physics.world.stats().events['trigger-enter']).toBe(events['trigger-enter'] + 1);
    site.controller.teleport(vec3(72, 0, 199.5));
    site.run(2);
    const stopped = turn();
    site.run(1);
    expect(turn()).toBeCloseTo(stopped, 5);
  });

  it('raises the elevator with the player on it', () => {
    site.controller.teleport(vec3(26, 0, 216.5));
    site.run(0.2);
    site.controller.teleport(vec3(26, 0.302, 210));
    let highest = 0;
    site.run(5, {}, () => (highest = Math.max(highest, site.controller.motion.position.y)));
    expect(highest).toBeGreaterThan(4);
  });

  it('lets the player push every annex box from eight sides and walk away', () => {
    const boxes = site.entities.withTag('chamber:boxes').map((entity) => entity.name);
    expect(boxes).toHaveLength(12);
    const stuck: string[] = [];
    let runs = 0;
    for (const name of boxes) {
      for (let side = 0; side < 8; side++) {
        site.lab.reset('boxes');
        site.run(0.1);
        const { position } = site.poseOf(name);
        const yaw = (side * Math.PI) / 4 + 0.2;
        // Alternate the corner aimed at.
        const aside = side % 2 ? 0.35 : -0.35;
        const start = vec3(
          position.x - Math.sin(yaw) * 1.9 + Math.cos(yaw) * aside, 0.01, position.z - Math.cos(yaw) * 1.9 - Math.sin(yaw) * aside,
        );
        site.controller.motion.position = start;
        if (site.overlap() > 0 || start.z < 160.5 || start.x > 84.5) continue;
        site.controller.teleport(start);
        runs++;
        const gait = [{}, { sprintHeld: true }, { crouchHeld: true }][side % 3];
        site.run(1.2, { forward: 1, yaw, ...gait });
        site.run(0.4, { forward: 1, right: aside > 0 ? -1 : 1, yaw, ...gait });
        const from = { ...site.controller.motion.position };
        site.run(0.5, { forward: 1, yaw: yaw + Math.PI, ...gait });
        const away = Math.hypot(site.controller.motion.position.x - from.x, site.controller.motion.position.z - from.z);
        if (away < 0.5 || site.overlap() > 0) stuck.push(`${name}, side ${side}`);
      }
    }
    expect(runs).toBeGreaterThan(60);
    expect(stuck).toEqual([]);
  }, 60000);

  it('breaks and blows up objects, then restores the chamber', () => {
    const crate = site.named('wood crate -6/200');
    site.damage.apply(crate.id, { amount: 200, type: 'bullet' });
    expect(site.destruction.liveFragments.length).toBe(8);
    const near = site.poseOf('target 3 m').position;
    expect(site.lab.explode(vec3(near.x - 1.5, 0.5, near.z))).toBeGreaterThan(0);
    const barrel = site.named('explosive barrel');
    site.damage.apply(barrel.id, { amount: 100, type: 'bullet' });
    site.run(0.1);
    expect(site.entities.get(barrel.id)).toBeUndefined();
    site.lab.reset('destruction');
    expect(site.named('wood crate -6/200').id).not.toBe(crate.id);
  });

  it('leaves nothing behind after repeated resets', () => {
    site.run(13);
    const count = () => ({ entities: site.entities.size, colliders: site.collision.size, ...(({ dynamic, kinematic, static: fixed, constraints }) => ({ dynamic, kinematic, fixed, constraints }))(site.physics.world.stats()) });
    site.lab.reset();
    const first = count();
    for (let i = 0; i < 3; i++) {
      site.run(0.2);
      site.lab.reset();
    }
    expect(count()).toEqual(first);
  });
});
