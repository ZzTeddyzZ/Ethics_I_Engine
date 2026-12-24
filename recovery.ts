/**
 * Frees a kinematic body from things that have moved into it.
 *
 * Sweeps stop a body from entering solids, but they cannot stop a solid from
 * moving into the body. Recovery handles that case. It moves the body the
 * shortest way out, by a limited distance per call, so that a deep overlap is
 * resolved over several ticks and never as a jump.
 */
import { add, addScaled, dot, lengthOf, scale, sub, vec3, type ReadonlyVec3, type Vec3 } from '../core/math';
import { TRACE_EPSILON } from './Brush';
import type { BoxContact, Collider, CollisionWorld } from './CollisionWorld';
import { centerOf, type KinematicBody } from './KinematicMover';

export interface RecoverySettings {
  mask?: number;
  /** Farthest the body may move in one call, in metres. */
  maxDistance: number;
  /**
   * Colliders that can be moved aside. When everything cannot be satisfied at
   * once, the body leaves the firm ones and stays in contact with these.
   */
  soft?: (collider: Collider) => boolean;
}

export interface Recovery {
  /** How far the body moved. */
  readonly moved: ReadonlyVec3;
  /** The body overlaps nothing now. */
  readonly free: boolean;
  /**
   * Overlaps with no way out by moving the body, such as being pinned between a
   * box and a wall. Empty when recovery has finished or only needs more time.
   */
  readonly pinned: readonly BoxContact[];
}

const ITERATIONS = 12;
const TOLERANCE = 1e-6;
const FREE: Recovery = { moved: vec3(), free: true, pinned: [] };

const overlapsAt = (
  world: CollisionWorld,
  center: ReadonlyVec3,
  halfExtents: ReadonlyVec3,
  mask?: number,
): BoxContact[] =>
  world.contacts(center, halfExtents, 0, { mask }).filter(({ separation }) => separation < -TOLERANCE);

export function recoverOverlap(
  world: CollisionWorld,
  body: KinematicBody,
  settings: RecoverySettings,
): Recovery {
  const { halfExtents } = body;
  const { mask, maxDistance, soft } = settings;
  const start = centerOf(body);
  let overlaps = overlapsAt(world, start, halfExtents, mask);
  if (overlaps.length === 0) return FREE;

  let center: Vec3 = start;
  for (let i = 0; i < ITERATIONS && overlaps.length > 0; i++) {
    const measuredAt = center;
    // Deepest first, and firm obstacles last, so that those have the final say.
    const order = overlaps.sort(
      (a, b) => Number(!soft?.(a.collider)) - Number(!soft?.(b.collider)) || a.separation - b.separation,
    );
    for (const { normal, separation } of order) {
      // An earlier correction in this pass may already have dealt with it.
      const left = separation + dot(sub(center, measuredAt), normal);
      if (left < 0) center = addScaled(center, normal, TRACE_EPSILON - left);
    }
    overlaps = overlapsAt(world, center, halfExtents, mask);
  }

  const pinned = overlaps;
  let moved = sub(center, start);
  const distance = lengthOf(moved);
  if (distance > maxDistance) moved = scale(moved, maxDistance / distance);
  body.position = add(body.position, moved);
  return { moved, free: pinned.length === 0 && distance <= maxDistance, pinned };
}

/**
 * The nearest free place beside an obstacle that has pinned the body, reachable
 * without crossing anything else. Returns the way there, or null.
 */
export function findWayOut(
  world: CollisionWorld,
  body: KinematicBody,
  pinned: readonly BoxContact[],
  limit: number,
  mask?: number,
): Vec3 | null {
  const center = centerOf(body);
  const ignore = new Set(pinned.map(({ collider }) => collider.id));
  const exits = pinned
    .flatMap(({ collider }) => world.separations(collider.id, center, body.halfExtents))
    .filter(({ normal, separation }) => separation <= 0 && -separation <= limit && Math.abs(normal.y) < 0.7)
    .sort((a, b) => b.separation - a.separation);
  for (const { normal, separation } of exits) {
    const way = scale(normal, TRACE_EPSILON - separation);
    const target = add(center, way);
    if (overlapsAt(world, target, body.halfExtents, mask).length > 0) continue;
    if (world.traceBox(center, target, body.halfExtents, { mask, ignore }).fraction === 1) return way;
  }
  return null;
}
