import { describe, expect, it } from 'vitest';
import {
  BrushCollisionWorld,
  DamageSystem,
  EntityManager,
  Health,
  Hull,
  Resistances,
  Transform,
  boxShape,
  health,
  transformShape,
  vec3,
  type DamageEvent,
} from '../../engine';

function setup() {
  const entities = new EntityManager();
  const damage = new DamageSystem(entities);
  const actor = (x = 0, points = 100) =>
    entities
      .create('actor')
      .set(Health, health(points))
      .set(Transform, { position: vec3(x, 0, 0), yaw: 0 })
      .set(Hull, { halfExtents: vec3(0.4, 0.9, 0.4) });
  return { entities, damage, actor };
}

describe('DamageSystem', () => {
  it('removes health and reports death exactly once', () => {
    const { damage, actor } = setup();
    const target = actor();
    const deaths: DamageEvent[] = [];
    damage.onDeath.subscribe((event) => deaths.push(event));

    expect(damage.apply(target.id, { amount: 30, type: 'bullet' })).toMatchObject({ applied: 30, remaining: 70, killed: false });
    expect(damage.apply(target.id, { amount: 500, type: 'bullet' })).toMatchObject({ applied: 70, killed: true });
    expect(damage.apply(target.id, { amount: 10, type: 'bullet' })).toBeNull();
    expect(deaths).toHaveLength(1);
    expect(damage.isAlive(target.id)).toBe(false);
  });

  it('applies resistances, then modifiers in order', () => {
    const { damage, actor } = setup();
    const target = actor().set(Resistances, { fire: 0.5, poison: 0 });
    damage.setModifier('armour', (amount) => amount - 5);
    damage.setModifier('double', (amount) => amount * 2);
    expect(damage.apply(target.id, { amount: 30, type: 'fire' })!.applied).toBe(20);
    expect(damage.apply(target.id, { amount: 30, type: 'poison' })).toBeNull();
    damage.removeModifier('double');
    expect(damage.apply(target.id, { amount: 30, type: 'bullet' })!.applied).toBe(25);
  });

  it('ignores things without health and unknown ids', () => {
    const { damage, entities } = setup();
    expect(damage.apply(entities.create('rock').id, { amount: 1, type: 'bullet' })).toBeNull();
    expect(damage.apply(999, { amount: 1, type: 'bullet' })).toBeNull();
  });

  it('scales blast damage by distance and lets level geometry shield', () => {
    const { damage, actor } = setup();
    const collision = new BrushCollisionWorld();
    collision.add(transformShape(boxShape(vec3(0.2, 4, 4)), vec3(-1, 0, 0)));
    const close = actor(1);
    const further = actor(3);
    const shielded = actor(-2);
    const out = actor(8);
    damage.applyRadial(collision, vec3(0, 1, 0), 4, { amount: 100, type: 'explosive' });
    const left = (e: typeof close) => e.get(Health)!.current;
    expect(left(close)).toBeLessThan(left(further));
    expect(left(further)).toBeLessThan(100);
    expect(left(shielded)).toBe(100);
    expect(left(out)).toBe(100);
  });
});
