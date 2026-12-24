import { transformConvex, type Bounds, type ConvexShape } from '../core/ConvexShape';
import type { Quat } from '../core/quaternion';
import {
  addScaled,
  clone,
  lengthOf,
  lerpVec3,
  normalize,
  scale,
  vec3,
  type ReadonlyVec3,
  type Vec3,
} from '../core/math';
import {
  TRACE_EPSILON,
  createBrush,
  expandedDistance,
  placeRigidBrush,
  prepareRigidBrush,
  sweepBrush,
  type Brush,
  type RigidBrush,
} from './Brush';
import {
  CollisionLayer,
  type BoxContact,
  type Collider,
  type ColliderId,
  type ColliderOptions,
  type CollisionWorld,
  type QueryOptions,
  type TraceResult,
} from './CollisionWorld';

interface Entry {
  collider: Collider;
  brush: Brush;
  /** Rejects distant queries. Exact, or a sphere's box while a pose is pending. */
  bounds: Bounds;
  /** Present for colliders moved with setPose. */
  readonly rigid?: RigidBrush;
  /** Farthest vertex from the shape's origin. */
  readonly radius: number;
  /**
   * A pose not yet turned into exact geometry. Most moving things are far from
   * every query, so the work waits until a query comes near.
   */
  pending: { readonly position: ReadonlyVec3; readonly rotation: Quat } | null;
}

const POINT = vec3();

/**
 * Static collision world made of convex brushes.
 *
 * Queries scan every collider with a bounding-box rejection test. See
 * docs/PERFORMANCE_GUIDE.md for measured cost and when to add a broadphase.
 */
export class BrushCollisionWorld implements CollisionWorld {
  private readonly entries = new Map<ColliderId, Entry>();
  private nextId: ColliderId = 1;

  add(shape: ConvexShape, options: ColliderOptions = {}): ColliderId {
    const id = this.nextId++;
    const collider: Collider = {
      id,
      shape,
      layer: options.layer ?? CollisionLayer.World,
      name: options.name ?? `collider-${id}`,
      entityId: options.entityId,
    };
    const brush = createBrush(shape);
    this.entries.set(id, { collider, brush, bounds: brush.bounds, radius: 0, pending: null });
    return id;
  }

  remove(id: ColliderId): boolean {
    return this.entries.delete(id);
  }

  addRigid(localShape: ConvexShape, pose: { position: ReadonlyVec3; rotation: Quat }, options: ColliderOptions = {}): ColliderId {
    const id = this.add(transformConvex(localShape, pose.position, pose.rotation), options);
    const rigid = prepareRigidBrush(localShape);
    const radius = Math.max(...localShape.vertices.map(lengthOf));
    this.entries.set(id, { ...this.entries.get(id)!, rigid, radius });
    return id;
  }

  contacts(
    center: ReadonlyVec3,
    halfExtents: ReadonlyVec3,
    margin: number,
    options: QueryOptions = {},
  ): BoxContact[] {
    const reach = vec3(halfExtents.x + margin, halfExtents.y + margin, halfExtents.z + margin);
    const found: BoxContact[] = [];
    for (const { collider, brush } of this.candidates(center, center, reach, options)) {
      let separation = -Infinity;
      let normal: ReadonlyVec3 | null = null;
      for (const plane of brush.planes) {
        const distance = expandedDistance(plane, center, halfExtents);
        if (distance > separation) {
          separation = distance;
          normal = plane.normal;
        }
      }
      if (normal && separation <= margin) found.push({ collider, normal, separation });
    }
    return found;
  }

  separations(id: ColliderId, center: ReadonlyVec3, halfExtents: ReadonlyVec3) {
    const entry = this.entries.get(id);
    return (entry ? this.exact(entry).brush.planes : []).map((plane) => ({
      normal: plane.normal,
      separation: expandedDistance(plane, center, halfExtents),
    }));
  }

  overlapBox(center: ReadonlyVec3, halfExtents: ReadonlyVec3, options: QueryOptions = {}): Collider[] {
    const found: Collider[] = [];
    for (const { collider, brush } of this.candidates(center, center, halfExtents, options)) {
      // Overlap means every face plane of the collider is crossed by the box.
      if (brush.planes.every((plane) => expandedDistance(plane, center, halfExtents) < -TRACE_EPSILON)) found.push(collider);
    }
    return found;
  }

  setPose(id: ColliderId, position: ReadonlyVec3, rotation: Quat): boolean {
    const entry = this.entries.get(id);
    if (!entry?.rigid) return false;
    const { x, y, z } = position;
    const r = entry.radius;
    entry.pending = { position: { x, y, z }, rotation: { ...rotation } };
    entry.bounds = { min: vec3(x - r, y - r, z - r), max: vec3(x + r, y + r, z + r) };
    return true;
  }

