import { boundsOf, edgesOf, faceNormal, type Bounds, type ConvexShape } from '../core/ConvexShape';
import { add, cross, dot, lengthOf, normalize, sub, vec3, type ReadonlyVec3, type Vec3 } from '../core/math';
import { quatRotate, type Quat } from '../core/quaternion';

/** Gap, in metres, kept between a moving box and the surface that stopped it. */
export const TRACE_EPSILON = 0.001;

export interface Plane {
  readonly normal: ReadonlyVec3;
  readonly distance: number;
}

/** Convex shape prepared for box sweeps. */
export interface Brush {
  readonly bounds: Bounds;
  readonly planes: readonly Plane[];
}

const AXES: readonly ReadonlyVec3[] = [vec3(1, 0, 0), vec3(0, 1, 0), vec3(0, 0, 1)];

/**
 * Prepares a shape so that sweeping a box against it reduces to clipping a line.
 *
 * Moving a box against a convex shape equals moving a point against the
 * Minkowski sum of the two. That sum's faces can only come from the shape's
 * faces, the box's faces, or a cross product of one edge from each. Including
 * all three sets keeps corners exact, where using face planes alone would make
 * sloped or rotated shapes collide with empty space near their edges.
 */
export function createBrush(shape: ConvexShape): Brush {
  return placeRigidBrush(prepareRigidBrush(shape), vec3(), { x: 0, y: 0, z: 0, w: 1 });
}

/** A shape prepared so that its brush can be rebuilt cheaply at any orientation. */
export interface RigidBrush {
  readonly shape: ConvexShape;
  readonly faceNormals: readonly ReadonlyVec3[];
  /** One direction per set of parallel edges. */
  readonly edgeDirections: readonly ReadonlyVec3[];
}

export function prepareRigidBrush(shape: ConvexShape): RigidBrush {
  const edgeDirections: Vec3[] = [];
  for (const [a, b] of edgesOf(shape)) {
    const direction = normalize(sub(b, a));
    if (!edgeDirections.some((known) => Math.abs(dot(known, direction)) > 0.999999)) edgeDirections.push(direction);
  }
  return { shape, faceNormals: shape.faces.map((face) => faceNormal(shape, face)), edgeDirections };
}

/**
 * The brush of a rigid shape at a pose.
 *
 * Only the shape's own normals and edges turn with it. The planes that come from
 * the moving box stay aligned with the world, because that box never turns.
 * Turning those as well leaves invisible spikes beyond the shape's corners.
 */
export function placeRigidBrush(rigid: RigidBrush, position: ReadonlyVec3, rotation: Quat): Brush {
  const vertices = rigid.shape.vertices.map((vertex) => add(quatRotate(rotation, vertex), position));
  const normals: Vec3[] = [];
  const include = (candidate: Vec3): void => {
    if (lengthOf(candidate) < 1e-6) return;
    const normal = normalize(candidate);
    if (!normals.some((existing) => dot(existing, normal) > 0.999999)) normals.push(normal);
  };
  const includeBoth = (candidate: Vec3): void => {
    include(candidate);
    include(vec3(-candidate.x, -candidate.y, -candidate.z));
  };
  for (const normal of rigid.faceNormals) include(quatRotate(rotation, normal));
  for (const axis of AXES) includeBoth({ ...axis });
  for (const direction of rigid.edgeDirections) {
    const edge = quatRotate(rotation, direction);
    for (const axis of AXES) includeBoth(cross(edge, axis));
  }
  return {
    bounds: boundsOf(vertices),
    planes: normals.map((normal) => {
      let distance = -Infinity;
      for (const vertex of vertices) distance = Math.max(distance, dot(vertex, normal));
      return { normal, distance };
    }),
  };
}

/** Distance from the box centre to the plane, once the plane is grown by the box. */
export function expandedDistance(
  plane: Plane,
  center: ReadonlyVec3,
  halfExtents: ReadonlyVec3,
): number {
  const { normal } = plane;
  const reach =
    Math.abs(normal.x) * halfExtents.x +
    Math.abs(normal.y) * halfExtents.y +
    Math.abs(normal.z) * halfExtents.z;
  return dot(normal, center) - plane.distance - reach;
}

export type BrushHit =
  | { readonly kind: 'miss' }
  | { readonly kind: 'hit'; readonly fraction: number; readonly normal: ReadonlyVec3 }
  | { readonly kind: 'inside'; readonly allSolid: boolean };

const MISS: BrushHit = { kind: 'miss' };

/** Clips the movement of a box against one brush. */
export function sweepBrush(
  brush: Brush,
  start: ReadonlyVec3,
  end: ReadonlyVec3,
  halfExtents: ReadonlyVec3,
): BrushHit {
  let enter = -1;
  let leave = 1;
  let entryPlane: Plane | null = null;
  let startsOutside = false;
  let endsOutside = false;

  for (const plane of brush.planes) {
    const from = expandedDistance(plane, start, halfExtents);
    const to = expandedDistance(plane, end, halfExtents);
    if (from > 0) startsOutside = true;
    if (to > 0) endsOutside = true;

    // Entirely in front of one plane means no contact with the brush.
    if (from > 0 && (to >= TRACE_EPSILON || to >= from)) return MISS;
    if (from <= 0 && to <= 0) continue;

    if (from > to) {
      const fraction = Math.max(0, (from - TRACE_EPSILON) / (from - to));
      if (fraction > enter) {
        enter = fraction;
        entryPlane = plane;
      }
    } else {
      leave = Math.min(leave, (from + TRACE_EPSILON) / (from - to));
    }
  }

  if (!startsOutside) return { kind: 'inside', allSolid: !endsOutside };
  if (entryPlane && enter < leave) return { kind: 'hit', fraction: enter, normal: entryPlane.normal };
  return MISS;
}
