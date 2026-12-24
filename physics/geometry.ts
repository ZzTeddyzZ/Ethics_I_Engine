/**
 * Shape helpers shared by the physics world and the query world.
 *
 * `flattenShape` turns any physics shape into convex parts that the query world
 * can hold. Spheres become 32-faced solids, capsules and cylinders 12-sided prisms, and convex
 * hulls without faces become their bounding boxes, so queries against those parts
 * are approximations. The physics backend itself uses the exact shapes.
 */
import { boxShape, boundsOf, prismShape, sphereShape, transformShape, type ConvexShape } from '../core/ConvexShape';
import { add, vec3, type Vec3 } from '../core/math';
import { quatIdentity, quatMultiply, quatRotate, type Quat } from '../core/quaternion';
import type { ShapeSpec } from './backend/types';

const ZERO: Vec3 = { x: 0, y: 0, z: 0 };
const APPROXIMATION_SIDES = 12;

export interface LocalPart {
  /** Convex geometry centred on the part's own origin. */
  readonly local: ConvexShape;
  /** Position and orientation of the part relative to the body origin. */
  readonly position: Vec3;
  readonly rotation: Quat;
}

/**
 * A box centred on its origin. `boxShape` is already centred in X and Z and rests
 * on y = 0, so only the height needs moving.
 */
export function centredBox(halfExtents: Vec3): ConvexShape {
  const size = vec3(halfExtents.x * 2, halfExtents.y * 2, halfExtents.z * 2);
  return transformShape(boxShape(size), vec3(0, -halfExtents.y, 0));
}

/** A prism centred on its origin. */
function centredPrism(radius: number, height: number): ConvexShape {
  return transformShape(prismShape({ sides: APPROXIMATION_SIDES, height, bottomRadius: radius }), vec3(0, -height / 2, 0));
}

/** Approximate query geometry for any shape. */
export function flattenShape(spec: ShapeSpec, position: Vec3 = ZERO, rotation: Quat = quatIdentity()): LocalPart[] {
  switch (spec.kind) {
    case 'compound':
      return spec.children.flatMap((child) =>
        flattenShape(child.shape, add(position, quatRotate(rotation, child.position ?? ZERO)), quatMultiply(rotation, child.rotation ?? quatIdentity())),
      );
    case 'box':
    case 'plane':
      return [{ local: centredBox(spec.halfExtents), position: add(position, quatRotate(rotation, spec.kind === 'box' ? spec.center ?? ZERO : ZERO)), rotation: quatMultiply(rotation, spec.kind === 'box' ? spec.rotation ?? quatIdentity() : quatIdentity()) }];
    case 'sphere':
      return [{ local: transformShape(sphereShape(spec.radius, 8, 4), vec3(0, -spec.radius, 0)), position: add(position, quatRotate(rotation, spec.center ?? ZERO)), rotation }];
    case 'capsule':
      return [{ local: centredPrism(spec.radius, spec.height + spec.radius * 2), position: add(position, quatRotate(rotation, spec.center ?? ZERO)), rotation }];
    case 'cylinder':
      return [{ local: centredPrism(spec.radius, spec.height), position: add(position, quatRotate(rotation, spec.center ?? ZERO)), rotation }];
    case 'convex': {
      if (spec.faces) return [{ local: { vertices: spec.points, faces: spec.faces }, position, rotation }];
      const { min, max } = boundsOf(spec.points.map((p) => vec3(p.x, p.y, p.z)));
      const half = vec3((max.x - min.x) / 2, (max.y - min.y) / 2, (max.z - min.z) / 2);
      const centre = vec3((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2);
      return [{ local: centredBox(half), position: add(position, quatRotate(rotation, centre)), rotation }];
    }
  }
}

/** Volume in cubic metres, used to derive mass from density. Convex hulls are estimated. */
export function volumeOf(spec: ShapeSpec): number {
  switch (spec.kind) {
    case 'box':
    case 'plane':
      return 8 * spec.halfExtents.x * spec.halfExtents.y * spec.halfExtents.z;
    case 'sphere':
      return (4 / 3) * Math.PI * spec.radius ** 3;
    case 'capsule':
      return Math.PI * spec.radius ** 2 * spec.height + (4 / 3) * Math.PI * spec.radius ** 3;
    case 'cylinder':
      return Math.PI * spec.radius ** 2 * spec.height;
    case 'convex': {
      const { min, max } = boundsOf(spec.points.map((p) => vec3(p.x, p.y, p.z)));
      return 0.5 * (max.x - min.x) * (max.y - min.y) * (max.z - min.z);
    }
    case 'compound':
      return spec.children.reduce((sum, child) => sum + volumeOf(child.shape), 0);
  }
}

/** A regular prism centred on its origin, identical in physics, queries and drawing. */
export function prismSpec(options: { sides: number; radius: number; height: number }): ShapeSpec {
  const { sides, radius, height } = options;
  const { vertices, faces } = transformShape(prismShape({ sides, height, bottomRadius: radius }), vec3(0, -height / 2, 0));
  return { kind: 'convex', points: vertices, faces };
}
