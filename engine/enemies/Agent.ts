import type { ReadonlyVec3, Vec3 } from '../core/math';
import type { Entity } from '../entities';
import type { ColliderId } from '../physics';
import type { FirstPersonController } from '../player';
import type { WeaponController } from '../weapons';
import type { Sighting } from './perception';
import type { StateMachine } from './StateMachine';
import type { EnemyDefinition } from './types';

/**
 * One living enemy. States read its senses and set its intentions; EnemySystem
 * carries the intentions out.
 */
export interface Agent {
  readonly entity: Entity;
  readonly definition: EnemyDefinition;
  readonly home: { readonly position: ReadonlyVec3; readonly yaw: number };
  readonly patrol: readonly ReadonlyVec3[];
  readonly body: FirstPersonController;
  readonly weapons: WeaponController;
  readonly colliderId: ColliderId;
  machine: StateMachine<Agent>;
  yaw: number;

  // Senses.
  sighting: Sighting | null;
  /** Has noticed the target and not yet forgotten it. */
  aware: boolean;
  seenFor: number;
  unseenFor: number;
  lastKnown: Vec3 | null;
  /** Somewhere worth checking, such as where an attack came from. */
  alert: Vec3 | null;

  // Intentions, set afresh by the current state each tick.
  destination: ReadonlyVec3 | null;
  facing: number | null;
  attacking: boolean;

  // Navigation and bookkeeping.
  patrolIndex: number;
  path: Vec3[];
  pathGoal: Vec3 | null;
  repathIn: number;
  progressFrom: Vec3;
  progressTimer: number;
  deadFor: number | null;
}

export const distanceTo = (agent: Agent, point: ReadonlyVec3): number => {
  const { x, z } = agent.body.motion.position;
  return Math.hypot(point.x - x, point.z - z);
};

export const bearingTo = (agent: Agent, point: ReadonlyVec3): number => {
  const { x, z } = agent.body.motion.position;
  return Math.atan2(point.x - x, point.z - z);
};
