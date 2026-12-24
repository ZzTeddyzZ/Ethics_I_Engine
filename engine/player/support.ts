/**
 * Moving surfaces under a character.
 *
 * The tracker remembers where the supporting surface was and works out where a
 * point standing on it has been taken, using the change in the surface's whole
 * transform: P' = now × before⁻¹ × P. Lifts, turntables and tilting floors are
 * therefore the same case, and none of them needs code of its own.
 */
import { add, clone, sub, vec3, type ReadonlyVec3, type Vec3 } from '../core/math';
import { quatConjugate, quatRotate, type Quat } from '../core/quaternion';
import type { Collider, ColliderId } from '../physics';

/** Where a surface is now, and how fast it moves at any point. */
export interface SurfaceMotion {
  readonly position: ReadonlyVec3;
  readonly rotation: Quat;
  velocityAt(point: ReadonlyVec3): Vec3;
}

/** Looks up the motion of whatever owns a collider. Null for geometry that never moves. */
export type SurfaceMotionProvider = (collider: Collider) => SurfaceMotion | null;

export class SupportTracker {
  provider: SurfaceMotionProvider | null = null;
  private frame: { colliderId: ColliderId; position: Vec3; rotation: Quat } | null = null;
  private surfaceVelocity: Vec3 = vec3();

  /** World velocity of the surface at the character's feet. Zero on still ground. */
  get velocity(): ReadonlyVec3 {
    return this.surfaceVelocity;
  }

  /** The moving collider being stood on, or null. */
  get colliderId(): ColliderId | null {
    return this.frame?.colliderId ?? null;
  }

  release(): void {
    this.frame = null;
    this.surfaceVelocity = vec3();
  }

  /** Notes what the character stands on and where that surface is at this moment. */
  hold(collider: Collider | null, point: ReadonlyVec3): void {
    const motion = collider && this.provider?.(collider);
    if (!collider || !motion) {
      this.release();
      return;
    }
    this.frame = {
      colliderId: collider.id,
      position: clone(motion.position),
      rotation: { ...motion.rotation },
    };
    this.surfaceVelocity = motion.velocityAt(point);
  }

  /**
   * How far the surface has carried a point since the last `hold` or `advance`.
   * A second call returns zero, so that movement is never applied twice.
   */
  advance(collider: Collider, point: ReadonlyVec3): Vec3 | null {
    const held = this.frame;
    const motion = this.provider?.(collider);
    if (!held || !motion || held.colliderId !== collider.id) return null;
    const local = quatRotate(quatConjugate(held.rotation), sub(point, held.position));
    const carried = add(quatRotate(motion.rotation, local), motion.position);
    this.hold(collider, carried);
    return sub(carried, point);
  }
}
