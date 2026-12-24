import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { HavokBackend } from '../../engine/physics/backend/babylon/HavokBackend';
import type { BodyMotion, Pose, ShapeEntry, ShapeSpec, SurfaceProperties } from '../../engine/physics/backend/types';
import type { Vec3 } from '../../engine/core/math';
import { quatIdentity, quatFromAxisAngle } from '../../engine/core/quaternion';

export const TICK = 1 / 120;

export const SURFACE: SurfaceProperties = {
  friction: 0.6,
  staticFriction: 0.6,
  restitution: 0.1,
  frictionCombine: 'average',
  restitutionCombine: 'average',
  density: 1000,
};

export const ALL = { layer: 1, mask: 0xffff };

export const pose = (x = 0, y = 0, z = 0, rotation = quatIdentity()): Pose => ({ position: { x, y, z }, rotation });
export const rotZ = (angle: number) => quatFromAxisAngle({ x: 0, y: 0, z: 1 }, angle);
export const rotX = (angle: number) => quatFromAxisAngle({ x: 1, y: 0, z: 0 }, angle);

export const box = (hx: number, hy: number, hz: number, extra: { center?: Vec3 } = {}): ShapeSpec => ({
  kind: 'box',
  halfExtents: { x: hx, y: hy, z: hz },
  ...extra,
});

export const entry = (spec: ShapeSpec, options: { surface?: Partial<SurfaceProperties>; filter?: { layer: number; mask: number }; trigger?: boolean } = {}): ShapeEntry => ({
  spec,
  options: { surface: { ...SURFACE, ...options.surface }, filter: options.filter ?? ALL, trigger: options.trigger },
});

export async function createWorld(gravityY = -9.81) {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const backend = await HavokBackend.create(scene, { gravity: { x: 0, y: gravityY, z: 0 } });
  let nextId = 1;
  const add = (motion: BodyMotion, at: Pose, shapes: ShapeEntry[], mass?: number, reportEvents = false): number => {
    const id = nextId++;
    backend.createBody(id, { motion, pose: at, mass, reportEvents });
    backend.setShapes(id, shapes);
    if (motion === 'dynamic' && mass !== undefined) backend.setMass(id, mass);
    return id;
  };
  const run = (seconds: number, each?: () => void) => {
    for (let i = 0; i < Math.round(seconds / TICK); i++) {
      backend.step(TICK);
      each?.();
    }
  };
  const floor = (y = 0, filter = ALL) => add('static', pose(0, y - 0.5, 0), [entry(box(60, 0.5, 60), { filter })]);
  return {
    scene,
    backend,
    add,
    run,
    floor,
    dispose() {
      backend.dispose();
      scene.dispose();
      engine.dispose();
    },
  };
}
