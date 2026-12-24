import {
  add,
  addScaled,
  clone,
  copyInto,
  cross,
  dot,
  horizontalLength,
  lengthOf,
  normalize,
  scale,
  sub,
  vec3,
  type ReadonlyVec3,
  type Vec3,
} from '../core/math';
import type { Collider, ColliderId, CollisionWorld } from './CollisionWorld';

/** An upright box moved by code rather than by forces. `position` is the centre of its base. */
export interface KinematicBody {
  position: Vec3;
  velocity: Vec3;
  halfExtents: Vec3;
}

export interface MoveSettings {
  stepHeight: number;
  /** Surfaces with a lower normal.y are too steep to stand on. */
  minGroundNormalY: number;
  mask?: number;
  /** Colliders the move passes through, such as the platform carrying the body. */
  ignore?: ReadonlySet<ColliderId>;
}

export interface GroundContact {
  readonly normal: ReadonlyVec3;
  readonly collider: Collider;
}

export interface MoveResult {
  /** The body met a surface too steep to walk on. */
  readonly blocked: boolean;
  /** Height gained by stepping up during this move. */
  readonly stepped: number;
}

const MAX_BUMPS = 5;
const GROUND_PROBE_DISTANCE = 0.02;
/** Slightly over 1 so clipped velocity leaves the surface instead of grazing it. */
const OVERCLIP = 1.001;

export const centerOf = (body: KinematicBody, position: ReadonlyVec3 = body.position): Vec3 =>
  vec3(position.x, position.y + body.halfExtents.y, position.z);

function setFromCenter(body: KinematicBody, center: ReadonlyVec3): void {
  body.position = vec3(center.x, center.y - body.halfExtents.y, center.z);
}

export function clipVelocity(velocity: ReadonlyVec3, normal: ReadonlyVec3): Vec3 {
  const into = dot(velocity, normal);
  return into >= 0 ? clone(velocity) : addScaled(velocity, normal, -into * OVERCLIP);
}

/** Tilts a velocity to follow a slope while keeping its horizontal speed. */
export function followSlope(velocity: ReadonlyVec3, normal: ReadonlyVec3): Vec3 {
  return vec3(
    velocity.x,
    -(normal.x * velocity.x + normal.z * velocity.z) / normal.y,
    velocity.z,
  );
}

/**
 * Moves the body for `dt` seconds, sliding along whatever it touches.
 *
 * The approach follows the slide move used by the Quake family: advance to the
 * first contact, remove the velocity going into every surface touched so far,
 * and repeat with the time that remains.
 */
export function slideMove(
  world: CollisionWorld,
  body: KinematicBody,
  dt: number,
  settings: MoveSettings,
  ground: ReadonlyVec3 | null,
): MoveResult {
  const planes: ReadonlyVec3[] = ground ? [ground] : [];
  let remaining = dt;
  let blocked = false;
  let ignore = settings.ignore;

  for (let bump = 0; bump < MAX_BUMPS && lengthOf(body.velocity) > 1e-6; bump++) {
    const start = centerOf(body);
    const trace = world.traceBox(start, addScaled(start, body.velocity, remaining), body.halfExtents, {
      mask: settings.mask,
      ignore,
    });
    if (trace.allSolid) {
      // Something has moved into the body. Stopping dead would trap it there, so the
      // move passes the obstacle but keeps no velocity that would go deeper into it.
      const inside = world.contacts(start, body.halfExtents, 0, { mask: settings.mask, ignore });
      if (inside.length === 0) {
        body.velocity = vec3();
        return { blocked: true, stepped: 0 };
      }
      ignore = new Set([...(ignore ?? []), ...inside.map(({ collider }) => collider.id)]);
      for (const { normal } of inside) {
        if (normal.y < settings.minGroundNormalY) blocked = true;
        planes.push(normal);
      }
      body.velocity = clipToPlanes(body.velocity, planes);
      continue;
    }
    setFromCenter(body, trace.position);
    if (!trace.normal) break;
    remaining *= 1 - trace.fraction;

    const { normal } = trace;
    const walkable = normal.y >= settings.minGroundNormalY;
    if (!walkable) blocked = true;

    if (ground && walkable) {
      // Meeting a gentler or steeper ramp redirects a walking body without slowing it.
      body.velocity = followSlope(body.velocity, normal);
    }
    if (planes.some((plane) => dot(plane, normal) > 0.999)) {
      // Touched again through rounding error: nudge away rather than clip twice.
      body.velocity = addScaled(body.velocity, normal, 0.02);
      continue;
    }
    planes.push(normal);
    body.velocity = clipToPlanes(body.velocity, planes);
  }
  return { blocked, stepped: 0 };
}

