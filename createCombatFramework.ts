import { DamageSystem } from './combat';
import type { FirstPersonParts } from './createFirstPersonEngine';
import type { System } from './core/System';
import { EnemySystem } from './enemies';
import { EffectsSystem } from './rendering';
import {
  Armory,
  ProjectileSystem,
  WeaponFeedback,
  WeaponSystem,
  type WeaponSystemOptions,
} from './weapons';
import { MoverSystem } from './world';
import { DestructionSystem } from './combat/destruction';
import { WeaponPhysicsBridge } from './weapons/physicsBridge';

export interface CombatFramework {
  readonly damage: DamageSystem;
  readonly projectiles: ProjectileSystem;
  readonly armory: Armory;
  readonly weapons: WeaponSystem;
  readonly enemies: EnemySystem;
  readonly movers: MoverSystem;
  readonly effects: EffectsSystem;
  readonly feedback: WeaponFeedback;
  /** Present when physics is enabled. */
  readonly destruction?: DestructionSystem;
  readonly weaponPhysics?: WeaponPhysicsBridge;
  /** Pass these to createFirstPersonEngine's `systems` option. */
  readonly systems: readonly System[];
}

/**
 * Assembles damage, weapons, projectiles, enemies and their presentation around
 * a first-person engine. A convenience: each part can be constructed alone.
 */
export function createCombatFramework(
  parts: FirstPersonParts,
  options: WeaponSystemOptions,
): CombatFramework {
  const { entities, collision, player, renderer, input, audio } = parts;
  const damage = new DamageSystem(entities);
  const projectiles = new ProjectileSystem(collision, damage);
  const armory = new Armory(collision, entities, damage, projectiles);
  const weapons = new WeaponSystem(input, player, armory, options);
  const enemies = new EnemySystem({ entities, collision, damage, armory });
  const movers = new MoverSystem(entities, collision);
  const effects = new EffectsSystem(renderer);
  const feedback = new WeaponFeedback({
    armory,
    player,
    entities,
    wielded: weapons.controller,
    audio,
    effects,
  });
  const physics = parts.physics;
  const destruction = physics ? new DestructionSystem({ damage, entities, physics: () => physics.world }) : undefined;
  const weaponPhysics = physics
    ? new WeaponPhysicsBridge({ armory, projectiles, damage, collision, entities, physics: () => physics.world })
    : undefined;
  return {
    destruction,
    weaponPhysics,
    damage,
    projectiles,
    armory,
    weapons,
    enemies,
    movers,
    effects,
    feedback,
    systems: [damage, movers, weapons, enemies, projectiles, feedback, effects, ...(weaponPhysics ? [weaponPhysics] : []), ...(destruction ? [destruction] : [])],
  };
}
