import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { faceNormal, type ConvexShape } from '../core/ConvexShape';
import { add, cross, dot, lengthOf, normalize, scale, sub, vec3, type ReadonlyVec3, type Vec3 } from '../core/math';

/** Texture axes for a face: U runs horizontally, V runs up the surface. */
function textureAxes(normal: ReadonlyVec3): { u: ReadonlyVec3; v: ReadonlyVec3 } {
  if (Math.abs(normal.y) > 0.999) return { u: vec3(1, 0, 0), v: vec3(0, 0, 1) };
  const u = normalize(cross(vec3(0, 1, 0), normal));
  return { u, v: cross(normal, u) };
}

const centreOf = ({ vertices }: ConvexShape): Vec3 =>
  scale(vertices.reduce<Vec3>((sum, vertex) => add(sum, vertex), vec3()), 1 / vertices.length);

/** Texture coordinates around a sphere, in metres along its surface. */
function wrapAround(points: readonly ReadonlyVec3[]): { u: number; v: number }[] {
  const radius = lengthOf(points[0]);
  const angles = points.map(({ x, z }) => (Math.hypot(x, z) < radius * 1e-4 ? null : Math.atan2(x, z)));
  const known = angles.filter((angle) => angle !== null);
  // Faces that straddle the seam would otherwise stretch the texture right around.
  const straddles = Math.max(...known) - Math.min(...known) > Math.PI;
  const turned = angles.map((angle) => (angle !== null && straddles && angle < 0 ? angle + Math.PI * 2 : angle));
  const around = turned.filter((angle) => angle !== null).reduce((sum, angle) => sum + angle, 0) / known.length;
  return points.map(({ y }, i) => ({ u: (turned[i] ?? around) * radius, v: Math.asin(Math.max(-1, Math.min(1, y / radius))) * radius }));
}

/**
 * Combines shapes into one flat-shaded mesh.
 *
 * With a `tile` size, coordinates are measured in metres so patterns line up
 * across separate pieces. With `null`, the texture is fitted to each face.
 */
export function createShapeMesh(
  name: string,
  shapes: readonly ConvexShape[],
  tile: number | null,
  scene: Scene,
): Mesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (const shape of shapes) {
    const middle = shape.smooth ? centreOf(shape) : null;
    for (const face of shape.faces) {
      const normal = faceNormal(shape, face);
      const points = face.map((index) => shape.vertices[index]);
      const first = positions.length / 3;
      if (middle) {
        const texture = wrapAround(points.map((point) => sub(point, middle)));
        points.forEach((point, i) => {
          const outward = normalize(sub(point, middle));
          positions.push(point.x, point.y, point.z);
          normals.push(outward.x, outward.y, outward.z);
          uvs.push(texture[i].u / (tile ?? 1), texture[i].v / (tile ?? 1));
        });
      } else {
        const { u, v } = textureAxes(normal);
        const us = points.map((point) => dot(point, u));
        const vs = points.map((point) => dot(point, v));
        const fit = (values: number[], value: number): number => {
          if (tile !== null) return value / tile;
          const low = Math.min(...values);
          return (value - low) / (Math.max(...values) - low || 1);
        };
        points.forEach((point, i) => {
          positions.push(point.x, point.y, point.z);
          normals.push(normal.x, normal.y, normal.z);
          uvs.push(fit(us, us[i]), fit(vs, vs[i]));
        });
      }
      // Babylon.js treats the opposite winding to our outward normals as front-facing.
      for (let i = 1; i < points.length - 1; i++) indices.push(first, first + i + 1, first + i);
    }
  }

  const data = new VertexData();
  data.positions = positions;
  data.normals = normals;
  data.uvs = uvs;
  data.indices = indices;
  const mesh = new Mesh(name, scene);
  data.applyToMesh(mesh);
  mesh.isPickable = false;
  return mesh;
}
