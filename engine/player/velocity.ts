/** Horizontal velocity operations shared by the walking abilities. */
import { clamp, horizontalLength, type Vec3 } from '../core/math';

/** Reduces horizontal speed in place. */
export function applyFriction(velocity: Vec3, friction: number, stopSpeed: number, dt: number): void {
  const speed = horizontalLength(velocity);
  if (speed < 1e-4) {
    velocity.x = 0;
    velocity.z = 0;
    return;
  }
  const drop = Math.max(speed, stopSpeed) * friction * dt;
  const factor = Math.max(0, speed - drop) / speed;
  velocity.x *= factor;
  velocity.z *= factor;
}

/**
 * Accelerates toward the wished velocity without exceeding `limit` along that
 * direction. Limiting only the projection, as Quake does, preserves momentum
 * and permits skilled air movement. The rate scales with `rateSpeed`.
 */
export function accelerate(
  velocity: Vec3,
  wish: Vec3,
  limit: number,
  acceleration: number,
  dt: number,
  rateSpeed = limit,
): void {
  const amount = horizontalLength(wish);
  if (amount < 1e-6) return;
  const x = wish.x / amount;
  const z = wish.z / amount;
  const missing = amount * limit - (velocity.x * x + velocity.z * z);
  if (missing <= 0) return;
  const gain = Math.min(missing, acceleration * amount * rateSpeed * dt);
  velocity.x += x * gain;
  velocity.z += z * gain;
}

/**
 * Turns horizontal velocity toward a direction without changing its speed.
 * Directions more than 90 degrees away are ignored, so it cannot reverse.
 */
export function steer(velocity: Vec3, wish: Vec3, maxAngle: number): void {
  if (horizontalLength(wish) < 1e-6 || horizontalLength(velocity) < 1e-6 || maxAngle <= 0) return;
  const dot = velocity.x * wish.x + velocity.z * wish.z;
  if (dot <= 0) return;
  const cross = velocity.z * wish.x - velocity.x * wish.z;
  const angle = clamp(Math.atan2(cross, dot), -maxAngle, maxAngle);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const { x, z } = velocity;
  velocity.x = x * cos + z * sin;
  velocity.z = -x * sin + z * cos;
}

/** Moves a value toward a target by at most `step`. */
export const approach = (value: number, target: number, step: number): number =>
  value < target ? Math.min(value + step, target) : Math.max(value - step, target);
