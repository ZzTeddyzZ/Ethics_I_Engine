/**
 * The engine's physics world. Gameplay code uses this class, never a backend.
 *
 * Responsibilities: body and joint registries, material resolution, mirroring
 * bodies into the shared query world, synchronising entity transforms, forces
 * that last for several ticks, event dispatch, and cleanup when entities are
 * destroyed.
 */
import { EngineError } from '../core/errors';
import { transformConvex, type ConvexShape } from '../core/ConvexShape';
import { add, clone, cross, lengthOf, lerpVec3, normalize, scale, sub, vec3, type ReadonlyVec3, type Vec3 } from '../core/math';
import {
  angularVelocityBetween,
  quatIdentity,
  quatMultiply,
  quatRotate,
  quatSlerp,
  quatYaw,
  type Quat,
} from '../core/quaternion';
import { Signal } from '../core/Signal';
import { Transform, type EntityManager } from '../entities';
import type { CollisionWorld, ColliderId } from './CollisionWorld';
import { CollisionLayer } from './CollisionWorld';
import type {
  BackendEvent,
  BackendEventKind,
  BodyMotion,
  BodyOptions,
  CollisionFilter,
  ConstraintSpec,
  PhysicsBackend,
  Pose,
  RayHit,
  ShapeEntry,
  ShapeOptions,
  ShapeSpec,
  SurfaceProperties,
} from './backend/types';
import { flattenShape, volumeOf, type LocalPart } from './geometry';
import { PhysicsLayer, filterFor } from './layers';
import { PhysicsMaterialRegistry } from './materials';
import { BrushCollisionWorld } from './BrushCollisionWorld';

export interface PhysicsBodyOptions {
  name?: string;
  motion: BodyMotion;
  pose?: Pose;
  /** One or more shapes. Several shapes form a compound body. */
  shapes: readonly ShapeSpec[];
  /** Physics material name, or explicit surface values. Defaults to concrete. */
  material?: string | SurfaceProperties;
  /** kg, for dynamic bodies. Derived from density and volume when omitted. */
  mass?: number;
  /** Category of the body's shapes and the categories they collide with. */
  layer?: number;
  mask?: number;
  /** Trigger volumes report overlaps and never respond physically. */
  trigger?: boolean;
  reportEvents?: boolean;
  linearDamping?: number;
  angularDamping?: number;
  gravityFactor?: number;
  /** Entity whose Transform follows this body and whose shapes the query world mirrors. */
  entityId?: number;
  /** Mirror the body into the shared query world. Defaults to true for moving bodies. */
  mirror?: boolean;
  /** Label for grouping bodies, such as 'level' for bodies that a level unload removes. */
  scope?: string;
}

export interface PhysicsEvent {
  kind: BackendEventKind;
  bodyA: number;
  bodyB: number;
  entityA?: number;
  entityB?: number;
  point?: Vec3;
  normal?: Vec3;
  impulse?: number;
}

export interface PhysicsHit {
  bodyId: number;
  entityId?: number;
  point: Vec3;
  normal: Vec3;
  distance: number;
}

export interface PhysicsStats {
  dynamic: number;
  kinematic: number;
  static: number;
  awakeDynamic: number;
  constraints: number;
  activeForces: number;
  events: Readonly<Record<BackendEventKind, number>>;
  lastStepMs: number;
}

interface Mirror {
  readonly colliderId: ColliderId;
  readonly part: LocalPart;
}

interface BodyRecord {
  readonly id: number;
  readonly name: string;
  readonly motion: BodyMotion;
  readonly entityId?: number;
  readonly scope?: string;
  readonly trigger: boolean;
  readonly mass: number;
  readonly shapes: readonly ShapeSpec[];
  readonly mirrors: Mirror[];
  readonly layer: number;
  pose: Pose;
  velocity: Vec3;
  /** Angular velocity over the last step, for bodies that are not dynamic. */
  spin: Vec3;
  /** Where a kinematic body should be. Kept after it arrives, so that rounding cannot make it creep. */
  target: Pose | null;
  /** Did not move in the last step, so there is nothing to synchronise. */
  resting: boolean;
  readonly listeners: Set<(event: PhysicsEvent) => void>;
}

