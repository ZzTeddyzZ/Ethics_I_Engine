/**
 * Everything the player and the physics world do to each other.
 *
 * The player stays a kinematic controller. After each physics step this system
 * lets the controller follow the surface under it, frees it from anything that
 * moved into it, and pushes the loose bodies it walks into. During the step, a
 * kinematic stand-in keeps bodies from passing through the player.
 */
import { add, dot, lengthOf, normalize, scale, sub, vec3, type ReadonlyVec3, type Vec3 } from '../core/math';
import { quatIdentity } from '../core/quaternion';
import type { System } from '../core/System';
import type { EntityManager } from '../entities';
import { CollisionLayer, PhysicsLayer, type BoxContact, type Collider, type CollisionWorld, type PhysicsWorld } from '../physics';
import type { FirstPersonController } from './FirstPersonController';
import { wishDirection, type MoveCommand } from './MovementMode';
import type { SurfaceMotion } from './support';

export interface PushSettings {
  /** Gap, in metres, within which a body counts as being touched. */
  reach: number;
  /** Speed, in m/s, at which a walking player pushes. Scales with sprinting and crouching. */
  pushSpeed: number;
  /** Fraction of the missing speed supplied per tick. Kept below 1 for stability. */
  responsiveness: number;
  /** Strongest push, in newtons. Heavy bodies move slowly, or not at all. */
  maxForce: number;
  /** How much an off-centre push turns a body: 0 never, 1 fully. */
  turning: number;
}

export const DEFAULT_PUSH: Readonly<PushSettings> = {
  reach: 0.05,
  pushSpeed: 2.4,
  responsiveness: 0.5,
  maxForce: 700,
  turning: 0.5,
};

/** How much smaller than the hull the stand-in is, so that resting contact never fights the solver. */
const SKIN = 0.01;
/** Movement beyond this in one tick is a teleport, and must not sweep bodies along. */
const TELEPORT_DISTANCE = 0.75;

export interface InteractionDependencies {
  controller: FirstPersonController;
  /** The player's entity, reported as the occupant of trigger volumes. */
  playerEntity: () => number;
  /** The command issued this tick. The player's intent drives pushing, not its blocked velocity. */
  command: () => Readonly<MoveCommand>;
  collision: CollisionWorld;
  entities: EntityManager;
  physics: () => PhysicsWorld;
  /** Called after the player may have been moved, so that others see the new position. */
  onSettled?: () => void;
}

/** What the interaction did in the last tick, for diagnostics. */
export interface InteractionStatus {
  readonly pushing: number;
  readonly recovering: boolean;
  /** Seconds the player has been held by overlaps that moving alone cannot resolve. */
  readonly pinnedFor: number;
  /** Ticks since start in which the player had to be freed from an overlap. */
  readonly recoveries: number;
}

export class PlayerPhysicsInteraction implements System {
  readonly id = 'player-physics';
  readonly requires = ['physics'];
  private readonly push: PushSettings;
  private inside = new Set<number>();
  private standIn: { bodyId: number; height: number; width: number; at: Vec3 } | null = null;
  private unsubscribe: (() => void) | null = null;
  private state = { pushing: 0, recovering: false, pinnedFor: 0, recoveries: 0 };

  constructor(
    private readonly deps: InteractionDependencies,
    push: Partial<PushSettings> = {},
  ) {
    this.push = { ...DEFAULT_PUSH, ...push };
  }

  get status(): InteractionStatus {
    return this.state;
  }

  initialize(): void {
    this.deps.controller.setSurfaceMotion((collider) => this.motionOf(collider));
    this.unsubscribe = this.deps.physics().onBeforeStep.subscribe(() => this.moveStandIn());
  }

  dispose(): void {
    this.unsubscribe?.();
    this.deps.controller.setSurfaceMotion(null);
    this.standIn = null;
  }

