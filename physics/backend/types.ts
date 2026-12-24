/**
 * The engine-owned physics backend contract.
 *
 * Gameplay code never sees Babylon.js or Havok. It uses `PhysicsWorld` (in
 * ../PhysicsWorld.ts), which talks to a backend only through this interface.
 * Replacing Havok means writing another class that implements `PhysicsBackend`.
 */
import type { Vec3 } from '../../core/math';
import type { Quat } from '../../core/quaternion';

export type BodyMotion = 'static' | 'dynamic' | 'kinematic';

/** How two surfaces' friction or restitution values are merged on contact. */
export type CombineRule = 'average' | 'geometric' | 'minimum' | 'maximum' | 'multiply';

export interface SurfaceProperties {
  /** Dynamic (sliding) friction, unitless. */
  friction: number;
  /** Static (stick) friction, unitless. */
  staticFriction: number;
  /** Bounciness: 0 keeps no energy, 1 keeps all of it. */
  restitution: number;
  frictionCombine: CombineRule;
  restitutionCombine: CombineRule;
  /** kg per cubic metre, used to derive mass from volume when no mass is given. */
  density: number;
}

/** Bit flags. `layer` says what the shape is; `mask` says what it collides with. */
export interface CollisionFilter {
  layer: number;
  mask: number;
}

export type ShapeSpec =
  /** Full size is 2 * halfExtents. */
  | { kind: 'box'; halfExtents: Vec3; center?: Vec3; rotation?: Quat }
  | { kind: 'sphere'; radius: number; center?: Vec3 }
  /** A capsule along Y: `height` is the length of its straight section. */
  | { kind: 'capsule'; radius: number; height: number; center?: Vec3 }
  | { kind: 'cylinder'; radius: number; height: number; center?: Vec3 }
  /** Approximated by a very thin box. Havok's infinite planes are not used. */
  | { kind: 'plane'; halfExtents: Vec3 }
  /** Convex hull of the points. Use selectively: hulls cost more than primitives. */
  | {
      kind: 'convex';
      points: readonly Vec3[];
      /** Point indices per face. Without them the query world falls back to a bounding box. */
      faces?: readonly (readonly number[])[];
    }
  | { kind: 'compound'; children: readonly { shape: ShapeSpec; position?: Vec3; rotation?: Quat }[] };

export interface ShapeOptions {
  surface: SurfaceProperties;
  filter: CollisionFilter;
  /** Reports overlaps as trigger events and never produces a collision response. */
  trigger?: boolean;
}

export interface ShapeEntry {
  spec: ShapeSpec;
  options: ShapeOptions;
}

export interface Pose {
  position: Vec3;
  rotation: Quat;
}

export interface BodyOptions {
  motion: BodyMotion;
  pose: Pose;
  /** Mass in kg for dynamic bodies. */
  mass?: number;
  linearDamping?: number;
  angularDamping?: number;
  gravityFactor?: number;
  /** Ask the backend to report contact and trigger events for this body. */
  reportEvents?: boolean;
}

export type ConstraintKind = 'fixed' | 'hinge' | 'ballSocket' | 'slider' | 'distance' | 'sixDof';

export type ConstraintAxis = 'linearX' | 'linearY' | 'linearZ' | 'angularX' | 'angularY' | 'angularZ';

export interface AxisLimit {
  axis: ConstraintAxis;
  min?: number;
  max?: number;
}

export interface ConstraintSpec {
  kind: ConstraintKind;
  bodyA: number;
  bodyB: number;
  /** Anchor points in each body's local space. Ignored by distance constraints. */
  pivotA?: Vec3;
  pivotB?: Vec3;
  /** Main axis in local space: the hinge axis, the slide direction, and so on. */
  axisA?: Vec3;
  axisB?: Vec3;
  /** Second axis, for sixDof constraints. */
  perpAxisA?: Vec3;
  perpAxisB?: Vec3;
  /** Distance constraints: the largest separation of the two bodies' origins. */
  maxDistance?: number;
  limits?: readonly AxisLimit[];
}

export interface RayHit {
  bodyId: number;
  point: Vec3;
  normal: Vec3;
  distance: number;
}

export type BackendEventKind = 'contact-start' | 'contact-persist' | 'contact-end' | 'trigger-enter' | 'trigger-exit';

export interface BackendEvent {
  kind: BackendEventKind;
  bodyA: number;
  bodyB: number;
  /** Contact point, when the backend provides one. */
  point?: Vec3;
  normal?: Vec3;
  /** Impulse magnitude reported by the solver, when available. */
  impulse?: number;
}

/** What a backend can answer. Documented per backend in PHYSICS_GUIDE.md. */
export interface BackendSupport {
  raycast: boolean;
  shapeCast: boolean;
  constraints: readonly ConstraintKind[];
  /** Sleeping bodies can be asked whether they are awake. */
  sleepQuery: boolean;
}

export interface PhysicsBackend {
  readonly id: string;
  readonly description: string;
  readonly support: BackendSupport;

  setGravity(gravity: Vec3): void;
  createBody(id: number, options: BodyOptions): void;
  /** Replaces every shape of a body. Shapes are created in the order given. */
  setShapes(id: number, shapes: readonly ShapeEntry[]): void;
  setMass(id: number, mass: number): void;
  destroyBody(id: number): void;

  getPose(id: number): Pose;
  /** Moves a body immediately, without velocity. Used for spawning and teleporting. */
  setPose(id: number, pose: Pose): void;
  /** Drives a kinematic body toward a pose. The backend derives its velocity. */
  setTarget(id: number, pose: Pose): void;

  getVelocity(id: number): { linear: Vec3; angular: Vec3 };
  setVelocity(id: number, linear: Vec3, angular: Vec3): void;
  applyImpulse(id: number, impulse: Vec3, point?: Vec3): void;
  applyAngularImpulse(id: number, impulse: Vec3): void;
  /**
   * Applies a force for one step of `dt` seconds. Passed explicitly because the
   * backend's own timestep may differ from the step being taken: Babylon's
   * applyForce scales by the plugin timestep, which defaults to 1/60 s.
   */
  applyForce(id: number, force: Vec3, dt: number, point?: Vec3): void;
  applyTorque(id: number, torque: Vec3): void;
  setGravityFactor(id: number, factor: number): void;
  setDamping(id: number, linear: number, angular: number): void;
  isAwake(id: number): boolean;

  createConstraint(id: number, spec: ConstraintSpec): void;
  destroyConstraint(id: number): void;

  raycast(from: Vec3, to: Vec3, filter: CollisionFilter, ignoreBodyId?: number): RayHit | null;
  /** Sweeps a box-shaped volume. Returns the first body hit, or null. */
  shapeCast(halfExtents: Vec3, from: Vec3, to: Vec3, filter: CollisionFilter, ignoreBodyId?: number): RayHit | null;

  /** Advances the simulation by exactly `dt` seconds. */
  step(dt: number): void;
  onEvent(listener: (event: BackendEvent) => void): () => void;
  dispose(): void;
}
