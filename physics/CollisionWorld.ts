import type { ConvexShape } from '../core/ConvexShape';
import type { ReadonlyVec3, Vec3 } from '../core/math';
import type { Quat } from '../core/quaternion';

export type ColliderId = number;

/** Bit flags. Games may define additional layers from bit 8 upwards. */
export const CollisionLayer = {
  World: 1 << 0,
  Prop: 1 << 1,
  /** Moving characters. Traces can exclude them with a mask. */
  Character: 1 << 2,
  /** The local player, excluded from the player's own movement. */
  Player: 1 << 3,
  All: 0x7fffffff,
} as const;

export interface ColliderOptions {
  layer?: number;
  /** Human-readable label for diagnostics. */
  name?: string;
  /** Owning entity, when there is one. */
  entityId?: number;
}

export interface Collider {
  readonly id: ColliderId;
  readonly shape: ConvexShape;
  readonly layer: number;
  readonly name: string;
  readonly entityId?: number;
}

export interface QueryOptions {
  /** Layers to test against. Defaults to all. */
  mask?: number;
  ignore?: ReadonlySet<ColliderId>;
}

/** How one collider touches, overlaps or nearly touches a box. */
export interface BoxContact {
  readonly collider: Collider;
  /** The shortest way for the box to leave the collider, as a unit vector. */
  readonly normal: ReadonlyVec3;
  /** Gap along the normal in metres. Negative when overlapping. */
  readonly separation: number;
}

export interface TraceResult {
  /** Portion of the requested movement that is free, 0 to 1. */
  readonly fraction: number;
  /** Centre of the box (or point) at the end of the free movement. */
  readonly position: Vec3;
  /** Surface normal of the obstruction, or null when nothing was hit. */
  readonly normal: ReadonlyVec3 | null;
  readonly collider: Collider | null;
  /** The trace began inside a collider. */
  readonly startSolid: boolean;
  /** The trace never left the collider it began in. */
  readonly allSolid: boolean;
}

/**
 * Collision queries and collider registration.
 *
 * Gameplay code depends on this interface only. An implementation backed by a
 * full physics engine can replace BrushCollisionWorld without changing callers.
 */
export interface CollisionWorld {
  add(shape: ConvexShape, options?: ColliderOptions): ColliderId;
  remove(id: ColliderId): boolean;
  /** Replaces a collider's geometry, for things that move. */
  update(id: ColliderId, shape: ConvexShape): boolean;
  /**
   * Adds a shape given in its own frame and placed at a pose. Unlike `add`, the
   * pose can later change cheaply through `setPose`, which is how physics bodies
   * are mirrored into the shared query world.
   */
  addRigid(localShape: ConvexShape, pose: { position: Vec3; rotation: Quat }, options?: ColliderOptions): ColliderId;
  /** Moves a collider added with `addRigid`. Returns false for other colliders. */
  setPose(id: ColliderId, position: ReadonlyVec3, rotation: Quat): boolean;
  /** Every collider within `margin` of a box, whether touching, overlapping or just near. */
  contacts(center: ReadonlyVec3, halfExtents: ReadonlyVec3, margin: number, options?: QueryOptions): BoxContact[];
  /** Every direction in which a box could leave one collider, with the gap along each. */
  separations(
    id: ColliderId,
    center: ReadonlyVec3,
    halfExtents: ReadonlyVec3,
  ): readonly { readonly normal: ReadonlyVec3; readonly separation: number }[];
  /** Every collider that a box overlaps, exactly. Touching surfaces do not count. */
  overlapBox(center: ReadonlyVec3, halfExtents: ReadonlyVec3, options?: QueryOptions): Collider[];
  get(id: ColliderId): Collider | undefined;
  clear(): void;
  readonly colliders: Iterable<Collider>;
  readonly size: number;

  /** Sweeps an axis-aligned box from start to end. */
  traceBox(
    start: ReadonlyVec3,
    end: ReadonlyVec3,
    halfExtents: ReadonlyVec3,
    options?: QueryOptions,
  ): TraceResult;

  /** Sweeps a point. `direction` need not be normalized. */
  raycast(
    origin: ReadonlyVec3,
    direction: ReadonlyVec3,
    maxDistance: number,
    options?: QueryOptions,
  ): TraceResult & { readonly distance: number };

  /**
   * Shortest single-collider translation that moves an overlapping box out,
   * or null when the box is free. Repeat for boxes touching several colliders.
   */
  computePushOut(
    center: ReadonlyVec3,
    halfExtents: ReadonlyVec3,
    options?: QueryOptions,
  ): Vec3 | null;
}
