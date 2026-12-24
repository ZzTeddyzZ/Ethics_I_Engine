/**
 * Grid navigation built from the collision world.
 *
 * One walkable height per cell, so floors stacked above one another are not
 * supported. Stairs and ramps are, because neighbouring cells may differ by up
 * to a step. Moving things are not in the grid.
 */
import { clone, degToRad, vec3, type ReadonlyVec3, type Vec3 } from '../core/math';
import { CollisionLayer, type CollisionWorld } from '../physics';

export interface NavOptions {
  min: ReadonlyVec3;
  /** `max.y` is where floor probes start, so keep it below roofs. */
  max: ReadonlyVec3;
  cellSize?: number;
  agentWidth?: number;
  agentHeight?: number;
  stepHeight?: number;
  maxSlope?: number;
}

const NEIGHBOURS = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
] as const;

export class NavGrid {
  private constructor(
    private readonly origin: ReadonlyVec3,
    readonly cellSize: number,
    readonly columns: number,
    readonly rows: number,
    /** Floor height per cell, NaN where an agent cannot stand. */
    private readonly floor: Float32Array,
    private readonly stepHeight: number,
    private readonly agentWidth: number,
  ) {}

  static build(collision: CollisionWorld, options: NavOptions): NavGrid {
    const { min, max } = options;
    const size = options.cellSize ?? 0.5;
    const width = options.agentWidth ?? 0.8;
    const height = options.agentHeight ?? 1.8;
    const step = options.stepHeight ?? 0.45;
    const minNormal = Math.cos(degToRad(options.maxSlope ?? 46));
    const columns = Math.ceil((max.x - min.x) / size);
    const rows = Math.ceil((max.z - min.z) / size);
    const floor = new Float32Array(columns * rows).fill(Number.NaN);
    const mask = CollisionLayer.World | CollisionLayer.Prop;
    // The space from a step above the floor to head height must be empty.
    const half = vec3(width / 2, (height - step) / 2, width / 2);
    const down = vec3(0, -1, 0);

    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const x = min.x + (column + 0.5) * size;
        const z = min.z + (row + 0.5) * size;
        const hit = collision.raycast(vec3(x, max.y, z), down, max.y - min.y, { mask });
        if (!hit.collider || !hit.normal || hit.normal.y < minNormal) continue;
        const y = hit.position.y;
        const body = vec3(x, y + step + half.y, z);
        if (collision.computePushOut(body, half, { mask })) continue;
        floor[row * columns + column] = y;
      }
    }
    return new NavGrid(clone(min), size, columns, rows, floor, step, width);
  }

  /** Centre of a cell on its floor. */
  private pointOf(index: number): Vec3 {
    const column = index % this.columns;
    const row = Math.floor(index / this.columns);
    return vec3(
      this.origin.x + (column + 0.5) * this.cellSize,
      this.floor[index],
      this.origin.z + (row + 0.5) * this.cellSize,
    );
  }

  private indexAt(x: number, z: number): number {
    const column = Math.floor((x - this.origin.x) / this.cellSize);
    const row = Math.floor((z - this.origin.z) / this.cellSize);
    if (column < 0 || row < 0 || column >= this.columns || row >= this.rows) return -1;
    return row * this.columns + column;
  }

  isWalkable(point: ReadonlyVec3): boolean {
    const index = this.indexAt(point.x, point.z);
    return index >= 0 && !Number.isNaN(this.floor[index]);
  }

  /** The walkable cell closest to a point, searching a few cells outward. */
  private nearest(point: ReadonlyVec3, reach = 4): number {
    let best = -1;
    let bestDistance = Infinity;
    for (let dr = -reach; dr <= reach; dr++) {
      for (let dc = -reach; dc <= reach; dc++) {
        const index = this.indexAt(point.x + dc * this.cellSize, point.z + dr * this.cellSize);
        if (index < 0 || Number.isNaN(this.floor[index])) continue;
        const at = this.pointOf(index);
        const distance = Math.hypot(at.x - point.x, at.z - point.z) + Math.abs(at.y - point.y);
        if (distance < bestDistance) {
          best = index;
          bestDistance = distance;
        }
      }
    }
    return best;
  }

  private linked(from: number, dc: number, dr: number): number {
    const column = (from % this.columns) + dc;
    const row = Math.floor(from / this.columns) + dr;
    if (column < 0 || row < 0 || column >= this.columns || row >= this.rows) return -1;
    const to = row * this.columns + column;
    // NaN fails the comparison, so blocked cells are rejected here too.
    if (!(Math.abs(this.floor[to] - this.floor[from]) <= this.stepHeight)) return -1;
    // No cutting across the corner of an obstacle.
    if (dc !== 0 && dr !== 0 && (this.linked(from, dc, 0) < 0 || this.linked(from, 0, dr) < 0)) return -1;
    return to;
  }

  /** Waypoints leading from `from` to `to`, or null when there is no way. */
  findPath(from: ReadonlyVec3, to: ReadonlyVec3): Vec3[] | null {
    const start = this.nearest(from);
    const goal = this.nearest(to);
    if (start < 0 || goal < 0) return null;

    const cost = new Map<number, number>([[start, 0]]);
    const parent = new Map<number, number>();
    const open = new MinHeap();
    const closed = new Set<number>();
    const estimate = (index: number): number => {
      const dx = Math.abs((index % this.columns) - (goal % this.columns));
      const dz = Math.abs(Math.floor(index / this.columns) - Math.floor(goal / this.columns));
      return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
    };
    open.push(start, estimate(start));

    while (open.size > 0) {
      const current = open.pop();
      if (current === goal) return this.trace(parent, start, goal, to);
      if (closed.has(current)) continue;
      closed.add(current);
      for (const [dc, dr] of NEIGHBOURS) {
        const next = this.linked(current, dc, dr);
        if (next < 0 || closed.has(next)) continue;
        const total = cost.get(current)! + (dc !== 0 && dr !== 0 ? Math.SQRT2 : 1);
        if (total >= (cost.get(next) ?? Infinity)) continue;
        cost.set(next, total);
        parent.set(next, current);
        open.push(next, total + estimate(next));
      }
    }
    return null;
  }

  /** Whether an agent can walk straight from one point to another. */
  isLineWalkable(a: ReadonlyVec3, b: ReadonlyVec3): boolean {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    if (length < 1e-6) return true;
    const steps = Math.ceil(length / (this.cellSize / 2));
    // Check both shoulders as well as the centre line.
    const side = this.agentWidth / 2 - 0.05;
    const ox = (-dz / length) * side;
    const oz = (dx / length) * side;
    return [-1, 0, 1].every((shoulder) => {
      let previous = Number.NaN;
      for (let i = 0; i <= steps; i++) {
        const x = a.x + (dx * i) / steps + ox * shoulder;
        const z = a.z + (dz * i) / steps + oz * shoulder;
        const index = this.indexAt(x, z);
        const y = index < 0 ? Number.NaN : this.floor[index];
        if (Number.isNaN(y)) return false;
        if (Math.abs(y - previous) > this.stepHeight) return false;
        previous = y;
      }
      return true;
    });
  }

  /** Every walkable cell, for debug drawing. */
  *cells(): Generator<Vec3> {
    for (let i = 0; i < this.floor.length; i++) {
      if (!Number.isNaN(this.floor[i])) yield this.pointOf(i);
    }
  }

  private trace(parent: Map<number, number>, start: number, goal: number, to: ReadonlyVec3): Vec3[] {
    const cells = [goal];
    while (cells[0] !== start) cells.unshift(parent.get(cells[0])!);
    const points = cells.map((index) => this.pointOf(index));
    if (this.indexAt(to.x, to.z) === goal) points[points.length - 1] = clone(to);

    // Skip waypoints that can be passed by walking straight.
    const path: Vec3[] = [];
    let at = 0;
    while (at < points.length - 1) {
      let next = points.length - 1;
      while (next > at + 1 && !this.isLineWalkable(points[at], points[next])) next--;
      path.push(points[next]);
      at = next;
    }
    return path.length ? path : [points[points.length - 1]];
  }
}

/** Binary heap of cell indices by priority. */
class MinHeap {
  private readonly items: { index: number; priority: number }[] = [];

  get size(): number {
    return this.items.length;
  }

  push(index: number, priority: number): void {
    const items = this.items;
    items.push({ index, priority });
    let child = items.length - 1;
    while (child > 0) {
      const parent = (child - 1) >> 1;
      if (items[parent].priority <= items[child].priority) break;
      [items[parent], items[child]] = [items[child], items[parent]];
      child = parent;
    }
  }

  pop(): number {
    const items = this.items;
    const top = items[0];
    const last = items.pop()!;
    if (items.length > 0) {
      items[0] = last;
      for (let parent = 0; ; ) {
        const left = parent * 2 + 1;
        const right = left + 1;
        let smallest = parent;
        if (left < items.length && items[left].priority < items[smallest].priority) smallest = left;
        if (right < items.length && items[right].priority < items[smallest].priority) smallest = right;
        if (smallest === parent) break;
        [items[parent], items[smallest]] = [items[smallest], items[parent]];
        parent = smallest;
      }
    }
    return top.index;
  }
}
