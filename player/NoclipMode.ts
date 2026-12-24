import { add, addScaled, directionFromAngles, rightFromYaw, scale, vec3 } from '../core/math';
import type { MovementContext, MovementMode, PlayerMotion } from './MovementMode';

/** Free flight through geometry, for inspecting levels. */
export class NoclipMode implements MovementMode {
  static readonly id = 'noclip';
  readonly id = NoclipMode.id;
  readonly collides = false;

  constructor(private readonly speedMultiplier = 1.6) {}

  enter(motion: PlayerMotion): void {
    motion.ground = null;
    motion.velocity = vec3();
  }

  exit(motion: PlayerMotion): void {
    motion.velocity = vec3();
  }

  tick({ motion, command, config, dt }: MovementContext): void {
    const forward = scale(directionFromAngles(command.yaw, command.pitch), command.forward);
    const sideways = scale(rightFromYaw(command.yaw), command.right);
    const wish = add(add(forward, sideways), vec3(0, command.up, 0));
    motion.velocity = scale(wish, config.maxSpeed * this.speedMultiplier);
    motion.position = addScaled(motion.position, motion.velocity, dt);
  }
}
