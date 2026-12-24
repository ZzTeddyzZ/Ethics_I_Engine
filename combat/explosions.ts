/**
 * Explosions: radial damage through the shared combat system, plus physical
 * impulses for bodies in range. Level geometry shields both, as it does for
 * projectile splash damage.
 */
import type { DamageEvent, DamageSystem } from './DamageSystem';
import { normalize, scale, sub, vec3, lengthOf, type Vec3 } from '../core/math';
import type { CollisionWorld } from '../physics/CollisionWorld';
import { CollisionLayer } from '../physics/CollisionWorld';
import type { EntityManager } from '../entities';
import type { PhysicsWorld } from '../physics/PhysicsWorld';

export interface ExplosionSpec {
  center: Vec3;
  radius: number;
  /** Damage at the centre, falling linearly to zero at the radius. */
  damage: number;
  /** Impulse, in N·s, at the centre, falling off the same way. */
  impulse: number;
  damageType?: string;
  sourceId?: number;
  /** Adds this share of upward push, for explosions on the ground. */
  upwardBias?: number;
}

export interface ExplosionDependencies {
  damage: DamageSystem;
  collision: CollisionWorld;
  entities: EntityManager;
  physics?: () => PhysicsWorld | undefined;
}

export interface ExplosionResult {
  damaged: DamageEvent[];
  pushed: number[];
}

export function applyExplosion(deps: ExplosionDependencies, spec: ExplosionSpec): ExplosionResult {
  const damaged = deps.damage.applyRadial(deps.collision, spec.center, spec.radius, {
    amount: spec.damage,
    type: spec.damageType ?? 'explosive',
    sourceId: spec.sourceId,
  });
  const pushed: number[] = [];
  const physics = deps.physics?.();
  if (!physics || spec.impulse <= 0) return { damaged, pushed };

  for (const entity of deps.entities.all) {
    const bodyId = physics.bodyOfEntity(entity.id);
    if (bodyId === undefined || physics.motionOf(bodyId) !== 'dynamic') continue;
    const at = physics.poseOf(bodyId).position;
    const offset = sub(at, spec.center);
    const distance = lengthOf(offset);
    if (distance >= spec.radius) continue;
    const blocked = deps.collision.raycast(spec.center, offset, distance, { mask: CollisionLayer.World }).fraction < 1;
    if (blocked) continue;
    const falloff = 1 - distance / spec.radius;
    const direction = normalize(vec3(offset.x, offset.y + (spec.upwardBias ?? 0.4), offset.z));
    physics.impulse(bodyId, scale(direction, spec.impulse * falloff), at);
    pushed.push(entity.id);
  }
  return { damaged, pushed };
}