  update(id: ColliderId, shape: ConvexShape): boolean {
    const entry = this.entries.get(id);
    if (!entry) return false;
    const brush = createBrush(shape);
    this.entries.set(id, { collider: { ...entry.collider, shape }, brush, bounds: brush.bounds, radius: 0, pending: null });
    return true;
  }

  get(id: ColliderId): Collider | undefined {
    const entry = this.entries.get(id);
    return entry && this.exact(entry).collider;
  }

  /** Builds the exact geometry of a moved collider, if that has not been done. */
  private exact(entry: Entry): Entry {
    if (!entry.pending || !entry.rigid) return entry;
    const { position, rotation } = entry.pending;
    entry.collider = { ...entry.collider, shape: transformConvex(entry.rigid.shape, position, rotation) };
    entry.brush = placeRigidBrush(entry.rigid, position, rotation);
    entry.bounds = entry.brush.bounds;
    entry.pending = null;
    return entry;
  }

  clear(): void {
    this.entries.clear();
  }

  get size(): number {
    return this.entries.size;
  }

  get colliders(): Iterable<Collider> {
    return [...this.entries.values()].map((entry) => this.exact(entry).collider);
  }

  traceBox(
    start: ReadonlyVec3,
    end: ReadonlyVec3,
    halfExtents: ReadonlyVec3,
    options: QueryOptions = {},
  ): TraceResult {
    let fraction = 1;
    let normal: ReadonlyVec3 | null = null;
    let collider: Collider | null = null;
    let startSolid = false;

    for (const entry of this.candidates(start, end, halfExtents, options)) {
      const hit = sweepBrush(entry.brush, start, end, halfExtents);
      if (hit.kind === 'miss') continue;
      if (hit.kind === 'inside') {
        startSolid = true;
        if (hit.allSolid) {
          return {
            fraction: 0,
            position: clone(start),
            normal: null,
            collider: entry.collider,
            startSolid: true,
            allSolid: true,
          };
        }
        continue;
      }
      // On a tie the flatter surface wins, so a box resting in the crease between
      // a floor and a steep slope is reported as standing on the floor.
      const tied = normal !== null && Math.abs(hit.fraction - fraction) < 1e-9;
      if (tied ? hit.normal.y > normal!.y : hit.fraction < fraction) {
        fraction = hit.fraction;
        normal = hit.normal;
        collider = entry.collider;
      }
    }

    return {
      fraction,
      position: fraction === 1 ? clone(end) : lerpVec3(start, end, fraction),
      normal,
      collider,
      startSolid,
      allSolid: false,
    };
  }

  raycast(
    origin: ReadonlyVec3,
    direction: ReadonlyVec3,
    maxDistance: number,
    options: QueryOptions = {},
  ): TraceResult & { readonly distance: number } {
    const end = addScaled(origin, normalize(direction), maxDistance);
    const trace = this.traceBox(origin, end, POINT, options);
    return { ...trace, distance: trace.fraction * maxDistance };
  }

  computePushOut(
    center: ReadonlyVec3,
    halfExtents: ReadonlyVec3,
    options: QueryOptions = {},
  ): Vec3 | null {
    for (const { brush } of this.candidates(center, center, halfExtents, options)) {
      let shallowest = -Infinity;
      let normal: ReadonlyVec3 | null = null;
      for (const plane of brush.planes) {
        const distance = expandedDistance(plane, center, halfExtents);
        if (distance > shallowest) {
          shallowest = distance;
          normal = plane.normal;
        }
      }
      if (normal && shallowest <= 0) return scale(normal, -shallowest + TRACE_EPSILON);
    }
    return null;
  }

  private *candidates(
    start: ReadonlyVec3,
    end: ReadonlyVec3,
    half: ReadonlyVec3,
    { mask = CollisionLayer.All, ignore }: QueryOptions,
  ): Generator<Entry> {
    const margin = TRACE_EPSILON * 2;
    const minX = Math.min(start.x, end.x) - half.x - margin;
    const maxX = Math.max(start.x, end.x) + half.x + margin;
    const minY = Math.min(start.y, end.y) - half.y - margin;
    const maxY = Math.max(start.y, end.y) + half.y + margin;
    const minZ = Math.min(start.z, end.z) - half.z - margin;
    const maxZ = Math.max(start.z, end.z) + half.z + margin;

    const near = ({ min, max }: Bounds): boolean =>
      min.x <= maxX && max.x >= minX && min.z <= maxZ && max.z >= minZ && min.y <= maxY && max.y >= minY;

    for (const entry of this.entries.values()) {
      if (!near(entry.bounds)) continue;
      if ((entry.collider.layer & mask) === 0) continue;
      if (ignore?.has(entry.collider.id)) continue;
      if (entry.pending && !near(this.exact(entry).bounds)) continue;
      yield entry;
    }
  }
}
