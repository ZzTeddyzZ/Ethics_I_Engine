import { degToRad, dot, horizontalLength, vec3 } from '../core/math';
import {
  followSlope,
  probeGround,
  slideMove,
  stepSlideMove,
  type GroundContact,
  type MoveSettings,
} from '../physics';
import type { MovementConfig } from './MovementConfig';
import { wishDirection, type MovementContext, type MovementMode } from './MovementMode';
import { endSlide, slideIsOver, slideStep, tryStartSlide } from './slide';
import { canStand, setCrouched } from './stance';
import { accelerate, applyFriction, approach, steer } from './velocity';

/** Smaller drops come from following slopes and need no camera smoothing. */
const MIN_REPORTED_DROP = 0.05;

/**
 * Standard first-person locomotion: walking, sprinting, crouching, sliding,
 * jumping and falling. Each ability is a small module called from here.
 */
export class WalkMode implements MovementMode {
  static readonly id = 'walk';
  readonly id = WalkMode.id;

  tick(context: MovementContext): void {
    const { motion, dt } = context;
    motion.slideCooldownRemaining = Math.max(0, motion.slideCooldownRemaining - dt);
    this.updateStance(context);
    this.updateJump(context);
    if (motion.ground) this.moveOnGround(context, motion.ground);
    else this.moveInAir(context);
  }

  private updateStance({ motion, command, config, world, mask }: MovementContext): void {
    if (command.crouchHeld || motion.slideTime !== null) {
      if (!motion.crouched) setCrouched(motion, config, true);
    } else if (motion.crouched && canStand(world, motion, config, mask)) {
      setCrouched(motion, config, false);
    }
  }

  private updateJump(context: MovementContext): void {
    const { motion, command, config, dt, events } = context;
    motion.coyoteRemaining = motion.ground
      ? config.coyoteTime
      : Math.max(0, motion.coyoteRemaining - dt);
    motion.jumpBufferRemaining = command.jumpPressed
      ? config.jumpBufferTime + dt
      : Math.max(0, motion.jumpBufferRemaining - dt);

    const wantsJump = motion.jumpBufferRemaining > 0 || (config.autoJump && command.jumpHeld);
    if (!wantsJump || (!motion.ground && motion.coyoteRemaining <= 0)) return;

    // Jumping out of a slide keeps its momentum.
    endSlide(context, motion.velocity);
    motion.velocity.y = Math.sqrt(2 * config.gravity * config.jumpHeight);
    motion.ground = null;
    motion.coyoteRemaining = 0;
    motion.jumpBufferRemaining = 0;
    events.jumped = true;
  }

  private moveOnGround(context: MovementContext, ground: GroundContact): void {
    const { motion, config, world, dt, events, mask } = context;
    const settings = moveSettings(config, mask);

    const horizontal = vec3(motion.velocity.x, 0, motion.velocity.z);
    if (motion.slideTime === null && tryStartSlide(context, horizontal)) {
      setCrouched(motion, config, true);
    }
    motion.justLanded = false;

    if (motion.slideTime !== null) {
      slideStep(context, horizontal, ground.normal);
      if (slideIsOver(context, horizontal, canStand(world, motion, config, mask))) {
        endSlide(context, horizontal);
      }
    } else {
      this.runOnFoot(context, horizontal);
    }
    motion.velocity = followSlope(horizontal, ground.normal);

    const result = stepSlideMove(world, motion, dt, settings, ground.normal);
    events.stepped = result.stepped;

    // Reach down by a full step so that stairs and slopes are followed, not hopped.
    const contact = probeGround(world, motion, settings, Math.max(0.02, config.stepHeight));
    motion.ground = contact;
    motion.airTime = 0;
    if (contact) {
      const drop = motion.position.y - contact.position.y;
      if (drop > MIN_REPORTED_DROP) events.stepped -= drop;
      motion.position = contact.position;
      motion.velocity.y = 0;
    }
  }

  private runOnFoot(context: MovementContext, horizontal: ReturnType<typeof vec3>): void {
    const { motion, command, config, dt } = context;
    motion.sprinting = !!command.sprintHeld && command.forward > 0 && !motion.crouched;
    const speed = motion.crouched
      ? config.crouchSpeed
      : motion.sprinting
        ? config.sprintSpeed
        : config.maxSpeed;
    const offset = speed - config.maxSpeed;
    const rate =
      offset > motion.gaitOffset ? config.sprintAcceleration : config.sprintDeceleration;
    motion.gaitOffset = approach(motion.gaitOffset, offset, rate * dt);

    applyFriction(horizontal, config.friction, config.stopSpeed, dt);
    const target = Math.max(0, config.maxSpeed + motion.gaitOffset);
    accelerate(horizontal, wishDirection(command), target, config.groundAcceleration, dt);
  }

  private moveInAir(context: MovementContext): void {
    const { motion, command, config, world, dt, events, mask } = context;
    const settings = moveSettings(config, mask);
    endSlide(context, motion.velocity);
    this.controlInAir(context);

    // Applying gravity in two halves makes jump height independent of the tick rate.
    const halfGravity = (config.gravity * dt) / 2;
    motion.velocity.y = Math.max(-config.terminalSpeed, motion.velocity.y - halfGravity);
    const fallSpeed = -motion.velocity.y;
    slideMove(world, motion, dt, settings, null);
    motion.velocity.y = Math.max(-config.terminalSpeed, motion.velocity.y - halfGravity);
    motion.airTime += dt;

    const contact = probeGround(world, motion, settings);
    if (contact && dot(motion.velocity, contact.normal) <= 0.01) {
      motion.ground = contact;
      motion.position = contact.position;
      motion.velocity.y = 0;
      motion.airTime = 0;
      // Lets a held crouch turn the landing into a slide, unless this was a hop.
      motion.justLanded = !command.jumpPressed;
      events.landedSpeed = Math.max(0, fallSpeed);
    }
  }

  /** Air friction, acceleration and steering. */
  private controlInAir({ motion, command, config, dt }: MovementContext): void {
    const { velocity } = motion;
    if (config.airFriction > 0 && horizontalLength(velocity) > 0) {
      applyFriction(velocity, config.airFriction, 0, dt);
    }
    // Crouching does not reduce air speed; sprinting raises it.
    const ground = config.maxSpeed + Math.max(0, motion.gaitOffset);
    const limit = config.airWishSpeed > 0 ? Math.min(config.airWishSpeed, ground) : ground;
    const wish = wishDirection(command);
    const before = horizontalLength(velocity);
    accelerate(velocity, wish, limit, config.airAcceleration, dt, ground);
    steer(velocity, wish, config.airControl * dt);
    const after = horizontalLength(velocity);
    const cap = Math.max(before, ground);
    if (!config.airSpeedGain && after > cap) {
      velocity.x *= cap / after;
      velocity.z *= cap / after;
    }
  }
}

export const moveSettings = (config: Readonly<MovementConfig>, mask?: number): MoveSettings => ({
  stepHeight: config.stepHeight,
  minGroundNormalY: Math.cos(degToRad(config.maxSlope)),
  mask,
});