/** Finds a velocity that does not enter any of the planes. */
function clipToPlanes(velocity: ReadonlyVec3, planes: readonly ReadonlyVec3[]): Vec3 {
  const entersAny = (v: ReadonlyVec3): boolean => planes.some((plane) => dot(v, plane) < -1e-6);
  if (!entersAny(velocity)) return clone(velocity);

  for (const plane of planes) {
    if (dot(velocity, plane) >= 0) continue;
    const clipped = clipVelocity(velocity, plane);
    if (!entersAny(clipped)) return clipped;
  }
  // No single surface resolves it: slide along the crease between two of them.
  for (let i = 0; i < planes.length; i++) {
    for (let j = i + 1; j < planes.length; j++) {
      const crease = normalize(cross(planes[i], planes[j]));
      const along = scale(crease, dot(crease, velocity));
      if (lengthOf(along) > 1e-6 && !entersAny(along)) return along;
    }
  }
  return vec3();
}

/** Slide move for a grounded body that can also climb steps up to `stepHeight`. */
export function stepSlideMove(
  world: CollisionWorld,
  body: KinematicBody,
  dt: number,
  settings: MoveSettings,
  ground: ReadonlyVec3,
): MoveResult {
  const startPosition = clone(body.position);
  const startVelocity = clone(body.velocity);

  const slide = slideMove(world, body, dt, settings, ground);
  if (!slide.blocked || settings.stepHeight <= 0) return slide;

  const slidPosition = clone(body.position);
  const slidVelocity = clone(body.velocity);
  const keepSlide = (): MoveResult => {
    copyInto(body.position, slidPosition);
    copyInto(body.velocity, slidVelocity);
    return slide;
  };

  // Lift as far as headroom allows, repeat the move there, then set down again.
  const from = centerOf(body, startPosition);
  const lifted = world.traceBox(from, add(from, vec3(0, settings.stepHeight, 0)), body.halfExtents, {
    mask: settings.mask,
  });
  const rise = lifted.position.y - from.y;
  if (lifted.allSolid || rise < 0.01) return keepSlide();

  setFromCenter(body, lifted.position);
  body.velocity = clone(startVelocity);
  slideMove(world, body, dt, settings, ground);

  const above = centerOf(body);
  const landing = world.traceBox(above, sub(above, vec3(0, rise, 0)), body.halfExtents, {
    mask: settings.mask,
  });
  const onWalkable = landing.normal !== null && landing.normal.y >= settings.minGroundNormalY;
  if (landing.allSolid || !onWalkable) return keepSlide();
  setFromCenter(body, landing.position);

  const stepProgress = horizontalLength(sub(body.position, startPosition));
  const slideProgress = horizontalLength(sub(slidPosition, startPosition));
  if (stepProgress <= slideProgress + 1e-6) return keepSlide();

  return { blocked: false, stepped: body.position.y - startPosition.y };
}

/** Looks for a walkable surface directly beneath the body. */
export function probeGround(
  world: CollisionWorld,
  body: KinematicBody,
  settings: MoveSettings,
  distance = GROUND_PROBE_DISTANCE,
): (GroundContact & { readonly position: Vec3 }) | null {
  const ignore = new Set<ColliderId>();
  const start = centerOf(body);
  const end = sub(start, vec3(0, distance, 0));
  // Steep surfaces are skipped so that they cannot hide a floor beside them, but
  // the resting position is still the first contact: the body cannot pass it.
  let resting: Vec3 | null = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const trace = world.traceBox(start, end, body.halfExtents, { mask: settings.mask, ignore });
    if (trace.allSolid && trace.collider) {
      // Overlapping something. A shallow overlap from below is still the ground;
      // anything else must not hide the floor.
      const inside = world
        .contacts(start, body.halfExtents, 0, { mask: settings.mask, ignore })
        .find(({ collider }) => collider.id === trace.collider!.id);
      if (inside && inside.normal.y >= settings.minGroundNormalY) {
        return { normal: inside.normal, collider: inside.collider, position: clone(body.position) };
      }
      ignore.add(trace.collider.id);
      continue;
    }
    if (!trace.normal || !trace.collider) return null;
    resting ??= sub(trace.position, vec3(0, body.halfExtents.y, 0));
    if (trace.normal.y >= settings.minGroundNormalY) {
      return { normal: trace.normal, collider: trace.collider, position: resting };
    }
    ignore.add(trace.collider.id);
  }
  return null;
}

/** Pushes an overlapping body out of solids. Returns false if it is still stuck. */
export function resolveOverlap(world: CollisionWorld, body: KinematicBody, mask?: number): boolean {
  const original = clone(body.position);
  for (let i = 0; i < 8; i++) {
    const push = world.computePushOut(centerOf(body), body.halfExtents, { mask });
    if (!push) return true;
    body.position = add(body.position, push);
  }
  copyInto(body.position, original);
  return false;
}
