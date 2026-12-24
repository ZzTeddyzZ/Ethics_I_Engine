/**
 * Unit quaternions for orientation. Same conventions as the rest of the engine:
 * left-handed, Y up. A yaw of +θ about Y equals Babylon.js `rotation.y = θ`.
 */
import { scale, vec3, type ReadonlyVec3, type Vec3 } from './math';

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export const quatIdentity = (): Quat => ({ x: 0, y: 0, z: 0, w: 1 });

export function quatFromAxisAngle(axis: ReadonlyVec3, angle: number): Quat {
  const length = Math.hypot(axis.x, axis.y, axis.z) || 1;
  const s = Math.sin(angle / 2) / length;
  return { x: axis.x * s, y: axis.y * s, z: axis.z * s, w: Math.cos(angle / 2) };
}

/** Rotation about the vertical axis, matching the engine's yaw. */
export const quatFromYaw = (yaw: number): Quat => quatFromAxisAngle({ x: 0, y: 1, z: 0 }, yaw);

export function quatMultiply(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

export const quatConjugate = (q: Quat): Quat => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });

export function quatNormalize(q: Quat): Quat {
  const length = Math.hypot(q.x, q.y, q.z, q.w) || 1;
  return { x: q.x / length, y: q.y / length, z: q.z / length, w: q.w / length };
}

/** Rotates a vector by a unit quaternion. */
export function quatRotate(q: Quat, v: ReadonlyVec3): Vec3 {
  const p = quatMultiply(quatMultiply(q, { x: v.x, y: v.y, z: v.z, w: 0 }), quatConjugate(q));
  return { x: p.x, y: p.y, z: p.z };
}

/** Spherical interpolation along the shortest arc. */
export function quatSlerp(a: Quat, b: Quat, t: number): Quat {
  let cos = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w;
  const target = cos < 0 ? { x: -b.x, y: -b.y, z: -b.z, w: -b.w } : b;
  cos = Math.abs(cos);
  if (cos > 0.9995) {
    return quatNormalize({
      x: a.x + (target.x - a.x) * t,
      y: a.y + (target.y - a.y) * t,
      z: a.z + (target.z - a.z) * t,
      w: a.w + (target.w - a.w) * t,
    });
  }
  const theta = Math.acos(cos);
  const sa = Math.sin((1 - t) * theta) / Math.sin(theta);
  const sb = Math.sin(t * theta) / Math.sin(theta);
  return { x: a.x * sa + target.x * sb, y: a.y * sa + target.y * sb, z: a.z * sa + target.z * sb, w: a.w * sa + target.w * sb };
}

/** Yaw recovered from a quaternion that is a pure rotation about Y, for legacy code. */
export const quatYaw = (q: Quat): number => 2 * Math.atan2(q.y, q.w);

/** Constant angular velocity, in radians per second, that turns one orientation into another. */
export function angularVelocityBetween(from: Quat, to: Quat, seconds: number): Vec3 {
  let turn = quatMultiply(to, quatConjugate(from));
  if (turn.w < 0) turn = { x: -turn.x, y: -turn.y, z: -turn.z, w: -turn.w };
  const sine = Math.hypot(turn.x, turn.y, turn.z);
  if (sine < 1e-9) return vec3();
  return scale(vec3(turn.x, turn.y, turn.z), (2 * Math.atan2(sine, turn.w)) / (sine * seconds));
}