  fixedUpdate(dt: number): void {
    const { controller, onSettled } = this.deps;
    controller.followSupport(dt);
    this.recover(dt);
    this.updateOccupancy();
    this.pushBodies(dt);
    onSettled?.();
  }

  /** Motion of the physics body behind a collider. */
  private motionOf(collider: Collider): SurfaceMotion | null {
    const physics = this.deps.physics();
    const bodyId = physics.bodyOfCollider(collider.id);
    if (bodyId === undefined) return null;
    return { ...physics.poseOf(bodyId), velocityAt: (point) => physics.pointVelocity(bodyId, point) };
  }

  private dynamicBodyOf(collider: Collider): number | undefined {
    const physics = this.deps.physics();
    const bodyId = physics.bodyOfCollider(collider.id);
    return bodyId !== undefined && physics.motionOf(bodyId) === 'dynamic' ? bodyId : undefined;
  }

  /** Keeps the player's kinematic stand-in where the player is, just before physics runs. */
  private moveStandIn(): void {
    const physics = this.deps.physics();
    const { controller } = this.deps;
    const { position, halfExtents } = controller.motion;
    const discard = (): void => {
      if (this.standIn && physics.has(this.standIn.bodyId)) physics.destroyBody(this.standIn.bodyId);
      this.standIn = null;
    };
    if (!controller.collides) {
      discard();
      return;
    }

    // Feet sit just clear of the floor. The top is not reduced, so bodies rest on it.
    const height = halfExtents.y * 2 - SKIN * 2;
    const width = halfExtents.x * 2 - SKIN * 2;
    const at = vec3(position.x, position.y + SKIN * 2 + height / 2, position.z);
    const pose = { position: at, rotation: quatIdentity() };
    const current = this.standIn;
    if (!current || current.height !== height || current.width !== width || !physics.has(current.bodyId)) {
      discard();
      const bodyId = physics.createBody({
        name: 'player stand-in',
        motion: 'kinematic',
        pose,
        shapes: [{ kind: 'box', halfExtents: vec3(width / 2, height / 2, width / 2) }],
        material: { friction: 0, staticFriction: 0, restitution: 0, frictionCombine: 'minimum', restitutionCombine: 'minimum', density: 1000 },
        layer: PhysicsLayer.Player,
        mask: PhysicsLayer.Prop | PhysicsLayer.Debris,
        mirror: false,
        scope: 'player',
      });
      this.standIn = { bodyId, height, width, at };
      return;
    }
    if (lengthOf(sub(at, current.at)) > TELEPORT_DISTANCE) physics.teleport(current.bodyId, pose);
    else physics.setTarget(current.bodyId, pose);
    current.at = at;
  }

  /** Moves the player out of overlaps, or moves the other body when the player is pinned. */
  private recover(dt: number): void {
    const { controller } = this.deps;
    const recovery = controller.recover((collider) => this.dynamicBodyOf(collider) !== undefined);
    const overlapped = !recovery.free || lengthOf(recovery.moved) > 0;
    this.state.recovering = overlapped;
    if (overlapped) this.state.recoveries++;
    this.state.pinnedFor = recovery.pinned.length > 0 ? this.state.pinnedFor + dt : 0;

    const physics = this.deps.physics();
    for (const { collider, normal } of recovery.pinned) {
      const bodyId = this.dynamicBodyOf(collider);
      if (bodyId === undefined) continue;
      const away = normalize(vec3(-normal.x, Math.max(0, -normal.y), -normal.z));
      const missing = 1 - dot(physics.velocityOf(bodyId).linear, away);
      if (missing > 0) physics.impulse(bodyId, scale(away, physics.massOf(bodyId) * missing * 0.5));
    }
  }

