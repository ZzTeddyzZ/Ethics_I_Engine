import type { ConvexShape } from '../core/ConvexShape';
import type { ReadonlyVec3 } from '../core/math';
import type { Quat } from '../core/quaternion';
import type { ShaderValues } from '../core/shaderValues';
import type { ColliderId } from '../physics';
import { defineComponent } from './EntityManager';

export interface TransformData {
  readonly position: ReadonlyVec3;
  readonly yaw: number;
  /** Full orientation. When absent, `yaw` alone describes the rotation. */
  readonly rotation?: Quat;
  /** Pose one tick earlier. Moving things set it so that drawing can interpolate. */
  readonly previous?: { readonly position: ReadonlyVec3; readonly yaw: number; readonly rotation?: Quat };
}

export interface ColliderData {
  readonly colliderId: ColliderId;
  /** Geometry relative to the transform, needed to move the collider. */
  readonly localShape?: ConvexShape;
}

export interface VisualData {
  /** Geometry relative to the entity's transform. */
  readonly shape: ConvexShape;
  /** Key into the level's material table. */
  readonly material: string;
  /** Further pieces drawn with the same transform. */
  readonly parts?: readonly { readonly shape: ConvexShape; readonly material: string }[];
  /** Moves after loading, so it is interpolated and casts no static shadow. */
  readonly dynamic?: boolean;
}

/** A temporary colour wash, for example when something is hit. */
export interface HighlightData {
  readonly color: string;
  /** Seconds left. The renderer counts it down and removes the component. */
  remaining: number;
}

/** Upright box around an entity, standing on its transform. */
export interface HullData {
  readonly halfExtents: ReadonlyVec3;
}

export const Transform = defineComponent<TransformData>('transform');
export const ColliderRef = defineComponent<ColliderData>('collider');
export const Visual = defineComponent<VisualData>('visual');
export const Highlight = defineComponent<HighlightData>('highlight');
export const Hull = defineComponent<HullData>('hull');
/** Shader parameter values of this entity's own, for materials drawn with a shader. */
export const MaterialParameters = defineComponent<ShaderValues>('material-parameters');
