/** Momentum slide: a phase of walking, not a separate movement mode. */
import { horizontalLength, type ReadonlyVec3, type Vec3 } from '../core/math';
import { wishDirection, type MovementContext } from './MovementMode';
import { steer } from './velocity';

/**
 * Starts a slide when crouch is pressed (or held on landing) while moving
 * forward fast enough. Boosts `velocity` in place.
 */
export function tryStartSlide(context: MovementContext, velocity: Vec3): boolean {
  const { motion, command, config, events } = context;
  const requested = command.crouchHeld && (command.crouchPressed || motion.justLanded);
  if (!config.slideEnabled || !requested || command.forward <= 0) return false;
  if (motion.slideCooldownRemaining > 0) return false;
  if (config.slideRequiresSprint && !motion.sprinting) return false;
  const speed = horizontalLength(velocity);
  if (speed < config.slideMinSpeed || speed === 0) return false;

  const boosted = Math.max(speed, Math.min(speed + config.slideBoost, config.slideBoostLimit));
  velocity.x *= boosted / speed;
  velocity.z *= boosted / speed;
  motion.slideTime = 0;
  events.slideStarted = true;
  return true;
}

/** Applies one tick of sliding friction, slope gravity and steering. */
export function slideStep(context: MovementContext, velocity: Vec3, ground: ReadonlyVec3): void {
  const { motion, command, config, dt } = context;
  const before = horizontalLength(velocity);
  steer(velocity, wishDirection({ ...command, right: command.right * 0.5 }), config.slideSteering * dt);

  const slowed = horizontalLength(velocity);
  const factor = slowed > 0 ? Math.max(0, slowed - config.slideDeceleration * dt) / slowed : 0;
  velocity.x *= factor;
  velocity.z *= factor;

  // Horizontal part of gravity projected onto the slope: always points downhill.
  const pull = config.gravity * config.slideSlopeGravity * ground.y * dt;
  velocity.x += ground.x * pull;
  velocity.z += ground.z * pull;

  if (horizontalLength(velocity) <= before) motion.slideTime = (motion.slideTime ?? 0) + dt;
}

/** True once the slide has run its course, or the player lets go with room to stand. */
export function slideIsOver(context: MovementContext, velocity: Vec3, hasHeadroom: boolean): boolean {
  const { motion, command, config } = context;
  return (
    horizontalLength(velocity) < config.slideEndSpeed ||
    (motion.slideTime ?? 0) >= config.slideMaxDuration ||
    (!command.crouchHeld && hasHeadroom)
  );
}

export function endSlide(context: MovementContext, velocity: Vec3): void {
  const { motion, config } = context;
  if (motion.slideTime === null) return;
  motion.slideTime = null;
  motion.slideCooldownRemaining = config.slideCooldown;
  // The speed target continues from the current speed instead of snapping.
  motion.gaitOffset = horizontalLength(velocity) - config.maxSpeed;
}
