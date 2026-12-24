/** The built-in ways of attacking. */
import { areAllies, entityCenter, Health } from '../combat';
import { clamp, degToRad, dot, lengthOf, normalize, sub, vec3 } from '../core/math';
import { ColliderRef, Hull, Transform, type Entity } from '../entities';
import { CollisionLayer, type ColliderId } from '../physics';
import type { Attack, Armory, FireBehaviour } from './Armory';
import type { HitscanSpec, MeleeSpec, ProjectileSpec } from './types';

export const hitscan: FireBehaviour<HitscanSpec> = (spec, attack, armory) => {
  for (let pellet = 0; pellet < (spec.pellets ?? 1); pellet++) {
    const direction = attack.scatter();
    const trace = armory.collision.raycast(attack.origin, direction, spec.range, {
      ignore: attack.ignore,
    });
    armory.onTracer.emit({ from: attack.origin, to: trace.position, attack });
    if (!trace.collider) continue;

    const entityId = trace.collider.entityId;
    armory.onImpact.emit({ point: trace.position, normal: trace.normal, entityId, mode: attack.mode, direction });
    if (entityId === undefined) continue;
    armory.damage.apply(entityId, {
      amount: spec.damage * falloffAt(spec, trace.distance),
      type: spec.damageType ?? 'bullet',
      sourceId: attack.ownerId,
      point: trace.position,
      direction,
    });
  }
};

export function falloffAt({ falloff }: HitscanSpec, distance: number): number {
  if (!falloff || distance <= falloff.start) return 1;
  const span = Math.max(1e-6, falloff.end - falloff.start);
  return 1 - (1 - falloff.minimum) * clamp((distance - falloff.start) / span, 0, 1);
}

export const projectile: FireBehaviour<ProjectileSpec> = (spec, attack, armory) => {
  const direction = attack.scatter();
  armory.projectiles.spawn({
    spec,
    position: attack.origin,
    direction,
    ownerId: attack.ownerId,
    ignore: attack.ignore,
    mode: attack.mode,
  });
};

export const melee: FireBehaviour<MeleeSpec> = (spec, attack, armory) => {
  const target = meleeTarget(spec, attack, armory);
  if (!target) {
    // A swing that meets only scenery still makes a mark.
    const wall = armory.collision.raycast(attack.origin, attack.direction, spec.range, {
      ignore: attack.ignore,
    });
    if (wall.collider) {
      armory.onImpact.emit({ point: wall.position, normal: wall.normal, mode: attack.mode });
    }
    return;
  }
  armory.onImpact.emit({ point: target.point, normal: null, entityId: target.entity.id, mode: attack.mode, direction: attack.direction });
  armory.damage.apply(target.entity.id, {
    amount: spec.damage,
    type: spec.damageType ?? 'melee',
    sourceId: attack.ownerId,
    point: target.point,
    direction: attack.direction,
  });
};

/** The nearest living, visible target within reach and inside the arc. */
function meleeTarget(spec: MeleeSpec, attack: Attack, armory: Armory) {
  const { origin } = attack;
  const limit = Math.cos(degToRad(spec.arc / 2));
  const forward = normalize(vec3(attack.direction.x, 0, attack.direction.z));
  let best: { entity: Entity; point: ReturnType<typeof vec3>; distance: number } | null = null;

  for (const entity of armory.entities.withComponents(Health, Transform)) {
    if (entity.id === attack.ownerId || entity.get(Health)!.current <= 0) continue;
    if (attack.ownerId !== undefined && areAllies(armory.entities.get(attack.ownerId), entity)) continue;
    const base = entity.get(Transform)!.position;
    const middle = entityCenter(entity)!;
    const top = base.y + (middle.y - base.y) * 2;
    // Reach for the part of the target nearest the attacker's eye height.
    const point = vec3(base.x, clamp(origin.y - 0.4, base.y, top), base.z);
    const offset = sub(point, origin);
    const flat = vec3(offset.x, 0, offset.z);
    const width = entity.get(Hull)?.halfExtents.x ?? 0.4;
    const distance = lengthOf(offset) - width;
    if (distance > spec.range || (best && distance >= best.distance)) continue;
    if (lengthOf(flat) > width && dot(normalize(flat), forward) < limit) continue;

    const own = entity.get(ColliderRef)?.colliderId;
    const ignore = new Set<ColliderId>(attack.ignore);
    if (own !== undefined) ignore.add(own);
    const sight = armory.collision.raycast(origin, offset, lengthOf(offset), {
      mask: CollisionLayer.World | CollisionLayer.Prop,
      ignore,
    });
    if (sight.fraction < 1) continue;
    best = { entity, point, distance };
  }
  return best;
}