interface Force {
  readonly bodyId: number;
  readonly force: Vec3;
  readonly point?: Vec3;
  remaining: number;
}

export interface ContactSample {
  readonly point: Vec3;
  readonly normal?: Vec3;
  readonly time: number;
  readonly kind: BackendEventKind;
}

const IDENTITY_POSE = (): Pose => ({ position: vec3(), rotation: quatIdentity() });
const ZERO = (): Vec3 => vec3();
const CONTACT_MEMORY = 64;
const CONTACT_LIFETIME = 0.6;

export class PhysicsWorld {
  /** Emitted at the start of each step, for bodies that follow something which has just moved. */
  readonly onBeforeStep = new Signal<number>();
  /** Every physics event, for any body. */
  readonly onEvent = new Signal<PhysicsEvent>();
  /** Recent contact and trigger points, for debugging and effects. Newest last. */
  readonly contacts: ContactSample[] = [];
  readonly materials: PhysicsMaterialRegistry;

  private readonly bodies = new Map<number, BodyRecord>();
  private readonly byEntity = new Map<number, number>();
  /** Trigger volumes are kept apart from the shared query world, so that they never block movement or shots. */
  private readonly triggerWorld = new BrushCollisionWorld();
  private readonly triggerOwner = new Map<ColliderId, number>();
  /** Which body each mirrored collider belongs to. */
  private readonly mirrorOwner = new Map<ColliderId, number>();
  private readonly triggerParts = new Map<number, ColliderId[]>();
  private readonly joints = new Map<number, ConstraintSpec>();
  private forces: Force[] = [];
  private readonly counts: Record<BackendEventKind, number> = {
    'contact-start': 0,
    'contact-persist': 0,
    'contact-end': 0,
    'trigger-enter': 0,
    'trigger-exit': 0,
  };
  private nextBody = 1;
  private nextJoint = 1;
  private time = 0;
  lastStepMs = 0;
  private readonly unsubscribers: (() => void)[] = [];

  constructor(
    private readonly backend: PhysicsBackend,
    private readonly collision: CollisionWorld,
    private readonly entities: EntityManager,
    materials?: PhysicsMaterialRegistry,
  ) {
    this.materials = materials ?? new PhysicsMaterialRegistry();
    this.unsubscribers.push(backend.onEvent((event) => this.dispatch(event)));
    this.unsubscribers.push(
      entities.onDestroying.subscribe((entity) => {
        const id = this.byEntity.get(entity.id);
        if (id !== undefined) this.destroyBody(id);
      }),
    );
  }

  get backendName(): string {
    return this.backend.id;
  }

  setGravity(gravity: Vec3): void {
    this.backend.setGravity(gravity);
  }

