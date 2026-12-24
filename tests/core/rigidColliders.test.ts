import { describe, expect, it } from 'vitest';
import { boxShape, prismShape, transformConvex, transformShape, type ConvexShape } from '../../engine/core/ConvexShape';
import { degToRad, normalize, vec3 } from '../../engine/core/math';
import { quatFromAxisAngle, quatFromYaw } from '../../engine/core/quaternion';
import { BrushCollisionWorld } from '../../engine/physics';

const HALF = vec3(0.4, 0.9, 0.4);
const centredCube = transformShape(boxShape(vec3(1, 1, 1)), vec3(0, -0.5, 0));

/** Overlap of a hull with a shape placed through setPose, and with the same shape baked in place. */
function pair(shape: ConvexShape, position: ReturnType<typeof vec3>, rotation: ReturnType<typeof quatFromYaw>) {
  const moved = new BrushCollisionWorld();
  const id = moved.addRigid(shape, { position: vec3(9, 9, 9), rotation: quatFromYaw(0) });
  moved.setPose(id, position, rotation);
  const baked = new BrushCollisionWorld();
  baked.add(transformConvex(shape, position, rotation));
  return { moved, baked };
}

describe('colliders that turn', () => {
  it('end at their visible corner: a box turned 45 degrees has no invisible spikes', () => {
    const { moved } = pair(centredCube, vec3(0, 0.5, 0), quatFromYaw(degToRad(45)));
    // The corner is 0.707 m from the centre, so a 0.4 m half-width hull fits from 1.11 m.
    expect(moved.computePushOut(vec3(1.12, 0.9, 0), HALF)).toBeNull();
    expect(moved.computePushOut(vec3(1.09, 0.9, 0), HALF)).not.toBeNull();
  });

  it('match the same shape built in place, whatever the orientation', () => {
    const prism = transformShape(prismShape({ sides: 6, height: 1.2, bottomRadius: 0.6 }), vec3(0, -0.6, 0));
    let state = 11;
    const next = () => (state = (state * 1664525 + 1013904223) >>> 0) / 2 ** 32;
    let overlapping = 0;
    for (let i = 0; i < 60; i++) {
      const axis = normalize(vec3(next() - 0.5, next() - 0.5, next() - 0.5));
      const { moved, baked } = pair(i % 2 ? prism : centredCube, vec3(0, 0.6, 0), quatFromAxisAngle(axis, next() * 6));
      for (let j = 0; j < 40; j++) {
        const center = vec3(next() * 3 - 1.5, next() * 3 - 0.9, next() * 3 - 1.5);
        const a = moved.contacts(center, HALF, 0.5);
        const b = baked.contacts(center, HALF, 0.5);
        expect(a.length).toBe(b.length);
        if (a.length === 0) continue;
        expect(a[0].separation).toBeCloseTo(b[0].separation, 6);
        if (a[0].separation < 0) overlapping++;
      }
    }
    expect(overlapping).toBeGreaterThan(200);
  });
});
