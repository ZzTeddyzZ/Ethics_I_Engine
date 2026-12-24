import {
  Armory,
  BrushCollisionWorld,
  CollisionLayer,
  ColliderRef,
  DamageSystem,
  EntityManager,
  Health,
  Hull,
  ProjectileSystem,
  Transform,
  WeaponController,
  boxShape,
  health,
  transformShape,
  vec3,
  type Aim,
  type ReadonlyVec3,
  type Triggers,
  type WeaponDefinition,
} from '../../engine';
import { LOADOUT } from '../../game/weapons';

export const TICK = 1 / 120;

/** An empty firing range: shooter at the origin, eye height 1.5, facing +Z. */
export function createRange(weapons: readonly WeaponDefinition[] = LOADOUT) {
  const collision = new BrushCollisionWorld();
  const entities = new EntityManager();
  const damage = new DamageSystem(entities);
  const projectiles = new ProjectileSystem(collision, damage);
  const armory = new Armory(collision, entities, damage, projectiles);
  const controller = new WeaponController(armory, weapons, { colliders: () => [] });
  const aim: Aim = { origin: vec3(0, 1.5, 0), yaw: 0, pitch: 0 };

  const wall = (position: ReadonlyVec3, size: ReadonlyVec3) =>
    collision.add(transformShape(boxShape(size), position));

  /** A damageable box 1 m square and 2 m tall standing at a position. */
  const dummy = (position: ReadonlyVec3, points = 100) => {
    const entity = entities.create('dummy', ['target']);
    const colliderId = collision.add(transformShape(boxShape(vec3(1, 2, 1)), position), {
      layer: CollisionLayer.Prop,
      entityId: entity.id,
    });
    entity
      .set(Transform, { position, yaw: 0 })
      .set(Hull, { halfExtents: vec3(0.5, 1, 0.5) })
      .set(ColliderRef, { colliderId })
      .set(Health, health(points));
    return entity;
  };

  const run = (seconds: number, triggers: Triggers = {}, tick = TICK, direction: Aim = aim) => {
    for (let i = 0; i < Math.round(seconds / tick); i++) {
      // Presses last one tick, as they do from real input.
      const pressed = i === 0;
      controller.tick(
        { ...triggers, primaryPressed: pressed && triggers.primaryPressed, alternatePressed: pressed && triggers.alternatePressed, reload: pressed && triggers.reload },
        direction,
        tick,
      );
      projectiles.fixedUpdate(tick);
    }
  };

  const press = (direction: Aim = aim) => {
    run(TICK, { primaryPressed: true, primaryHeld: true }, TICK, direction);
  };

  const hp = (entity: ReturnType<typeof dummy>) => entity.get(Health)!.current;

  return { collision, entities, damage, projectiles, armory, controller, aim, wall, dummy, run, press, hp };
}