  /** Creates a body and returns its id. Mirrors and entity transforms are set up here. */
  createBody(options: PhysicsBodyOptions): number {
    if (options.shapes.length === 0) throw new EngineError('invalid-config', 'A physics body needs at least one shape');
    const id = this.nextBody++;
    const surface = typeof options.material === 'string' || options.material === undefined
      ? this.materials.get(options.material ?? 'concrete')
      : options.material;
    const pose = options.pose ?? IDENTITY_POSE();
    const mass = options.motion === 'dynamic'
      ? Math.max(0.01, options.mass ?? surface.density * options.shapes.reduce((sum, shape) => sum + volumeOf(shape), 0))
      : 0;
    const layer = options.layer ?? (options.trigger ? PhysicsLayer.Trigger : PhysicsLayer.Prop);
    const mask = options.mask ?? PhysicsLayer.All;
    const bodyOptions: BodyOptions = {
      motion: options.motion,
      pose,
      mass: options.motion === 'dynamic' ? mass : undefined,
      linearDamping: options.linearDamping,
      angularDamping: options.angularDamping,
      gravityFactor: options.gravityFactor,
      reportEvents: options.reportEvents || options.trigger,
    };
    const shapeOptions: ShapeOptions = { surface, filter: filterFor(layer, mask), trigger: options.trigger };
    this.backend.createBody(id, bodyOptions);
    this.backend.setShapes(id, options.shapes.map((spec): ShapeEntry => ({ spec, options: shapeOptions })));
    if (options.motion === 'dynamic') this.backend.setMass(id, mass);

    const mirrored = options.trigger ? false : options.mirror ?? options.motion !== 'static';
    const mirrors: Mirror[] = [];
    if (options.trigger) {
      const parts: ColliderId[] = [];
      for (const part of options.shapes.flatMap((spec) => flattenShape(spec))) {
        const at = composePose(pose, part);
        const colliderId = this.triggerWorld.addRigid(part.local, at, { name: options.name ?? `trigger ${id}` });
        this.triggerOwner.set(colliderId, id);
        parts.push(colliderId);
      }
      this.triggerParts.set(id, parts);
    }
    if (mirrored) {
      for (const part of options.shapes.flatMap((spec) => flattenShape(spec))) {
        const colliderId = this.collision.addRigid(part.local, composePose(pose, part), {
          layer: CollisionLayer.Prop,
          name: options.name ?? `body ${id}`,
          entityId: options.entityId,
        });
        this.mirrorOwner.set(colliderId, id);
        mirrors.push({ colliderId, part });
      }
    }

    const record: BodyRecord = {
      id,
      name: options.name ?? `body ${id}`,
      motion: options.motion,
      entityId: options.entityId,
      scope: options.scope,
      trigger: !!options.trigger,
      mass,
      shapes: options.shapes,
      mirrors,
      layer,
      pose: clone2(pose),
      velocity: ZERO(),
      spin: ZERO(),
      target: options.motion === 'kinematic' ? clone2(pose) : null,
      resting: false,
      listeners: new Set(),
    };
    this.bodies.set(id, record);
    if (options.entityId !== undefined) {
      this.byEntity.set(options.entityId, id);
      // Static bodies do not move, so they leave their entity's transform alone.
      if (options.motion !== 'static') this.publish(record, pose, pose);
    }
    return id;
  }

  destroyBody(id: number): void {
    const record = this.bodies.get(id);
    if (!record) return;
    for (const [jointId, joint] of [...this.joints]) {
      if (joint.bodyA === id || joint.bodyB === id) this.removeConstraint(jointId);
    }
    for (const { colliderId } of record.mirrors) {
      this.collision.remove(colliderId);
      this.mirrorOwner.delete(colliderId);
    }
    for (const colliderId of this.triggerParts.get(id) ?? []) {
      this.triggerWorld.remove(colliderId);
      this.triggerOwner.delete(colliderId);
    }
    this.triggerParts.delete(id);
    this.forces = this.forces.filter((force) => force.bodyId !== id);
    this.bodies.delete(id);
    if (record.entityId !== undefined && this.byEntity.get(record.entityId) === id) this.byEntity.delete(record.entityId);
    record.listeners.clear();
    this.backend.destroyBody(id);
  }

  /** Trigger bodies whose volume a box overlaps, such as a character's hull. */
  overlappingTriggers(center: Vec3, halfExtents: Vec3): number[] {
    const ids = new Set<number>();
    for (const collider of this.triggerWorld.overlapBox(center, halfExtents)) {
      const id = this.triggerOwner.get(collider.id);
      if (id !== undefined) ids.add(id);
    }
    return [...ids];
  }

  /**
   * Reports that a non-physical occupant (the player, for example) has entered or
   * left a trigger. Listeners see the same events that physical overlaps produce.
   */
  reportOccupancy(triggerBodyId: number, occupantEntityId: number, inside: boolean): void {
    if (!this.bodies.has(triggerBodyId)) return;
    const kind: BackendEventKind = inside ? 'trigger-enter' : 'trigger-exit';
    this.counts[kind]++;
    const record = this.bodies.get(triggerBodyId)!;
    const event: PhysicsEvent = { kind, bodyA: triggerBodyId, bodyB: -1, entityA: record.entityId, entityB: occupantEntityId };
    this.onEvent.emit(event);
    for (const listener of record.listeners) listener(event);
  }

  has(id: number): boolean {
    return this.bodies.has(id);
  }

  bodyOfEntity(entityId: number): number | undefined {
    return this.byEntity.get(entityId);
  }

