import type { DamageSystem } from '../combat';
import { EngineError } from '../core/errors';
import type { ReadonlyVec3, Vec3 } from '../core/math';
import { Signal } from '../core/Signal';
import type { EntityManager } from '../entities';
import type { ColliderId, CollisionWorld } from '../physics';
import { hitscan, melee, projectile } from './behaviours';
import type { ProjectileSystem } from './ProjectileSystem';
import type { FireMode, FireSpec, WeaponDefinition } from './types';

export interface Attack {
  readonly origin: ReadonlyVec3;
  /** Where the wielder aims, before spread. */
  readonly direction: ReadonlyVec3;
  /** A direction within the current spread; call once per ray or projectile. */
  scatter(): Vec3;
  readonly ownerId?: number;
  /** The wielder's own colliders. */
  readonly ignore: ReadonlySet<ColliderId>;
  readonly weapon: WeaponDefinition;
  readonly mode: FireMode;
}

/** Performs one attack. Register new ones for beams, chains or anything else. */
export type FireBehaviour<T extends FireSpec = FireSpec> = (
  spec: T,
  attack: Attack,
  armory: Armory,
) => void;

export interface Impact {
  readonly point: ReadonlyVec3;
  /** Direction of travel of whatever struck. */
  readonly direction?: ReadonlyVec3;
  readonly normal: ReadonlyVec3 | null;
  readonly entityId?: number;
  readonly mode: FireMode;
}

/** Services shared by every weapon, whoever holds it. */
export class Armory {
  readonly onAttack = new Signal<Attack>();
  readonly onImpact = new Signal<Impact>();
  readonly onTracer = new Signal<{ from: ReadonlyVec3; to: ReadonlyVec3; attack: Attack }>();
  private readonly behaviours = new Map<string, FireBehaviour>();

  constructor(
    readonly collision: CollisionWorld,
    readonly entities: EntityManager,
    readonly damage: DamageSystem,
    readonly projectiles: ProjectileSystem,
  ) {
    this.register('hitscan', hitscan);
    this.register('projectile', projectile);
    this.register('melee', melee);
  }

  register<T extends FireSpec>(id: string, behaviour: FireBehaviour<T>): void {
    this.behaviours.set(id, behaviour as FireBehaviour);
  }

  has(id: string): boolean {
    return this.behaviours.has(id);
  }

  attack(attack: Attack): void {
    const behaviour = this.behaviours.get(attack.mode.fire.behaviour);
    if (!behaviour) {
      throw new EngineError('invalid-config', `Unknown fire behaviour "${attack.mode.fire.behaviour}"`);
    }
    this.onAttack.emit(attack);
    behaviour(attack.mode.fire, attack, this);
  }

  dispose(): void {
    this.onAttack.clear();
    this.onImpact.clear();
    this.onTracer.clear();
  }
}
