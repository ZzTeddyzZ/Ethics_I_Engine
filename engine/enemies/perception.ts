/** Senses are pure functions of the world, so they can be tested and visualized. */
import { lengthOf, radToDeg, sub, type ReadonlyVec3 } from '../core/math';
import { CollisionLayer, type ColliderId, type CollisionWorld } from '../physics';
import type { PerceptionConfig } from './types';

export type SightResult = 'visible' | 'out of range' | 'outside view' | 'blocked';

export interface Sighting {
  readonly result: SightResult;
  readonly distance: number;
  /** Degrees between where the watcher faces and the target. */
  readonly angle: number;
  /** The point seen, or the one the view was blocked on the way to. */
  readonly point: ReadonlyVec3;
  readonly blockedBy?: string;
}

/**
 * Whether a watcher can see any of the target's sample points: within range,
 * within the field of view and not hidden by level geometry or props.
 */
export function look(
  collision: CollisionWorld,
  eye: ReadonlyVec3,
  yaw: number,
  points: readonly ReadonlyVec3[],
  config: Readonly<PerceptionConfig>,
  ignore?: ReadonlySet<ColliderId>,
): Sighting {
  const offset = sub(points[0], eye);
  const distance = lengthOf(offset);
  const bearing = Math.atan2(offset.x, offset.z) - yaw;
  const angle = Math.abs(radToDeg(Math.atan2(Math.sin(bearing), Math.cos(bearing))));
  const seen = (result: SightResult, point = points[0], blockedBy?: string): Sighting => ({
    result,
    distance,
    angle,
    point,
    blockedBy,
  });

  if (distance > config.range) return seen('out of range');
  if (angle > config.fov / 2) return seen('outside view');

  let blocker: string | undefined;
  for (const point of points) {
    const ray = sub(point, eye);
    const hit = collision.raycast(eye, ray, lengthOf(ray), {
      mask: CollisionLayer.World | CollisionLayer.Prop,
      ignore,
    });
    if (!hit.collider) return seen('visible', point);
    blocker ??= hit.collider.name;
  }
  return seen('blocked', points[0], blocker);
}