  /** The body behind a collider in the shared query world. Undefined for level geometry. */
  bodyOfCollider(colliderId: ColliderId): number | undefined {
    return this.mirrorOwner.get(colliderId);
  }

  /** Ids of the bodies created with a given scope. */
  bodiesInScope(scope: string): number[] {
    return [...this.bodies.values()].filter((body) => body.scope === scope).map((body) => body.id);
  }

  /** Current pose, as last synchronised after a step. */
  poseOf(id: number): Pose {
    return clone2(this.require(id).pose);
  }

  motionOf(id: number): BodyMotion {
    return this.require(id).motion;
  }

  massOf(id: number): number {
    return this.require(id).mass;
  }

  /** Linear and angular velocity. Kinematic bodies report the velocity of their last step. */
  velocityOf(id: number): { linear: Vec3; angular: Vec3 } {
    const record = this.require(id);
    if (record.motion === 'dynamic') return this.backend.getVelocity(id);
    return { linear: clone(record.velocity), angular: clone(record.spin) };
  }

  /** World velocity of a point that moves with the body, including its rotation. */
  pointVelocity(id: number, point: ReadonlyVec3): Vec3 {
    const { linear, angular } = this.velocityOf(id);
    return add(linear, cross(angular, sub(point, this.require(id).pose.position)));
  }

  setVelocity(id: number, linear: Vec3, angular: Vec3 = ZERO()): void {
    this.backend.setVelocity(id, linear, angular);
  }

  /** Moves a body at once. Dynamic bodies keep their velocity. */
  teleport(id: number, pose: Pose): void {
    const record = this.require(id);
    this.backend.setPose(id, pose);
    record.pose = clone2(pose);
    record.velocity = ZERO();
    record.spin = ZERO();
    record.target = record.motion === 'kinematic' ? clone2(pose) : null;
    record.resting = false;
    this.publish(record, pose, pose);
    for (const mirror of record.mirrors) this.moveMirror(record, mirror);
  }

  /** Drives a kinematic body toward a pose; its velocity follows from the motion. */
  setTarget(id: number, pose: Pose): void {
    const record = this.require(id);
    if (record.motion !== 'kinematic') throw new EngineError('invalid-lifecycle', `Body ${id} is not kinematic`);
    record.target = clone2(pose);
  }

  impulse(id: number, impulse: Vec3, point?: Vec3): void {
    this.backend.applyImpulse(id, impulse, point);
  }

  angularImpulse(id: number, impulse: Vec3): void {
    this.backend.applyAngularImpulse(id, impulse);
  }

  torque(id: number, torque: Vec3): void {
    this.backend.applyTorque(id, torque);
  }

  /** A force applied at every step for `seconds`. Continuous forces are re-applied each tick. */
  force(id: number, force: Vec3, seconds: number, point?: Vec3): void {
    this.require(id);
    if (seconds > 0) this.forces.push({ bodyId: id, force: clone(force), point: point && clone(point), remaining: seconds });
  }

  /** Pushes a body along a direction with a speed, scaled by its mass. */
  knockback(id: number, direction: Vec3, speed: number): void {
    const record = this.require(id);
    const unit = normalize(direction);
    if (lengthOf(unit) === 0 || record.motion !== 'dynamic') return;
    this.impulse(id, scale(unit, speed * record.mass));
  }

  /**
   * Hands part of one body's momentum to another, as an inelastic exchange of
   * impulses. An approximation for pushes and collisions that the simulation did
   * not resolve on its own.
   */
  transferMomentum(fromId: number, toId: number, fraction: number): void {
    const from = this.require(fromId);
    if (from.motion !== 'dynamic' || this.require(toId).motion !== 'dynamic') return;
    const momentum = scale(this.backend.getVelocity(fromId).linear, from.mass * fraction);
    this.impulse(toId, momentum);
    this.impulse(fromId, scale(momentum, -1));
  }

  setGravityFactor(id: number, factor: number): void {
    this.backend.setGravityFactor(id, factor);
  }

  setDamping(id: number, linear: number, angular: number): void {
    this.backend.setDamping(id, linear, angular);
  }

