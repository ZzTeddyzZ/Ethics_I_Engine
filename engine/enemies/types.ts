import type { ReadonlyVec3 } from '../core/math';
import type { MovementConfig } from '../player';
import type { WeaponDefinition } from '../weapons';

export interface PerceptionConfig {
  /** How far the enemy can see, in metres. */
  range: number;
  /** Full horizontal field of view, in degrees. */
  fov: number;
  /** Seconds a target must stay in view before it is noticed. */
  reaction: number;
  /** Seconds the enemy keeps chasing a target it can no longer see. */
  memory: number;
}

export interface EnemyDefinition {
  id: string;
  name: string;
  health: number;
  /** Uses the same parameters as the player; `maxSpeed` is the usual one to set. */
  movement: Partial<MovementConfig>;
  perception: PerceptionConfig;
  attack: {
    /** Any weapon definition, so enemies share the combat system with the player. */
    weapon: WeaponDefinition;
    /** Attacks start within this distance. */
    range: number;
    /** Random aiming error in degrees. */
    aimError?: number;
  };
  /** Stays at its post: watches and attacks, but never chases. */
  holdsPosition?: boolean;
  /** Seconds spent looking around where something was last noticed. */
  searchTime: number;
  appearance: {
    body: string;
    visor: string;
    /** Material the body dissolves through when defeated. Without it the body sinks away. */
    dissolve?: string;
  };
}

export interface EnemySpawn {
  enemy: EnemyDefinition;
  position: ReadonlyVec3;
  /** Degrees. */
  yaw?: number;
  /** Visited in a loop. An enemy without a route stands guard. */
  patrol?: readonly ReadonlyVec3[];
}
