import {
  add,
  cross,
  dot,
  normalize,
  rotateYaw,
  scale,
  sub,
  vec3,
  type ReadonlyVec3,
  type Vec3,
} from './math';
import { quatRotate, type Quat } from './quaternion';

/**
 * Convex polyhedron shared by rendering and collision.
 *
 * Both consume the same faces, so what the player sees and what the player
 * collides with cannot drift apart.
 */
export interface ConvexShape {
  readonly vertices: readonly ReadonlyVec3[];
  /** Vertex indices per face, wound consistently around an outward normal. */
  readonly faces: readonly (readonly number[])[];
  /** Drawn with normals that point away from the middle, as on a sphere. */
  readonly smooth?: boolean;
}

export interface Bounds {
  readonly min: ReadonlyVec3;
  readonly max: ReadonlyVec3;
}

/** Outward for faces produced by `createConvexShape`. */
export function faceNormal(shape: ConvexShape, face: readonly number[]): Vec3 {
  const a = shape.vertices[face[0]];
  return normalize(cross(sub(shape.vertices[face[1]], a), sub(shape.vertices[face[2]], a)));
}

export function boundsOf(vertices: readonly ReadonlyVec3[]): Bounds {
  const min = vec3(Infinity, Infinity, Infinity);
  const max = vec3(-Infinity, -Infinity, -Infinity);
  for (const v of vertices) {
    min.x = Math.min(min.x, v.x);
    min.y = Math.min(min.y, v.y);
    min.z = Math.min(min.z, v.z);
    max.x = Math.max(max.x, v.x);
    max.y = Math.max(max.y, v.y);
    max.z = Math.max(max.z, v.z);
  }
  return { min, max };
}

/** Builds a shape, correcting any face whose winding points inward. */
export function createConvexShape(
  vertices: readonly ReadonlyVec3[],
  faces: readonly (readonly number[])[],
): ConvexShape {
  const centroid = scale(vertices.reduce<Vec3>((sum, v) => add(sum, v), vec3()), 1 / vertices.length);
  const draft: ConvexShape = { vertices, faces };
  const oriented = faces.map((face) => {
    const outward = dot(faceNormal(draft, face), sub(vertices[face[0]], centroid)) >= 0;
    return outward ? [...face] : [...face].reverse();
  });
  return { vertices, faces: oriented };
}

/** Box standing on the origin: centred in X/Z, base at y = 0. */
export function boxShape(size: ReadonlyVec3): ConvexShape {
  const x = size.x / 2;
  const z = size.z / 2;
  const h = size.y;
  return createConvexShape(
    [
      vec3(-x, 0, -z), vec3(x, 0, -z), vec3(x, 0, z), vec3(-x, 0, z),
      vec3(-x, h, -z), vec3(x, h, -z), vec3(x, h, z), vec3(-x, h, z),
    ],
    [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]],
  );
}

/** Wedge standing on the origin, rising from its -Z edge to full height at +Z. */
export function rampShape(size: ReadonlyVec3): ConvexShape {
  const x = size.x / 2;
  const z = size.z / 2;
  return createConvexShape(
    [
      vec3(-x, 0, -z), vec3(x, 0, -z), vec3(x, 0, z), vec3(-x, 0, z),
      vec3(-x, size.y, z), vec3(x, size.y, z),
    ],
    [[0, 1, 2, 3], [0, 1, 5, 4], [2, 3, 4, 5], [0, 3, 4], [1, 2, 5]],
  );
}

export interface PrismOptions {
  sides: number;
  height: number;
  bottomRadius: number;
  /** Equal to bottomRadius for a column, smaller to taper, 0 for a point. */
  topRadius?: number;
}

/** Regular prism, frustum or pyramid standing on the origin. */
export function prismShape(options: PrismOptions): ConvexShape {
  const { sides, height, bottomRadius } = options;
  const topRadius = options.topRadius ?? bottomRadius;
  const ring = (radius: number, y: number): Vec3[] =>
    Array.from({ length: sides }, (_, i) => {
      const angle = ((i + 0.5) / sides) * Math.PI * 2;
      return vec3(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
    });
  const base = Array.from({ length: sides }, (_, i) => i);
  const next = (i: number): number => (i + 1) % sides;

  if (topRadius < 1e-6) {
    return createConvexShape(
      [...ring(bottomRadius, 0), vec3(0, height, 0)],
      [base, ...base.map((i) => [i, next(i), sides])],
    );
  }
  return createConvexShape(
    [...ring(bottomRadius, 0), ...ring(topRadius, height)],
    [base, base.map((i) => i + sides), ...base.map((i) => [i, next(i), next(i) + sides, i + sides])],
  );
}

/** Sphere resting on the origin, made of `sides` slices and `bands` rows. */
export function sphereShape(radius: number, sides = 24, bands = 12): ConvexShape {
  const vertices: Vec3[] = [vec3(0, 0, 0)];
  for (let band = 1; band < bands; band++) {
    const polar = Math.PI * (1 - band / bands);
    for (let side = 0; side < sides; side++) {
      const angle = (side / sides) * Math.PI * 2;
      const ring = Math.sin(polar) * radius;
      vertices.push(vec3(Math.sin(angle) * ring, radius + Math.cos(polar) * radius, Math.cos(angle) * ring));
    }
  }
  const top = vertices.push(vec3(0, radius * 2, 0)) - 1;
  const at = (band: number, side: number): number => 1 + (band - 1) * sides + (side % sides);
  const faces: number[][] = [];
  for (let side = 0; side < sides; side++) {
    faces.push([0, at(1, side), at(1, side + 1)]);
    for (let band = 1; band < bands - 1; band++) {
      faces.push([at(band, side), at(band, side + 1), at(band + 1, side + 1), at(band + 1, side)]);
    }
    faces.push([top, at(bands - 1, side), at(bands - 1, side + 1)]);
  }
  return { ...createConvexShape(vertices, faces), smooth: true };
}

export function transformShape(shape: ConvexShape, position: ReadonlyVec3, yaw = 0): ConvexShape {
  return {
    ...shape,
    vertices: shape.vertices.map((v) => add(yaw === 0 ? v : rotateYaw(v, yaw), position)),
  };
}

/** Unique undirected edges, for wireframes and separating-axis tests. */
export function edgesOf(shape: ConvexShape): [Vec3, Vec3][] {
  const seen = new Set<string>();
  const edges: [Vec3, Vec3][] = [];
  for (const face of shape.faces) {
    face.forEach((a, i) => {
      const b = face[(i + 1) % face.length];
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      if (seen.has(key)) return;
      seen.add(key);
      edges.push([{ ...shape.vertices[a] }, { ...shape.vertices[b] }]);
    });
  }
  return edges;
}

/** Places a shape with an arbitrary orientation. */
export function transformConvex(shape: ConvexShape, position: ReadonlyVec3, rotation: Quat): ConvexShape {
  return { ...shape, vertices: shape.vertices.map((v) => add(quatRotate(rotation, v), position)) };
}
