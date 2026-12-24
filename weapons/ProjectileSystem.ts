import type { DamageSystem } from '../combat';
import { addScaled, clone, dot, scale, vec3, type ReadonlyVec3, type Vec3 } from '../core/math';
import { Signal } from '../core/Signal';
import type { System } from '../core/System';
import type { ColliderId, CollisionWorld } from '../physics';
import type { FireMode, ProjectileSpec } from './types';

export interface ProjectileLaunch {
  readonly spec: ProjectileSpec;
  readonly position: ReadonlyVec3;
  readonly direction: ReadonlyVec3;
  readonly ownerId?: number;
  readonly ignore: ReadonlySet<ColliderId>;
  readonly mode: FireMode;
}

export interface Projectile extends Omit<ProjectileLaunch, 'position' | 'direction'> {
  readonly id: number;
  position: Vec3;
  velocity: Vec3;
  age: number;
  bounces: number;
}

/** Simulates projectiles as small swept boxes, so that none tunnel. */
export class ProjectileSystem implements System {
  readonly id = 'projectiles';
  readonly onSpawn = new Signal<Projectile>();
  readonly onDetonate = new Signal<{ projectile: Projectile; point: ReadonlyVec3 }>();
  readonly onRemove = new Signal<Projectile>();
  private readonly active = new Map<number, Projectile>();
  private nextId = 1;

  constructor(
    private readonly collision: CollisionWorld,
    private readonly damage: DamageSystem,
  ) {}

  get projectiles(): readonly Projectile[] {
    return [...this.active.values()];
  }

  spawn({ position, direction, ...launch }: ProjectileLaunch): Projectile {
    const projectile: Projectile = {
      ...launch,
      id: this.nextId++,
      position: clone(position),
      velocity: scale(direction, launch.spec.speed),
      age: 0,
      bounces: launch.spec.bounces ?? 0,
    };
    this.active.set(projectile.id, projectile);
    this.onSpawn.emit(projectile);
    return projectile;
  }

  fixedUpdate(dt: number): void {
    for (const projectile of this.active.values()) this.step(projectile, dt);
  }

  clear(): void {
    for (const projectile of [...this.active.values()]) this.remove(projectile);
  }

  dispose(): void {
    this.clear();
    this.onSpawn.clear();
    this.onDetonate.clear();
    this.onRemove.clear();
  }

  private step(projectile: Projectile, dt: number): void {
    const { spec, position, velocity } = projectile;
    projectile.age += dt;
    if (projectile.age >= spec.lifetime) {
      if (spec.splash) this.detonate(projectile, position);
      else this.remove(projectile);
      return;
    }

    // Half before and half after moving, so that the arc does not depend on tick rate.
    velocity.y -= (spec.gravity * dt) / 2;
    const end = addScaled(position, velocity, dt);
    velocity.y -= (spec.gravity * dt) / 2;

    const half = vec3(spec.radius, spec.radius, spec.radius);
    const trace = this.collision.traceBox(position, end, half, { ignore: projectile.ignore });
    if (!trace.collider) {
      projectile.position = end;
      return;
    }
    projectile.position = trace.position;
    const entityId = trace.collider.entityId;
    const alive = entityId !== undefined && this.damage.isAlive(entityId);
    if (projectile.bounces > 0 && !alive && trace.normal) {
      projectile.bounces--;
      const into = dot(velocity, trace.normal);
      projectile.velocity = scale(addScaled(velocity, trace.normal, -2 * into), spec.restitution ?? 0.6);
      return;
    }
    this.detonate(projectile, trace.position, entityId, trace.normal);
  }

  private detonate(
    projectile: Projectile,
    point: ReadonlyVec3,
    entityId?: number,
    normal?: ReadonlyVec3 | null,
  ): void {
    const { spec, ownerId, velocity } = projectile;
    if (entityId !== undefined) {
      this.damage.apply(entityId, {
        amount: spec.damage,
        type: spec.damageType ?? 'impact',
        sourceId: ownerId,
        point,
        direction: velocity,
      });
    }
    if (spec.splash) {
      // Start just off the surface so that the surface does not shield the blast.
      const center = normal ? addScaled(point, normal, 0.05) : point;
      this.damage.applyRadial(
        this.collision,
        center,
        spec.splash.radius,
        { amount: spec.splash.damage, type: spec.splash.damageType ?? 'explosive', sourceId: ownerId },
        spec.splash.hurtsOwner ? undefined : ownerId,
      );
    }
    this.onDetonate.emit({ projectile, point });
    this.remove(projectile);
  }

  private remove(projectile: Projectile): void {
    if (this.active.delete(projectile.id)) this.onRemove.emit(projectile);
  }
}