  isAwake(id: number): boolean {
    return this.backend.isAwake(id);
  }

  /** An invisible, non-colliding static body for joints that attach to the world. */
  anchor(position: Vec3, name = 'anchor'): number {
    return this.createBody({
      name,
      motion: 'static',
      pose: { position, rotation: quatIdentity() },
      shapes: [{ kind: 'sphere', radius: 0.05 }],
      mask: 0,
      mirror: false,
      scope: 'anchor',
    });
  }

  addConstraint(spec: ConstraintSpec): number {
    this.require(spec.bodyA);
    this.require(spec.bodyB);
    const id = this.nextJoint++;
    this.backend.createConstraint(id, spec);
    this.joints.set(id, spec);
    return id;
  }

  removeConstraint(id: number): void {
    if (!this.joints.has(id)) return;
    this.joints.delete(id);
    this.backend.destroyConstraint(id);
  }

  /** The constraint definitions in effect, for debugging. */
  constraints(): readonly { id: number; spec: ConstraintSpec }[] {
    return [...this.joints].map(([id, spec]) => ({ id, spec }));
  }

  /** The nearest physical surface along a ray. Triggers are not reported. */
  raycast(from: Vec3, to: Vec3, filter: CollisionFilter = filterFor(PhysicsLayer.All), ignoreBody?: number): PhysicsHit | null {
    return this.toHit(this.backend.raycast(from, to, filter, ignoreBody));
  }

  /** The nearest physical surface a box-shaped volume meets along a path. */
  castBox(halfExtents: Vec3, from: Vec3, to: Vec3, filter: CollisionFilter = filterFor(PhysicsLayer.All), ignoreBody?: number): PhysicsHit | null {
    return this.toHit(this.backend.shapeCast(halfExtents, from, to, filter, ignoreBody));
  }

  /**
   * Advances the physics world by `dt`, in `substeps` equal parts. Called at the
   * engine's fixed tick. Poses and velocities are published once, for the whole tick.
   */
  step(dt: number, substeps = 1): void {
    const started = performance.now();
    this.time += dt;
    this.onBeforeStep.emit(dt);
    const part = dt / substeps;
    for (let i = 1; i <= substeps; i++) {
      for (const record of this.bodies.values()) {
        if (!record.target) continue;
        const t = i / substeps;
        this.backend.setTarget(record.id, {
          position: lerpVec3(record.pose.position, record.target.position, t),
          rotation: quatSlerp(record.pose.rotation, record.target.rotation, t),
        });
      }
      for (const force of this.forces) this.backend.applyForce(force.bodyId, force.force, part, force.point);
      this.backend.step(part);
    }
    this.forces = this.forces.filter((force) => (force.remaining -= dt) > 0);

    for (const record of this.bodies.values()) {
      if (record.motion === 'static') continue;
      const previous = record.pose;
      const current = this.backend.getPose(record.id);
      const still = samePose(previous, current);
      // The first still step is published so that drawing stops interpolating.
      if (still && record.resting) continue;
      record.resting = still;
      record.velocity = scale(sub(current.position, previous.position), 1 / dt);
      record.spin = angularVelocityBetween(previous.rotation, current.rotation, dt);
      record.pose = clone2(current);
      this.publish(record, previous, current);
      if (!still) for (const mirror of record.mirrors) this.moveMirror(record, mirror);
    }
    this.lastStepMs = performance.now() - started;
  }

  stats(): PhysicsStats {
    let dynamic = 0;
    let kinematic = 0;
    let stationary = 0;
    let awake = 0;
    for (const record of this.bodies.values()) {
      if (record.motion === 'dynamic') {
        dynamic++;
        if (this.backend.isAwake(record.id)) awake++;
      } else if (record.motion === 'kinematic') kinematic++;
      else stationary++;
    }
    return {
      dynamic,
      kinematic,
      static: stationary,
      awakeDynamic: awake,
      constraints: this.joints.size,
      activeForces: this.forces.length,
      events: { ...this.counts },
      lastStepMs: this.lastStepMs,
    };
  }

