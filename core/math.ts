/**
 * Minimal vector maths for simulation code.
 *
 * Deliberately independent of Babylon.js so that physics and gameplay can run
 * headlessly in tests, tools and (eventually) servers.
 *
 * Conventions: metres, seconds, radians. Left-handed, Y up, +Z forward.
 * Positive yaw turns right; positive pitch looks down (matching Babylon.js).
 */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type ReadonlyVec3 = Readonly<Vec3>;

export const vec3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });
export const clone = (v: ReadonlyVec3): Vec3 => ({ x: v.x, y: v.y, z: v.z });

export function copyInto(target: Vec3, source: ReadonlyVec3): Vec3 {
  target.x = source.x;
  target.y = source.y;
  target.z = source.z;
  return target;
}

export const add = (a: ReadonlyVec3, b: ReadonlyVec3): Vec3 => vec3(a.x + b.x, a.y + b.y, a.z + b.z);
export const sub = (a: ReadonlyVec3, b: ReadonlyVec3): Vec3 => vec3(a.x - b.x, a.y - b.y, a.z - b.z);
export const scale = (v: ReadonlyVec3, s: number): Vec3 => vec3(v.x * s, v.y * s, v.z * s);
export const addScaled = (a: ReadonlyVec3, b: ReadonlyVec3, s: number): Vec3 =>
  vec3(a.x + b.x * s, a.y + b.y * s, a.z + b.z * s);
export const dot = (a: ReadonlyVec3, b: ReadonlyVec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: ReadonlyVec3, b: ReadonlyVec3): Vec3 =>
  vec3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const lengthOf = (v: ReadonlyVec3): number => Math.hypot(v.x, v.y, v.z);
export const horizontalLength = (v: ReadonlyVec3): number => Math.hypot(v.x, v.z);
export const lerpVec3 = (a: ReadonlyVec3, b: ReadonlyVec3, t: number): Vec3 =>
  vec3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);

/** Returns the zero vector when the input has no usable length. */
export function normalize(v: ReadonlyVec3): Vec3 {
  const length = lengthOf(v);
  return length > 1e-9 ? scale(v, 1 / length) : vec3();
}

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const degToRad = (degrees: number): number => (degrees * Math.PI) / 180;
export const radToDeg = (radians: number): number => (radians * 180) / Math.PI;

/** Unit view direction for a yaw/pitch pair. */
export function directionFromAngles(yaw: number, pitch = 0): Vec3 {
  const horizontal = Math.cos(pitch);
  return vec3(Math.sin(yaw) * horizontal, -Math.sin(pitch), Math.cos(yaw) * horizontal);
}

/** Unit vector pointing to the right of the given yaw, always horizontal. */
export const rightFromYaw = (yaw: number): Vec3 => vec3(Math.cos(yaw), 0, -Math.sin(yaw));

export function rotateYaw(v: ReadonlyVec3, yaw: number): Vec3 {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
}
