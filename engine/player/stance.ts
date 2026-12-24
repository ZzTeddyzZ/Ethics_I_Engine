/** Standing and crouching hulls. A body's position is its feet, so feet stay put. */
import { add, vec3, type Vec3 } from '../core/math';
import type { CollisionWorld } from '../physics';
import type { MovementConfig } from './MovementConfig';
import type { PlayerMotion } from './MovementMode';

export function hullHalfExtents(config: Readonly<MovementConfig>, crouched: boolean): Vec3 {
  const height = crouched ? config.crouchHeight : config.hullHeight;
  return vec3(config.hullWidth / 2, height / 2, config.hullWidth / 2);
}

export function setCrouched(
  motion: PlayerMotion,
  config: Readonly<MovementConfig>,
  crouched: boolean,
): void {
  motion.crouched = crouched;
  motion.halfExtents = hullHalfExtents(config, crouched);
}

/** Whether there is head clearance to stand where the body is now. */
export function canStand(
  world: CollisionWorld,
  motion: PlayerMotion,
  config: Readonly<MovementConfig>,
  mask?: number,
): boolean {
  if (!motion.crouched) return true;
  const rise = config.hullHeight - config.crouchHeight;
  const half = hullHalfExtents(config, true);
  const center = vec3(motion.position.x, motion.position.y + half.y, motion.position.z);
  // Sweeping the crouched box upward covers exactly the standing volume.
  const trace = world.traceBox(center, add(center, vec3(0, rise, 0)), half, { mask });
  return !trace.startSolid && trace.fraction === 1;
}

/** Whether a hull of the given stance is free of solids at the body's position. */
export function hullFits(
  world: CollisionWorld,
  motion: PlayerMotion,
  config: Readonly<MovementConfig>,
  crouched: boolean,
  mask?: number,
): boolean {
  const half = hullHalfExtents(config, crouched);
  // Lifted slightly so that resting exactly on a floor does not count as overlap.
  const center = vec3(motion.position.x, motion.position.y + half.y + 0.005, motion.position.z);
  return world.computePushOut(center, half, { mask }) === null;
}
