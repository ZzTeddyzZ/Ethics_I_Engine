import { describe, expect, it, vi } from 'vitest';
import { WeaponController, degToRad, dot, vec3, type WeaponDefinition } from '../../engine';
import { baton, launcher, pistol } from '../../game/weapons';
import { TICK, createRange } from './helpers';

const automatic: WeaponDefinition = {
  id: 'auto',
  name: 'Automatic',
  ammo: { magazine: 100, reserve: 0, reloadSeconds: 1 },
  primary: { fire: { behaviour: 'hitscan', damage: 1, range: 50 } as never, trigger: 'automatic', rate: 600 },
};

describe('hitscan', () => {
  it('damages what is aimed at, once per press', () => {
    const range = createRange();
    const target = range.dummy(vec3(0, 0, 10));
    range.press();
    range.run(1, { primaryHeld: true });
    expect(range.hp(target)).toBe(75);
    expect(range.controller.ammo).toEqual({ magazine: 11, reserve: 120 });
  });

  it('is stopped by walls and limited by range', () => {
    const range = createRange();
    const hidden = range.dummy(vec3(0, 0, 10));
    range.wall(vec3(0, 0, 5), vec3(4, 3, 0.2));
    range.press();
    expect(range.hp(hidden)).toBe(100);

    const far = createRange([{ ...automatic, primary: { ...automatic.primary, fire: { behaviour: 'hitscan', damage: 5, range: 8 } as never } }]);
    const beyond = far.dummy(vec3(0, 0, 10));
    far.press();
    expect(far.hp(beyond)).toBe(100);
  });

  it('loses damage with distance when falloff is set', () => {
    const range = createRange();
    const target = range.dummy(vec3(0, 0, 100));
    range.controller.tick({ alternatePressed: true }, range.aim, TICK);
    expect(100 - range.hp(target)).toBeCloseTo(22.5, 0);
  });
});

describe('timing and ammunition', () => {
  it.each([30, 60, 120, 240])('fires 600 rounds per minute at %d ticks per second', (rate) => {
    const range = createRange([automatic]);
    range.run(3, { primaryHeld: true }, 1 / rate);
    expect(100 - range.controller.ammo!.magazine).toBeGreaterThanOrEqual(30);
    expect(100 - range.controller.ammo!.magazine).toBeLessThanOrEqual(31);
  });

  it('fires once for a tap, even on an automatic weapon', () => {
    const range = createRange([automatic]);
    // Pressed and released between two ticks: never seen as held.
    range.controller.tick({ primaryPressed: true, primaryHeld: false }, range.aim, TICK);
    range.run(0.5);
    expect(range.controller.ammo!.magazine).toBe(99);
  });

  it('remembers a press made just before the weapon is ready', () => {
    const range = createRange();
    range.press();
    range.run(0.1);
    range.press();
    range.run(0.2);
    expect(range.controller.ammo!.magazine).toBe(10);
  });

  it('clicks when empty, reloads from the reserve and takes time', () => {
    const range = createRange();
    const empty = vi.fn();
    range.controller.onEmpty.subscribe(empty);
    for (let i = 0; i < 12; i++) {
      range.press();
      range.run(0.3);
    }
    expect(range.controller.ammo!.magazine).toBe(0);
    range.press();
    expect(empty).toHaveBeenCalledOnce();
    range.run(0.6);
    expect(range.controller.reloadProgress).toBeCloseTo(0.5, 1);
    range.press();
    expect(range.controller.ammo!.magazine).toBe(0);
    range.run(0.7);
    expect(range.controller.ammo).toEqual({ magazine: 12, reserve: 108 });
  });

  it('cancels a reload when switching, and reloads only what is missing', () => {
    const range = createRange();
    range.press();
    range.run(0.3);
    range.run(TICK, { reload: true });
    range.controller.select('baton');
    range.controller.select('pistol');
    range.run(2);
    expect(range.controller.ammo).toEqual({ magazine: 11, reserve: 120 });
    range.run(1.4, { reload: true });
    expect(range.controller.ammo).toEqual({ magazine: 12, reserve: 119 });
    expect(range.controller.reload()).toBe(false);
  });

  it('switches by id, by cycling and back to the last weapon', () => {
    const { controller } = createRange();
    expect(controller.select('launcher')).toBe(true);
    controller.cycle(1);
    expect(controller.current).toBe(baton);
    controller.cycle(1);
    expect(controller.current).toBe(pistol);
    controller.selectPrevious();
    expect(controller.current).toBe(baton);
    expect(controller.select('missing')).toBe(false);
  });

  it('spreads shots inside the cone, repeatably', () => {
    const shots = () => {
      const range = createRange([{ ...automatic, primary: { ...automatic.primary, spread: { degrees: 5 } } }]);
      const directions: ReturnType<typeof vec3>[] = [];
      range.armory.onTracer.subscribe(({ from, to }) => directions.push(vec3(to.x - from.x, to.y - from.y, to.z - from.z)));
      range.run(2, { primaryHeld: true });
      return directions;
    };
    const first = shots();
    expect(first).toEqual(shots());
    const cosines = first.map((d) => dot(d, vec3(0, 0, 1)) / Math.hypot(d.x, d.y, d.z));
    expect(Math.min(...cosines)).toBeGreaterThanOrEqual(Math.cos(degToRad(5)) - 1e-9);
    expect(Math.min(...cosines)).toBeLessThan(Math.cos(degToRad(3)));
  });

  it('rejects unusable definitions', () => {
    const { armory } = createRange();
    const broken = { ...automatic, primary: { ...automatic.primary, fire: { behaviour: 'beam' } } };
    expect(() => new WeaponController(armory, [broken], { colliders: () => [] })).toThrow(/unknown behaviour "beam"/);
    expect(() => new WeaponController(armory, [], { colliders: () => [] })).toThrow(/at least one/);
  });

  it('accepts new behaviours without changing the framework', () => {
    const range = createRange();
    const zap = vi.fn();
    range.armory.register('zap', zap);
    const weapon = { id: 'zapper', name: 'Zapper', primary: { fire: { behaviour: 'zap' }, trigger: 'single' as const, rate: 60 } };
    new WeaponController(range.armory, [weapon], { colliders: () => [] }).tick({ primaryPressed: true }, range.aim, TICK);
    expect(zap).toHaveBeenCalledOnce();
  });
});

