/**
 * Connects weapons to physics. Hitscan, melee and projectile attacks that strike
 * a physical body give it an impulse, and explosive splash pushes bodies in
 * range. Damage stays with the combat system; this module only adds momentum.
 */
import type { Armory } from './Armory';
import type { ProjectileSystem } from './ProjectileSystem';
import type { DamageSystem } from '../combat/DamageSystem';
import type { EntityManager } from '../entities';
import type { System } from '../core/System';
import type { CollisionWorld } from '../physics/CollisionWorld';
import { applyExplosion } from '../combat/explosions';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { scale, normalize, vec3 } from '../core/math';

export interface WeaponBridgeDependencies {
  armory: Armory;
  projectiles: ProjectileSystem;
  damage: DamageSystem;
  collision: CollisionWorld;
  entities: EntityManager;
  physics: () => PhysicsWorld | undefined;
}

export class WeaponPhysicsBridge implements System {
  readonly id = 'weapon-physics';
  readonly requires = ['physics'];
  private readonly unsubscribe: (() => void)[] = [];

  constructor(private readonly deps: WeaponBridgeDependencies) {}

  initialize(): void {
    const { armory, projectiles } = this.deps;
    this.unsubscribe.push(
      armory.onImpact.subscribe(({ entityId, direction, point, mode }) => {
        const impulse = (mode.fire as { impulse?: number }).impulse;
        const physics = this.deps.physics();
        if (!impulse || entityId === undefined || !direction || !physics) return;
        const bodyId = this.bodyOf(entityId);
        if (bodyId === undefined) return;
        physics.impulse(bodyId, scale(normalize(vec3(direction.x, direction.y, direction.z)), impulse), vec3(point.x, point.y, point.z));
      }),
      projectiles.onDetonate.subscribe(({ projectile, point }) => {
        const splash = projectile.spec.splash;
        if (!splash?.impulse) return;
        applyExplosion(
          { damage: this.deps.damage, collision: this.deps.collision, entities: this.deps.entities, physics: this.deps.physics },
          {
            center: point,
            radius: splash.radius,
            damage: 0,
            impulse: splash.impulse,
            upwardBias: splash.upwardBias,
            sourceId: projectile.ownerId,
          },
        );
      }),
    );
  }

  dispose(): void {
    for (const unsubscribe of this.unsubscribe.splice(0)) unsubscribe();
  }

  private bodyOf(entityId: number): number | undefined {
    return this.deps.physics()?.bodyOfEntity(entityId);
  }
}
