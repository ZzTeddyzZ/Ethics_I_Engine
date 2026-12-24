import { transformShape } from '../core/ConvexShape';
import { addScaled, clone, sub, lengthOf, normalize, type ReadonlyVec3, type Vec3 } from '../core/math';
import type { System } from '../core/System';
import { ColliderRef, Transform, defineComponent, type EntityManager } from '../entities';
import type { CollisionWorld } from '../physics';

export interface MoverData {
  /** Visited in order, then from the start again. */
  readonly points: readonly ReadonlyVec3[];
  /** Metres per second. */
  readonly speed: number;
  next: number;
}

export const Mover = defineComponent<MoverData>('mover');

/** Builds a mover that travels from `start` through each point and back. */
export const createMover = (
  start: ReadonlyVec3,
  points: readonly ReadonlyVec3[],
  speed: number,
): MoverData => ({ points: [...points, start].map(clone), speed, next: 0 });

/**
 * Moves entities along fixed paths, carrying their colliders with them.
 * Movers push nothing and carry no riders yet.
 */
export class MoverSystem implements System {
  readonly id = 'movers';

  constructor(
    private readonly entities: EntityManager,
    private readonly collision: CollisionWorld,
  ) {}

  fixedUpdate(dt: number): void {
    for (const entity of this.entities.withComponents(Mover, Transform)) {
      const mover = entity.get(Mover)!;
      const { position, yaw } = entity.get(Transform)!;
      let at: Vec3 = clone(position);
      let travel = mover.speed * dt;
      for (let legs = 0; travel > 1e-9 && legs < mover.points.length; legs++) {
        const offset = sub(mover.points[mover.next], at);
        const distance = lengthOf(offset);
        if (distance > travel) {
          at = addScaled(at, normalize(offset), travel);
          break;
        }
        at = clone(mover.points[mover.next]);
        travel -= distance;
        mover.next = (mover.next + 1) % mover.points.length;
      }
      entity.set(Transform, { position: at, yaw, previous: { position, yaw } });

      const collider = entity.get(ColliderRef);
      if (collider?.localShape) {
        this.collision.update(collider.colliderId, transformShape(collider.localShape, at, yaw));
      }
    }
  }
}