  /** World-space approximations of every body's shapes, for drawing. */
  debugShapes(): { id: number; motion: BodyMotion; layer: number; trigger: boolean; shapes: ConvexShape[] }[] {
    return [...this.bodies.values()].map((record) => {
      const shapes = record.shapes.flatMap((spec) => flattenShape(spec)).map((part) => {
        const pose = composePose(record.pose, part);
        return transformConvex(part.local, pose.position, pose.rotation);
      });
      return { id: record.id, motion: record.motion, layer: record.layer, trigger: record.trigger, shapes };
    });
  }

  /** Subscribes to events that involve one body. Removed automatically when the body is destroyed. */
  onBodyEvent(id: number, handler: (event: PhysicsEvent) => void): () => void {
    const record = this.require(id);
    record.listeners.add(handler);
    return () => record.listeners.delete(handler);
  }

  dispose(): void {
    for (const unsubscribe of this.unsubscribers.splice(0)) unsubscribe();
    for (const id of [...this.joints.keys()]) this.removeConstraint(id);
    for (const id of [...this.bodies.keys()]) this.destroyBody(id);
    this.forces = [];
    this.onEvent.clear();
    this.onBeforeStep.clear();
  }

  private dispatch(event: BackendEvent): void {
    this.counts[event.kind]++;
    const bodyA = this.bodies.get(event.bodyA);
    const bodyB = this.bodies.get(event.bodyB);
    const mapped: PhysicsEvent = {
      kind: event.kind,
      bodyA: event.bodyA,
      bodyB: event.bodyB,
      entityA: bodyA?.entityId,
      entityB: bodyB?.entityId,
      point: event.point,
      normal: event.normal,
      impulse: event.impulse,
    };
    if (event.point) {
      this.contacts.push({ point: event.point, normal: event.normal, time: this.time, kind: event.kind });
      if (this.contacts.length > CONTACT_MEMORY) this.contacts.shift();
    }
    this.onEvent.emit(mapped);
    for (const listener of bodyA?.listeners ?? []) listener(mapped);
    if (bodyB && bodyB !== bodyA) for (const listener of bodyB.listeners) listener(mapped);
  }

  /** Contacts recorded within the last moments, for drawing. */
  recentContacts(): ContactSample[] {
    return this.contacts.filter((contact) => this.time - contact.time < CONTACT_LIFETIME);
  }

  private publish(record: BodyRecord, from: Pose, to: Pose): void {
    if (record.entityId === undefined) return;
    const entity = this.entities.get(record.entityId);
    if (!entity) return;
    entity.set(Transform, {
      position: clone(to.position),
      yaw: quatYaw(to.rotation),
      rotation: clone2(to).rotation,
      previous: { position: clone(from.position), yaw: quatYaw(from.rotation), rotation: clone2(from).rotation },
    });
  }

  private moveMirror(record: BodyRecord, mirror: Mirror): void {
    const pose = composePose(record.pose, mirror.part);
    this.collision.setPose(mirror.colliderId, pose.position, pose.rotation);
  }

  private toHit(hit: RayHit | null): PhysicsHit | null {
    if (!hit) return null;
    return { bodyId: hit.bodyId, entityId: this.bodies.get(hit.bodyId)?.entityId, point: hit.point, normal: hit.normal, distance: hit.distance };
  }

  private require(id: number): BodyRecord {
    const record = this.bodies.get(id);
    if (!record) throw new EngineError('invalid-lifecycle', `No physics body ${id}`);
    return record;
  }
}

/** Places a part of a body in world space, given the body's pose. */
export function composePose(body: Pose, part: { position: Vec3; rotation: Quat }): { position: Vec3; rotation: Quat } {
  return {
    position: add(body.position, quatRotate(body.rotation, part.position)),
    rotation: quatMultiply(body.rotation, part.rotation),
  };
}

const samePose = (a: Pose, b: Pose): boolean =>
  a.position.x === b.position.x && a.position.y === b.position.y && a.position.z === b.position.z &&
  a.rotation.x === b.rotation.x && a.rotation.y === b.rotation.y && a.rotation.z === b.rotation.z && a.rotation.w === b.rotation.w;

const clone2 = (pose: Pose): Pose => ({ position: clone(pose.position), rotation: { ...pose.rotation } });