describe('projectiles', () => {
  const fire = (range: ReturnType<typeof createRange>, pitch = 0) => {
    range.controller.select('launcher');
    range.run(0.5);
    range.press({ ...range.aim, pitch });
  };

  it('takes time to arrive, then damages directly and by splash', () => {
    const range = createRange();
    const struck = range.dummy(vec3(0, 0, 20), 500);
    const near = range.dummy(vec3(1.8, 0, 20), 500);
    const far = range.dummy(vec3(9, 0, 20), 500);
    fire(range);
    range.run(0.4);
    expect(range.hp(struck)).toBe(500);
    range.run(0.6);
    expect(range.hp(struck)).toBeLessThan(420);
    expect(range.hp(near)).toBeLessThan(500);
    expect(range.hp(near)).toBeGreaterThan(range.hp(struck));
    expect(range.hp(far)).toBe(500);
    expect(range.projectiles.projectiles).toHaveLength(0);
  });

  it('falls under gravity', () => {
    const range = createRange();
    fire(range);
    range.run(0.5);
    const [{ position }] = range.projectiles.projectiles;
    // s = g t² / 2 for the rocket's 6 m/s².
    expect(1.5 - position.y).toBeCloseTo(0.76, 1);
  });

  it('is shielded by level geometry, and does not tunnel through thin walls', () => {
    const range = createRange();
    const sheltered = range.dummy(vec3(0, 0, 11.5));
    range.wall(vec3(0, 0, 10), vec3(12, 6, 0.02));
    fire(range);
    range.run(2);
    expect(range.hp(sheltered)).toBe(100);
    expect(range.projectiles.projectiles).toHaveLength(0);
  });

  it('bounces a grenade and detonates it on a timer', () => {
    const range = createRange();
    range.wall(vec3(0, -1, 0), vec3(100, 1, 100));
    const blasts: number[] = [];
    range.projectiles.onDetonate.subscribe(({ projectile }) => blasts.push(projectile.age));
    range.controller.select('launcher');
    range.run(0.5);
    range.controller.tick({ alternatePressed: true }, range.aim, TICK);
    range.run(2.5);
    expect(blasts).toHaveLength(1);
    expect(blasts[0]).toBeGreaterThan(0.5);
    expect(blasts[0]).toBeLessThanOrEqual(2.2 + TICK);
  });

  it('spares its owner unless the splash says otherwise', () => {
    const range = createRange();
    const owner = range.dummy(vec3(0, 0, -30));
    const spec = launcher.primary.fire as never;
    range.wall(vec3(0, 0, -28), vec3(4, 4, 0.2));
    range.projectiles.spawn({ spec, position: vec3(0, 1, -29), direction: vec3(0, 0, 1), ownerId: owner.id, ignore: new Set(), mode: launcher.primary });
    range.run(0.2);
    expect(range.hp(owner)).toBe(100);
  });
});

describe('melee', () => {
  const swing = (range: ReturnType<typeof createRange>) => {
    range.controller.select('baton');
    range.run(0.3);
    range.press();
    range.run(0.2);
  };

  it('hits the nearest target in reach after the wind-up', () => {
    const range = createRange();
    const near = range.dummy(vec3(0.3, 0, 1.6));
    const next = range.dummy(vec3(-0.6, 0, 2.3));
    range.controller.select('baton');
    range.run(0.3);
    range.press();
    expect(range.hp(near)).toBe(100);
    range.run(0.1);
    expect(range.hp(near)).toBe(65);
    expect(range.hp(next)).toBe(100);
  });

  it('misses targets out of reach, behind, or behind a wall', () => {
    for (const position of [vec3(0, 0, 3.4), vec3(0, 0, -1.6), vec3(2, 0, 0)]) {
      const range = createRange();
      const target = range.dummy(position);
      swing(range);
      expect(range.hp(target), JSON.stringify(position)).toBe(100);
    }
    const range = createRange();
    const target = range.dummy(vec3(0, 0, 2));
    range.wall(vec3(0, 0, 1), vec3(3, 3, 0.1));
    swing(range);
    expect(range.hp(target)).toBe(100);
  });
});
