import { cross, directionFromAngles, dot, rightFromYaw, sub, type ReadonlyVec3, type Vec3 } from '../core/math';

/** Renderer-independent description of a first-person view. Angles in radians. */
export interface CameraPose {
  position: Vec3;
  yaw: number;
  pitch: number;
}

/**
 * Where a world point appears on a view of the given size, in pixels.
 * Returns null for points behind the camera or well off screen.
 */
export function projectPoint(
  point: ReadonlyVec3,
  pose: CameraPose,
  verticalFov: number,
  width: number,
  height: number,
): { x: number; y: number; depth: number } | null {
  const forward = directionFromAngles(pose.yaw, pose.pitch);
  const right = rightFromYaw(pose.yaw);
  const offset = sub(point, pose.position);
  const depth = dot(offset, forward);
  if (depth <= 0.1) return null;
  const focal = height / 2 / Math.tan(verticalFov / 2);
  const x = width / 2 + (dot(offset, right) / depth) * focal;
  const y = height / 2 - (dot(offset, cross(forward, right)) / depth) * focal;
  return x < -50 || x > width + 50 || y < -50 || y > height + 50 ? null : { x, y, depth };
}
