import {
  Armory,
  BrushCollisionWorld,
  ColliderRef,
  CollisionLayer,
  DamageSystem,
  EnemySystem,
  EntityManager,
  Health,
  Hull,
  ProjectileSystem,
  Team,
  Transform,
  boxShape,
  health,
  transformShape,
  vec3,
  type ConvexShape,
  type ReadonlyVec3,
} from '../../engine';

export const TICK = 1 / 120;

export const box = (x: number, z: number, width: number, depth: number, height = 3): ConvexShape =>
  transformShape(boxShape(vec3(width, height, depth)), vec3(x, 0, z));

/** A walled 40 m square arena with optional obstacles. */
export function createArena(obstacles: ConvexShape[] = [], navigation = true) {
  const collision = new BrushCollisionWorld();
  collision.add(transformShape(boxShape(vec3(40, 1, 40)), vec3(0, -1, 0)), { name: 'floor' });
  for (const [x, z, w, d] of [[0, 20.5, 42, 1], [0, -20.5, 42, 1], [20.5, 0, 1, 40], [-20.5, 0, 1, 40]]) {
    collision.add(box(x, z, w, d), { name: 'boundary' });
  }
  obstacles.forEach((shape, i) => collision.add(shape, { name: `obstacle ${i}` }));

  const entities = new EntityManager();
  const damage = new DamageSystem(entities);
  const projectiles = new ProjectileSystem(collision, damage);
  const armory = new Armory(collision, entities, damage, projectiles);
  const enemies = new EnemySystem({ entities, collision, damage, armory });
  if (navigation) enemies.buildNavigation({ min: vec3(-20, -0.5, -20), max: vec3(20, 2.4, 20) });

  const run = (seconds: number, each?: () => void) => {
    for (let i = 0; i < Math.round(seconds / TICK); i++) {
      enemies.fixedUpdate(TICK);
      projectiles.fixedUpdate(TICK);
      each?.();
    }
  };

  /** A stand-in for the player that tests can move around. */
  const player = (at: ReadonlyVec3, points = 1000) => {
    const entity = entities.create('player', ['player']);
    const shape = (p: ReadonlyVec3) => transformShape(boxShape(vec3(0.8, 1.8, 0.8)), p);
    const colliderId = collision.add(shape(at), { layer: CollisionLayer.Player, entityId: entity.id });
    entity
      .set(Transform, { position: at, yaw: 0 })
      .set(Hull, { halfExtents: vec3(0.4, 0.9, 0.4) })
      .set(ColliderRef, { colliderId })
      .set(Health, health(points))
      .set(Team, 'player');
    const move = (p: ReadonlyVec3) => {
      entity.set(Transform, { position: p, yaw: 0 });
      collision.update(colliderId, shape(p));
    };
    return { entity, move, hp: () => entity.get(Health)!.current };
  };

  return { collision, entities, damage, projectiles, enemies, run, player };
}