  /** Pushes every loose body the player is walking into, along the surface that is touched. */
  private pushBodies(dt: number): void {
    const { controller, collision } = this.deps;
    const { motion, config } = controller;
    const wish = wishDirection(this.deps.command());
    this.state.pushing = 0;
    if (!controller.collides || lengthOf(wish) < 0.1 || config.maxSpeed <= 0) return;

    const center = vec3(motion.position.x, motion.position.y + motion.halfExtents.y, motion.position.z);
    const touched = new Map<number, { contact: BoxContact; facing: number }>();
    for (const contact of collision.contacts(center, motion.halfExtents, this.push.reach, { mask: CollisionLayer.Prop })) {
      const facing = -dot(wish, contact.normal);
      if (facing < 0.1 || Math.abs(contact.normal.y) > 0.5) continue;
      const bodyId = this.dynamicBodyOf(contact.collider);
      if (bodyId === undefined || facing <= (touched.get(bodyId)?.facing ?? 0)) continue;
      touched.set(bodyId, { contact, facing });
    }

    const physics = this.deps.physics();
    const gait = Math.max(0, config.maxSpeed + motion.gaitOffset) / config.maxSpeed;
    for (const [bodyId, { contact, facing }] of touched) {
      const into = normalize(vec3(-contact.normal.x, 0, -contact.normal.z));
      const middle = physics.poseOf(bodyId).position;
      const patch = contactPatch(contact, center, motion.halfExtents);
      // Pushing level with the centre turns a body without tipping it over.
      const point = add(vec3(middle.x, middle.y, middle.z), scale(vec3(patch.x - middle.x, 0, patch.z - middle.z), this.push.turning));

      const mass = physics.massOf(bodyId);
      const target = this.push.pushSpeed * gait * facing;
      const along = dot(physics.pointVelocity(bodyId, point), into);
      if (along < target) {
        const strength = Math.min(mass * (target - along) * this.push.responsiveness, this.push.maxForce * dt);
        physics.impulse(bodyId, scale(into, strength), point);
      }
      // Contact cancels the player's speed each tick. Matching the body keeps the push smooth.
      const follow = Math.min(Math.max(along, 0), target);
      const own = dot(motion.velocity, into);
      if (motion.ground && own < follow) motion.velocity = add(motion.velocity, scale(into, follow - own));
      this.state.pushing++;
    }
  }

  /** Enter and exit events for trigger volumes the player's hull overlaps. */
  private updateOccupancy(): void {
    const { position, halfExtents } = this.deps.controller.motion;
    const physics = this.deps.physics();
    const player = this.deps.playerEntity();
    const now = new Set(physics.overlappingTriggers(vec3(position.x, position.y + halfExtents.y, position.z), halfExtents));
    for (const id of now) if (!this.inside.has(id)) physics.reportOccupancy(id, player, true);
    for (const id of this.inside) if (!now.has(id) && physics.has(id)) physics.reportOccupancy(id, player, false);
    this.inside = now;
  }
}

/** The middle of the patch where a box and a collider meet, seen from above. */
function contactPatch({ collider, normal }: BoxContact, center: ReadonlyVec3, half: ReadonlyVec3): Vec3 {
  const outward = normalize(vec3(normal.x, 0, normal.z));
  const side = vec3(-outward.z, 0, outward.x);
  /** The feature furthest along a direction, as a range measured sideways. */
  const feature = (points: readonly ReadonlyVec3[], direction: ReadonlyVec3) => {
    const furthest = Math.max(...points.map((p) => dot(p, direction)));
    const across = points.filter((p) => dot(p, direction) > furthest - 0.02).map((p) => dot(p, side));
    return { furthest, min: Math.min(...across), max: Math.max(...across) };
  };
  const hull = [-1, 1].flatMap((x) => [-1, 1].map((z) => vec3(center.x + x * half.x, center.y, center.z + z * half.z)));
  const body = feature(collider.shape.vertices, outward);
  const player = feature(hull, scale(outward, -1));
  const low = Math.max(body.min, player.min);
  const high = Math.min(body.max, player.max);
  // Features that only just miss each other meet at the nearer end of the body's.
  const across = low <= high ? (low + high) / 2 : player.min > body.max ? body.max : body.min;
  return add(scale(outward, body.furthest), scale(side, across));
}
