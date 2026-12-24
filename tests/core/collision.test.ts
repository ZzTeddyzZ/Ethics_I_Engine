import { describe, expect, it } from 'vitest';
import {
  boxShape,
  degToRad,
  dot,
  prismShape,
  rampShape,
  transformShape,
  vec3,
  type ReadonlyVec3,
} from '../../engine/core';
import { BrushCollisionWorld, CollisionLayer, TRACE_EPSILON } from '../../engine/physics';

const HALF = vec3(0.4, 0.9, 0.4);

describe('BrushCollisionWorld', () => {
  it('stops a box just short of a surface', () => {
    const world = new BrushCollisionWorld();
    world.add(transformShape(boxShape(vec3(2, 2, 2)), vec3(0, 0, 5)));
    const trace = world.traceBox(vec3(0, 1, 0), vec3(0, 1, 10), HALF);
    expect(trace.position.z).toBeCloseTo(4 - 0.4 - TRACE_EPSILON, 6);
    expect(trace.normal).toMatchObject({ z: -1 });
  });

  it('does not tunnel through thin walls at any speed', () => {
    const world = new BrushCollisionWorld();
    world.add(transformShape(boxShape(vec3(10, 4, 0.01)), vec3(0, 0, 5)));
    expect(world.traceBox(vec3(0, 1, 0), vec3(0, 1, 100000), HALF).position.z).toBeLessThan(5);
  });

  it('collides with rotated corners exactly', () => {
    const world = new BrushCollisionWorld();
    world.add(transformShape(boxShape(vec3(2, 2, 2)), vec3(), degToRad(45)));
    const corner = Math.SQRT2;
    const passing = world.traceBox(vec3(corner + 0.41, 1, -5), vec3(corner + 0.41, 1, 5), HALF);
    expect(passing.fraction).toBe(1);
    const touching = world.traceBox(vec3(corner + 0.35, 1, -5), vec3(corner + 0.35, 1, 5), HALF);
    expect(touching.fraction).toBeLessThan(1);
  });

  it('does not collide with empty space beyond the thin end of a ramp', () => {
    const world = new BrushCollisionWorld();
    world.add(rampShape(vec3(2, 2, 4)));
    // The slope plane continues below the floor here, but the ramp itself has ended.
    const trace = world.traceBox(vec3(-5, 0.9, -2.45), vec3(5, 0.9, -2.45), HALF);
    expect(trace.fraction).toBe(1);
  });

  it('agrees with a brute-force separation search around slanted edges', () => {
    // Slanted edges need planes that belong to neither shape's faces. The search
    // tries many directions, so finding a gap proves that the two do not overlap.
    const shape = transformShape(
      prismShape({ sides: 3, height: 1.5, bottomRadius: 1.2, topRadius: 0 }),
      vec3(),
      degToRad(20),
    );
    const world = new BrushCollisionWorld();
    world.add(shape);
    const directions = Array.from({ length: 6000 }, (_, i) => {
      const y = 1 - (2 * (i + 0.5)) / 6000;
      const angle = i * 2.399963;
      const radius = Math.sqrt(1 - y * y);
      return vec3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    });
    const half = vec3(0.3, 0.3, 0.3);
    const gap = (center: ReadonlyVec3): number =>
      Math.max(
        ...directions.map(
          (d) =>
            dot(center, d) -
            half.x * (Math.abs(d.x) + Math.abs(d.y) + Math.abs(d.z)) -
            Math.max(...shape.vertices.map((v) => dot(v, d))),
        ),
      );

    const disagreements: string[] = [];
    let overlapping = 0;
    for (let i = 0; i < 12 ** 3; i++) {
      const cell = [i % 12, Math.floor(i / 12) % 12, Math.floor(i / 144)];
      const center = vec3(cell[0] * 0.27 - 1.5, cell[1] * 0.2 - 0.3, cell[2] * 0.27 - 1.5);
      const separation = gap(center);
      if (Math.abs(separation) < 0.02) continue;
      const overlap = world.computePushOut(center, half) !== null;
      if (overlap) overlapping++;
      if (overlap === separation > 0) disagreements.push(`${JSON.stringify(center)} gap ${separation}`);
    }
    expect(overlapping).toBeGreaterThan(50);
    expect(disagreements).toEqual([]);
  }, 30000);

  it('prefers the flatter surface when a box touches two at once', () => {
    for (const rampFirst of [true, false]) {
      const world = new BrushCollisionWorld();
      const addRamp = () => world.add(transformShape(rampShape(vec3(4, 4, 2)), vec3(0, 0, 1.4)));
      const addFloor = () => world.add(transformShape(boxShape(vec3(20, 1, 20)), vec3(0, -1, 0)));
      for (const step of rampFirst ? [addRamp, addFloor] : [addFloor, addRamp]) step();
      const trace = world.traceBox(
        vec3(0, 0.9 + TRACE_EPSILON / 2, 0.0001),
        vec3(0, 0.8, 0.0001),
        HALF,
      );
      expect(trace.fraction).toBe(0);
      expect(trace.normal!.y).toBeCloseTo(1);
    }
  });

  it('reports rays, layers and removal', () => {
    const world = new BrushCollisionWorld();
    const prop = world.add(transformShape(prismShape({ sides: 8, height: 2, bottomRadius: 0.5 }), vec3(0, 0, 3)), {
      layer: CollisionLayer.Prop,
      name: 'barrel',
    });
    world.add(transformShape(boxShape(vec3(4, 4, 1)), vec3(0, 0, 10)), { name: 'wall' });
    const cast = (mask?: number) => world.raycast(vec3(0, 1, 0), vec3(0, 0, 2), 50, { mask });

    expect(cast().collider?.name).toBe('barrel');
    expect(cast(CollisionLayer.World).collider?.name).toBe('wall');
    expect(cast(CollisionLayer.World).distance).toBeCloseTo(9.5, 2);
    expect(world.remove(prop)).toBe(true);
    expect(cast().collider?.name).toBe('wall');
  });

  it('identifies and resolves overlap by the shortest way out', () => {
    const world = new BrushCollisionWorld();
    world.add(boxShape(vec3(10, 1, 10)));
    const center = vec3(0, 1.8, 0);
    expect(world.traceBox(center, vec3(1, 1.8, 0), HALF)).toMatchObject({ allSolid: true, fraction: 0 });
    const push = world.computePushOut(center, HALF)!;
    expect(push.y).toBeCloseTo(0.1 + TRACE_EPSILON);
    expect(world.computePushOut(vec3(0, 1.8 + push.y, 0), HALF)).toBeNull();
  });
});
