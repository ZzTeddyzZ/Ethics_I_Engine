/**
 * Havok physics through Babylon.js Physics V2 (HavokPlugin).
 *
 * This is the only engine file that imports Babylon physics or Havok. Everything
 * else talks to the `PhysicsBackend` interface in ../types.ts.
 *
 * Stepping: Babylon normally steps physics from its render loop using the frame
 * delta. This backend disables that path and steps only when `step(dt)` is called,
 * so that the engine's fixed tick is the only source of simulation time.
 */
import { EngineError } from '../../../core/errors';
import { scale, type Vec3 } from '../../../core/math';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import '@babylonjs/core/Physics/joinedPhysicsEngineComponent';
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
import type { PhysicsEngine as PhysicsEngineV2 } from '@babylonjs/core/Physics/v2/physicsEngine';
import { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import {
  PhysicsShape,
  PhysicsShapeBox,
  PhysicsShapeCapsule,
  PhysicsShapeConvexHull,
  PhysicsShapeContainer,
  PhysicsShapeCylinder,
  PhysicsShapeSphere,
} from '@babylonjs/core/Physics/v2/physicsShape';
import { ShapeCastResult } from '@babylonjs/core/Physics/shapeCastResult';
import {
  BallAndSocketConstraint,
  DistanceConstraint,
  HingeConstraint,
  LockConstraint,
  Physics6DoFConstraint,
  Physics6DoFLimit,
  PhysicsConstraint,
  SliderConstraint,
} from '@babylonjs/core/Physics/v2/physicsConstraint';
import {
  PhysicsConstraintAxis,
  PhysicsEventType,
  PhysicsMotionType,
  PhysicsPrestepType,
  type IBasePhysicsCollisionEvent,
  type IPhysicsCollisionEvent,
} from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import { PhysicsMaterialCombineMode } from '@babylonjs/core/Physics/v2/physicsMaterial';
import { PhysicsRaycastResult } from '@babylonjs/core/Physics/physicsRaycastResult';
import type { Observable } from '@babylonjs/core/Misc/observable';
import { quatNormalize, type Quat } from '../../../core/quaternion';
import type {
  AxisLimit,
  BackendEvent,
  BackendSupport,
  BodyOptions,
  CollisionFilter,
  CombineRule,
  ConstraintAxis,
  ConstraintSpec,
  PhysicsBackend,
  Pose,
  RayHit,
  ShapeEntry,
  ShapeOptions,
  ShapeSpec,
} from '../types';
import { loadHavok } from './havokLoader';

export interface HavokBackendOptions {
  gravity: Vec3;
  /** Supply the Havok binary directly, for environments without the inlined URL. */
  wasmBinary?: ArrayBuffer | Uint8Array;
}

interface BodyRecord {
  readonly node: TransformNode;
  readonly body: PhysicsBody;
  readonly motion: BodyOptions['motion'];
  /** Top-level shapes owned by the body, disposed when it changes. */
  roots: PhysicsShape[];
  teleporting: boolean;
}

/** The part of the Havok module that Babylon.js does not wrap. */
interface HavokActivation {
  HP_Body_GetActivationState(body: unknown): [result: unknown, state: unknown];
  readonly ActivationState: { readonly ACTIVE: unknown };
}

const ZERO = (): Vector3 => Vector3.Zero();
const IDENTITY = (): Quaternion => Quaternion.Identity();
const UP: Vec3 = { x: 0, y: 1, z: 0 };
const COMBINE: Record<CombineRule, PhysicsMaterialCombineMode> = {
  average: PhysicsMaterialCombineMode.ARITHMETIC_MEAN,
  geometric: PhysicsMaterialCombineMode.GEOMETRIC_MEAN,
  minimum: PhysicsMaterialCombineMode.MINIMUM,
  maximum: PhysicsMaterialCombineMode.MAXIMUM,
  multiply: PhysicsMaterialCombineMode.MULTIPLY,
};
const AXIS: Record<ConstraintAxis, PhysicsConstraintAxis> = {
  linearX: PhysicsConstraintAxis.LINEAR_X,
  linearY: PhysicsConstraintAxis.LINEAR_Y,
  linearZ: PhysicsConstraintAxis.LINEAR_Z,
  angularX: PhysicsConstraintAxis.ANGULAR_X,
  angularY: PhysicsConstraintAxis.ANGULAR_Y,
  angularZ: PhysicsConstraintAxis.ANGULAR_Z,
};

const toVector = (v: Vec3): Vector3 => new Vector3(v.x, v.y, v.z);
const toQuaternion = (q: Quat): Quaternion => new Quaternion(q.x, q.y, q.z, q.w);
const fromVector = (v: Vector3): Vec3 => ({ x: v.x, y: v.y, z: v.z });
const fromQuaternion = (q: Quaternion): Quat => ({ x: q.x, y: q.y, z: q.z, w: q.w });

function safely(action: () => void): void {
  try {
    action();
  } catch {
    // Disposal of an already-released Babylon object is harmless and not an error.
  }
}

export class HavokBackend implements PhysicsBackend {
  readonly id = 'havok';
  readonly description = 'Havok via Babylon.js Physics V2 (HavokPlugin)';
  readonly support: BackendSupport = {
    raycast: true,
    shapeCast: true,
    constraints: ['fixed', 'hinge', 'ballSocket', 'slider', 'distance', 'sixDof'],
    sleepQuery: true,
  };

  private readonly records = new Map<number, BodyRecord>();
  /** Body ids joined by each constraint, so that destroying a body can release its joints. */
  private readonly joints = new Map<number, { bodyA: number; bodyB: number }>();
  private readonly idOf = new Map<PhysicsBody, number>();
  private readonly constraints = new Map<number, PhysicsConstraint>();
  private readonly listeners = new Set<(event: BackendEvent) => void>();
  private readonly unsubscribers: (() => void)[] = [];
  private readonly rayResult = new PhysicsRaycastResult();
  private readonly castInput = new ShapeCastResult();
  private readonly castHit = new ShapeCastResult();
  private readonly castShapes = new Map<string, PhysicsShape>();
  private disposed = false;

  private constructor(
    private readonly scene: Scene,
    private readonly plugin: HavokPlugin,
    private readonly engine: PhysicsEngineV2,
  ) {
    this.subscribe(plugin.onCollisionObservable, (event: IPhysicsCollisionEvent) => {
      if (event.type === PhysicsEventType.COLLISION_STARTED) this.emitPair('contact-start', event);
      else if (event.type === PhysicsEventType.COLLISION_CONTINUED) this.emitPair('contact-persist', event);
    });
    this.subscribe(plugin.onCollisionEndedObservable, (event: IBasePhysicsCollisionEvent) => {
      if (event.type === PhysicsEventType.COLLISION_FINISHED) this.emitPair('contact-end', event);
    });
    this.subscribe(plugin.onTriggerCollisionObservable, (event: IBasePhysicsCollisionEvent) => {
      if (event.type === PhysicsEventType.TRIGGER_ENTERED) this.emitPair('trigger-enter', event);
      else if (event.type === PhysicsEventType.TRIGGER_EXITED) this.emitPair('trigger-exit', event);
    });
  }

  /** Loads Havok and attaches it to the scene. The scene must be created first. */
  static async create(scene: Scene, options: HavokBackendOptions): Promise<HavokBackend> {
    const havok = await loadHavok(options.wasmBinary);
    const plugin = new HavokPlugin(true, havok);
    scene.enablePhysics(toVector(options.gravity), plugin);
    const engine = scene.getPhysicsEngine() as PhysicsEngineV2 | null;
    if (!engine) throw new EngineError('system-init-failed', 'Babylon.js did not create a physics engine');
    // Replaces Babylon's frame-driven step with a guard. `step()` is the only stepper.
    (engine as unknown as { _step: (delta: number) => void })._step = () => undefined;
    return new HavokBackend(scene, plugin, engine);
  }

  setGravity(gravity: Vec3): void {
    this.engine.setGravity(toVector(gravity));
  }

  createBody(id: number, options: BodyOptions): void {
    const node = new TransformNode(`physics-body-${id}`, this.scene);
    node.position = toVector(options.pose.position);
    node.rotationQuaternion = toQuaternion(options.pose.rotation);
    const motion =
      options.motion === 'static'
        ? PhysicsMotionType.STATIC
        : options.motion === 'kinematic'
          ? PhysicsMotionType.ANIMATED
          : PhysicsMotionType.DYNAMIC;
    const body = new PhysicsBody(node, motion, false, this.scene);
    if (options.motion === 'kinematic') body.setPrestepType(PhysicsPrestepType.ACTION);
    if (options.motion === 'dynamic') {
      body.setLinearDamping(options.linearDamping ?? 0.02);
      body.setAngularDamping(options.angularDamping ?? 0.05);
      if (options.gravityFactor !== undefined) body.setGravityFactor(options.gravityFactor);
    }
    if (options.reportEvents) body.setCollisionCallbackEnabled(true);
    this.idOf.set(body, id);
    this.records.set(id, { node, body, motion: options.motion, roots: [], teleporting: false });
  }

  setShapes(id: number, shapes: readonly ShapeEntry[]): void {
    const record = this.require(id);
    for (const root of record.roots) safely(() => root.dispose());
    const roots: PhysicsShape[] = [];
    for (const { spec, options } of shapes) {
      const leaves: PhysicsShape[] = [];
      roots.push(this.buildShape(spec, leaves));
      for (const leaf of leaves) this.applyOptions(leaf, options);
    }
    if (roots.length === 1) {
      record.body.shape = roots[0];
      record.roots = roots;
    } else if (roots.length > 1) {
      const container = new PhysicsShapeContainer(this.scene);
      for (const root of roots) container.addChild(root, ZERO(), IDENTITY());
      record.body.shape = container;
      record.roots = [container];
    } else {
      record.body.shape = null;
      record.roots = [];
    }
    if (shapes.some((entry) => entry.options.trigger)) record.body.setCollisionCallbackEnabled(true);
  }

  setMass(id: number, mass: number): void {
    this.require(id).body.setMassProperties({ mass });
  }

  destroyBody(id: number): void {
    const record = this.records.get(id);
    if (!record) return;
    this.records.delete(id);
    this.idOf.delete(record.body);
    for (const [jointId, joint] of this.joints) {
      if (joint.bodyA === id || joint.bodyB === id) this.destroyConstraint(jointId);
    }
    safely(() => record.body.dispose());
    for (const root of record.roots) safely(() => root.dispose());
    safely(() => record.node.dispose());
  }

  getPose(id: number): Pose {
    const { node } = this.require(id);
    return {
      position: fromVector(node.position),
      // Havok works in single precision. Left unnormalised, the error compounds in
      // anything that applies the rotation every tick, such as riding a platform.
      rotation: quatNormalize(fromQuaternion(node.rotationQuaternion ?? IDENTITY())),
    };
  }

  setPose(id: number, pose: Pose): void {
    const record = this.require(id);
    record.node.position = toVector(pose.position);
    record.node.rotationQuaternion = toQuaternion(pose.rotation);
    record.node.computeWorldMatrix(true);
    if (record.motion !== 'static') {
      record.body.setPrestepType(PhysicsPrestepType.TELEPORT);
      record.teleporting = true;
    }
  }

  /**
   * Babylon's ACTION prestep moves an animated body toward its transform node, so the
   * node is updated as well as the explicit target. Using only setTargetTransform
   * left the body where it was in testing.
   */
  setTarget(id: number, pose: Pose): void {
    const record = this.require(id);
    record.node.position = toVector(pose.position);
    record.node.rotationQuaternion = toQuaternion(pose.rotation);
    record.body.setTargetTransform(toVector(pose.position), toQuaternion(pose.rotation));
  }

  getVelocity(id: number): { linear: Vec3; angular: Vec3 } {
    const { body } = this.require(id);
    return { linear: fromVector(body.getLinearVelocity()), angular: fromVector(body.getAngularVelocity()) };
  }

  setVelocity(id: number, linear: Vec3, angular: Vec3): void {
    const { body } = this.require(id);
    body.setLinearVelocity(toVector(linear));
    body.setAngularVelocity(toVector(angular));
  }

  applyImpulse(id: number, impulse: Vec3, point?: Vec3): void {
    const { body } = this.require(id);
    body.applyImpulse(toVector(impulse), point ? toVector(point) : body.getObjectCenterWorld());
  }

  applyAngularImpulse(id: number, impulse: Vec3): void {
    this.require(id).body.applyAngularImpulse(toVector(impulse));
  }

  applyForce(id: number, force: Vec3, dt: number, point?: Vec3): void {
    const { body } = this.require(id);
    body.applyImpulse(toVector(scale(force, dt)), point ? toVector(point) : body.getObjectCenterWorld());
  }

  applyTorque(id: number, torque: Vec3): void {
    this.require(id).body.applyTorque(toVector(torque));
  }

  setGravityFactor(id: number, factor: number): void {
    this.require(id).body.setGravityFactor(factor);
  }

  setDamping(id: number, linear: number, angular: number): void {
    const { body } = this.require(id);
    body.setLinearDamping(linear);
    body.setAngularDamping(angular);
  }

  /** Reads Havok's activation flag. Sleeping bodies are not simulated until disturbed. */
  isAwake(id: number): boolean {
    const { body } = this.require(id);
    const hk = (this.plugin as unknown as { _hknp?: HavokActivation })._hknp;
    const hpId = (body as unknown as { _pluginData?: { hpBodyId?: unknown } })._pluginData?.hpBodyId;
    if (!hk || hpId === undefined) return false;
    return hk.HP_Body_GetActivationState(hpId)[1] === hk.ActivationState.ACTIVE;
  }

  createConstraint(id: number, spec: ConstraintSpec): void {
    const a = this.require(spec.bodyA).body;
    const b = this.require(spec.bodyB).body;
    const pivotA = toVector(spec.pivotA ?? { x: 0, y: 0, z: 0 });
    const pivotB = toVector(spec.pivotB ?? { x: 0, y: 0, z: 0 });
    const axisA = toVector(spec.axisA ?? UP);
    const axisB = toVector(spec.axisB ?? spec.axisA ?? UP);
    const scene = this.scene;
    let constraint: PhysicsConstraint;
    switch (spec.kind) {
      case 'fixed':
        constraint = new LockConstraint(pivotA, pivotB, axisA, axisB, scene);
        break;
      case 'hinge':
        constraint = new HingeConstraint(pivotA, pivotB, axisA, axisB, scene);
        break;
      case 'ballSocket':
        constraint = new BallAndSocketConstraint(pivotA, pivotB, axisA, axisB, scene);
        break;
      case 'slider':
        constraint = new SliderConstraint(pivotA, pivotB, axisA, axisB, scene);
        break;
      case 'distance':
        constraint = new DistanceConstraint(spec.maxDistance ?? 1, scene);
        break;
      case 'sixDof': {
        const limits = (spec.limits ?? []).map((limit: AxisLimit) =>
          ({ axis: AXIS[limit.axis], minLimit: limit.min, maxLimit: limit.max }) as unknown as Physics6DoFLimit,
        );
        constraint = new Physics6DoFConstraint(
          {
            pivotA,
            pivotB,
            axisA,
            axisB,
            perpAxisA: toVector(spec.perpAxisA ?? { x: 0, y: 0, z: 1 }),
            perpAxisB: toVector(spec.perpAxisB ?? { x: 0, y: 0, z: 1 }),
          },
          limits,
          scene,
        );
        break;
      }
    }
    a.addConstraint(b, constraint);
    this.constraints.set(id, constraint);
    this.joints.set(id, { bodyA: spec.bodyA, bodyB: spec.bodyB });
  }

  destroyConstraint(id: number): void {
    const constraint = this.constraints.get(id);
    if (!constraint) return;
    this.constraints.delete(id);
    this.joints.delete(id);
    safely(() => constraint.dispose());
  }

  raycast(from: Vec3, to: Vec3, filter: CollisionFilter, ignoreBodyId?: number): RayHit | null {
    const result = this.rayResult;
    result.reset(toVector(from), toVector(to));
    const ignoreBody = ignoreBodyId === undefined ? undefined : this.records.get(ignoreBodyId)?.body;
    this.plugin.raycast(toVector(from), toVector(to), result, {
      membership: filter.layer,
      collideWith: filter.mask,
      shouldHitTriggers: false,
      ignoreBody,
    });
    if (!result.hasHit || !result.body) return null;
    const bodyId = this.idOf.get(result.body);
    if (bodyId === undefined) return null;
    return {
      bodyId,
      point: fromVector(result.hitPointWorld),
      normal: fromVector(result.hitNormalWorld),
      distance: result.hitDistance,
    };
  }

  shapeCast(halfExtents: Vec3, from: Vec3, to: Vec3, filter: CollisionFilter, ignoreBodyId?: number): RayHit | null {
    const key = `${halfExtents.x},${halfExtents.y},${halfExtents.z}`;
    let shape = this.castShapes.get(key);
    if (!shape) {
      shape = new PhysicsShapeBox(ZERO(), IDENTITY(), new Vector3(halfExtents.x * 2, halfExtents.y * 2, halfExtents.z * 2), this.scene);
      this.castShapes.set(key, shape);
    }
    shape.filterMembershipMask = filter.layer;
    shape.filterCollideMask = filter.mask;
    const ignoreBody = ignoreBodyId === undefined ? undefined : this.records.get(ignoreBodyId)?.body;
    this.castInput.reset();
    this.castHit.reset();
    this.plugin.shapeCast(
      {
        shape,
        rotation: IDENTITY(),
        startPosition: toVector(from),
        endPosition: toVector(to),
        shouldHitTriggers: false,
        ignoreBody,
      },
      this.castInput,
      this.castHit,
    );
    if (!this.castHit.hasHit || !this.castHit.body) return null;
    const bodyId = this.idOf.get(this.castHit.body);
    if (bodyId === undefined) return null;
    const length = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
    return {
      bodyId,
      point: fromVector(this.castHit.hitPoint),
      normal: fromVector(this.castHit.hitNormal),
      distance: this.castHit.hitFraction * length,
    };
  }

  step(dt: number): void {
    this.plugin.executeStep(dt, this.engine.getBodies());
    for (const record of this.records.values()) {
      if (!record.teleporting) continue;
      record.teleporting = false;
      record.body.setPrestepType(record.motion === 'kinematic' ? PhysicsPrestepType.ACTION : PhysicsPrestepType.DISABLED);
    }
  }

  onEvent(listener: (event: BackendEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const unsubscribe of this.unsubscribers.splice(0)) unsubscribe();
    for (const id of [...this.constraints.keys()]) this.destroyConstraint(id);
    for (const id of [...this.records.keys()]) this.destroyBody(id);
    for (const shape of this.castShapes.values()) safely(() => shape.dispose());
    this.castShapes.clear();
    this.listeners.clear();
    this.scene.disablePhysicsEngine();
  }

  private subscribe<T>(observable: Observable<T>, handler: (event: T) => void): void {
    const observer = observable.add(handler);
    this.unsubscribers.push(() => observable.remove(observer));
  }

  private emitPair(kind: BackendEvent['kind'], event: IBasePhysicsCollisionEvent & Partial<IPhysicsCollisionEvent>): void {
    const bodyA = this.idOf.get(event.collider);
    const bodyB = this.idOf.get(event.collidedAgainst);
    if (bodyA === undefined || bodyB === undefined) return;
    const mapped: BackendEvent = { kind, bodyA, bodyB };
    if (event.point) mapped.point = fromVector(event.point);
    if (event.normal) mapped.normal = fromVector(event.normal);
    if (typeof event.impulse === 'number') mapped.impulse = event.impulse;
    for (const listener of this.listeners) listener(mapped);
  }

  private require(id: number): BodyRecord {
    const record = this.records.get(id);
    if (!record) throw new EngineError('invalid-lifecycle', `No physics body ${id}`);
    return record;
  }

  private applyOptions(leaf: PhysicsShape, options: ShapeOptions): void {
    const { surface, filter, trigger } = options;
    leaf.material = {
      friction: surface.friction,
      staticFriction: surface.staticFriction,
      restitution: surface.restitution,
      frictionCombine: COMBINE[surface.frictionCombine],
      restitutionCombine: COMBINE[surface.restitutionCombine],
    };
    leaf.filterMembershipMask = filter.layer;
    leaf.filterCollideMask = filter.mask;
    leaf.isTrigger = !!trigger;
  }

  /** Builds a Babylon shape. Each primitive created is also appended to `leaves`. */
  private buildShape(spec: ShapeSpec, leaves: PhysicsShape[]): PhysicsShape {
    const scene = this.scene;
    let shape: PhysicsShape;
    switch (spec.kind) {
      case 'box':
        shape = new PhysicsShapeBox(
          toVector(spec.center ?? { x: 0, y: 0, z: 0 }),
          spec.rotation ? toQuaternion(spec.rotation) : IDENTITY(),
          new Vector3(spec.halfExtents.x * 2, spec.halfExtents.y * 2, spec.halfExtents.z * 2),
          scene,
        );
        break;
      case 'plane':
        shape = new PhysicsShapeBox(
          ZERO(),
          IDENTITY(),
          new Vector3(spec.halfExtents.x * 2, spec.halfExtents.y * 2, spec.halfExtents.z * 2),
          scene,
        );
        break;
      case 'sphere':
        shape = new PhysicsShapeSphere(toVector(spec.center ?? { x: 0, y: 0, z: 0 }), spec.radius, scene);
        break;
      case 'capsule':
      case 'cylinder': {
        const c = spec.center ?? { x: 0, y: 0, z: 0 };
        const a = new Vector3(c.x, c.y - spec.height / 2, c.z);
        const b = new Vector3(c.x, c.y + spec.height / 2, c.z);
        shape =
          spec.kind === 'capsule'
            ? new PhysicsShapeCapsule(a, b, spec.radius, scene)
            : new PhysicsShapeCylinder(a, b, spec.radius, scene);
        break;
      }
      case 'convex':
        shape = this.convexHull(spec.points);
        break;
      case 'compound': {
        const container = new PhysicsShapeContainer(scene);
        for (const child of spec.children) {
          container.addChild(
            this.buildShape(child.shape, leaves),
            toVector(child.position ?? { x: 0, y: 0, z: 0 }),
            child.rotation ? toQuaternion(child.rotation) : IDENTITY(),
          );
        }
        return container;
      }
    }
    leaves.push(shape);
    return shape;
  }

  private convexHull(points: readonly Vec3[]): PhysicsShape {
    if (points.length < 4) throw new EngineError('invalid-config', 'A convex shape needs at least four points');
    const mesh = new Mesh('physics-convex-source', this.scene);
    const data = new VertexData();
    data.positions = points.flatMap((p) => [p.x, p.y, p.z]);
    data.indices = [];
    data.applyToMesh(mesh);
    try {
      return new PhysicsShapeConvexHull(mesh, this.scene);
    } finally {
      mesh.dispose();
    }
  }
}
