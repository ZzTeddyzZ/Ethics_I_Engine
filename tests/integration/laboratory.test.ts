import { describe, expect, it } from 'vitest';
import {
  BrushCollisionWorld,
  ColliderRef,
  EntityManager,
  FirstPersonController,
  IDLE_COMMAND,
  WorldSystem,
  degToRad,
  vec3,
  validateLevel,
} from '../../engine';
import { laboratory } from '../../game/levels/laboratory';
import { parseSettings, DEFAULT_SETTINGS } from '../../game/configuration/settings';
import { run } from '../movement/helpers';

function load() {
  const collision = new BrushCollisionWorld();
  const world = new WorldSystem(collision, new EntityManager());
  world.loadLevel(laboratory);
  return { collision, world };
}

function controllerAt(x: number, y: number, z: number) {
  const { collision } = load();
  const controller = new FirstPersonController(collision);
  controller.teleport(vec3(x, y, z));
  run(controller, 0.1);
  return controller;
}

describe('laboratory level', () => {
  it('is valid and survives serialization', () => {
    expect(validateLevel(laboratory)).toEqual([]);
    expect(JSON.parse(JSON.stringify(laboratory))).toEqual(laboratory);
  });

  it('puts every spawn point in free space on solid ground', () => {
    const { collision, world } = load();
    for (const { id, position } of laboratory.spawns) {
      const controller = new FirstPersonController(collision);
      controller.teleport(world.spawn(id).position);
      run(controller, 0.2);
      expect(controller.motion.ground, id).not.toBeNull();
      expect(controller.motion.position.x, id).toBeCloseTo(position.x, 1);
      expect(controller.motion.position.y, id).toBeCloseTo(position.y, 1);
    }
  });

  it('exposes targets as entities with colliders', () => {
    const { collision, world } = load();
    const targets = world.entities.withTag('target');
    expect(targets).toHaveLength(9);
    const { colliderId } = targets[0].get(ColliderRef)!;
    expect(collision.get(colliderId)?.entityId).toBe(targets[0].id);
    world.entities.destroy(targets[0].id);
    expect(collision.get(colliderId)).toBeUndefined();
  });

  it('removes everything on unload, and keeps the old level if a new one is invalid', () => {
    const { collision, world } = load();
    expect(() => world.loadLevel({ ...laboratory, spawns: [] })).toThrow(/no spawn points/);
    expect(world.level?.definition.id).toBe('laboratory');
    world.unloadLevel();
    expect(collision.size).toBe(0);
    expect(world.entities.size).toBe(0);
  });

  it('lets the player climb the stairs and the ramp to the platforms', () => {
    for (const x of [-18, 18]) {
      const controller = controllerAt(x, 0, -11);
      run(controller, 1.8, { forward: 1 });
      expect(controller.motion.position.y).toBeCloseTo(3, 1);
      expect(controller.motion.ground).not.toBeNull();
    }
  });

  it('lets the player cross the bridge', () => {
    const controller = controllerAt(-15, 3, 2);
    run(controller, 4.5, { forward: 1, yaw: degToRad(90) });
    expect(controller.motion.position.x).toBeGreaterThan(14);
    expect(controller.motion.position.y).toBeCloseTo(3, 1);
  });

  it('lets the player walk the whole corridor', () => {
    const controller = controllerAt(-3, 0, 11.75);
    const legs: [yaw: number, seconds: number][] = [[-90, 3.6], [0, 0.6], [90, 2.8], [0, 0.6], [-90, 2.8], [0, 1]];
    for (const [yaw, seconds] of legs) run(controller, seconds, { forward: 1, yaw: degToRad(yaw) });
    expect(controller.motion.position.z).toBeGreaterThan(20);
    expect(controller.motion.position.y).toBeCloseTo(0, 1);
  });

  it('lets the player make the marked 4 m jump to the corridor roof', () => {
    const controller = controllerAt(-23.5 + 2, 3, 0);
    while (controller.motion.position.z < 6.1) run(controller, 1 / 120, { forward: 1 });
    controller.tick({ ...IDLE_COMMAND, forward: 1, jumpPressed: true, jumpHeld: true }, 1 / 120);
    run(controller, 0.7, { forward: 1 });
    expect(controller.motion.ground?.collider.name).toContain('corridor roof');
  });

  it('keeps labels truthful: steps, slopes and clearances behave as marked', () => {
    const walkOnto = (x: number, z: number): number => {
      const controller = controllerAt(x, 0, z);
      run(controller, 0.55, { forward: 1 });
      return controller.motion.position.y;
    };
    expect(walkOnto(8, -17.5)).toBeCloseTo(0.25, 1);
    expect(walkOnto(11.4, -17.5)).toBeCloseTo(0.45, 1);
    expect(walkOnto(14.8, -17.5)).toBeCloseTo(0, 1);

    const throughPassage = (x: number): number => {
      const controller = controllerAt(x, 0, -24);
      run(controller, 1, { forward: 1 });
      return controller.motion.position.z;
    };
    expect(throughPassage(-10)).toBeGreaterThan(-20);
    expect(throughPassage(-15)).toBeLessThan(-22);
    expect(throughPassage(8.15)).toBeGreaterThan(-20);
    expect(throughPassage(22)).toBeGreaterThan(-20.8);
    expect(throughPassage(26)).toBeLessThan(-22);
  });
});

describe('random play', () => {
  /** Small deterministic generator, so a failure can be reproduced from its seed. */
  const random = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('never escapes or gets embedded (seed %d)', (seed) => {
    const next = random(seed * 7919);
    const { collision } = load();
    const controller = new FirstPersonController(collision);
    controller.teleport(vec3(0, 0, -25));
    for (let i = 0; i < 250; i++) {
      run(controller, 0.2 + next() * 0.4, {
        forward: next() < 0.8 ? 1 : -1,
        right: Math.round(next() * 2 - 1),
        yaw: next() * Math.PI * 2,
        jumpPressed: next() < 0.4,
      });
      const { position, halfExtents } = controller.motion;
      const center = vec3(position.x, position.y + halfExtents.y, position.z);
      const where = `after move ${i} at ${JSON.stringify(position)}`;
      expect(collision.computePushOut(center, halfExtents), where).toBeNull();
      expect(position.y, where).toBeGreaterThan(-0.01);
      expect(Math.max(Math.abs(position.x), Math.abs(position.z)), where).toBeLessThan(30);
    }
  });
});

describe('settings', () => {
  it('repairs missing, damaged and out-of-range data', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings({ sensitivity: 'fast', fieldOfView: 900, invertY: 1 })).toMatchObject({
      sensitivity: DEFAULT_SETTINGS.sensitivity,
      fieldOfView: 100,
      invertY: false,
    });
  });
});
