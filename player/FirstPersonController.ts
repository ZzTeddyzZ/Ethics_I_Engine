import { EngineError } from '../core/errors';
import { clone, lengthOf, scale, vec3, type ReadonlyVec3, type Vec3 } from '../core/math';
import {
  CollisionLayer,
  findWayOut,
  recoverOverlap,
  resolveOverlap,
  slideMove,
  type Collider,
  type ColliderId,
  type CollisionWorld,
  type KinematicBody,
  type Recovery,
} from '../physics';
import { resolveMovement, type MovementConfig } from './MovementConfig';
import type {
  MoveCommand,
  MoveEvents,
  MovementMode,
  MovementModifier,
  PlayerMotion,
} from './MovementMode';
import { hullFits, hullHalfExtents, setCrouched } from './stance';
import { SupportTracker, type SurfaceMotionProvider } from './support';
import { WalkMode, moveSettings } from './WalkMode';

/** Fastest that overlaps are resolved, in m/s. A deep one takes several ticks. */
const RECOVERY_SPEED = 6;
/** Farthest a pinned body may be led sideways to a free place, in metres. */
const WAY_OUT_LIMIT = 2.5;
/** A surface that seems to move faster than this has been teleported, and carries nothing. */
const MAX_CARRY_SPEED = 60;

/**
 * Simulates one first-person body from a stream of commands.
 *
 * Contains no input, camera or rendering code. Behaviour is extended by
 * registering modes and modifiers rather than by editing this class.
 */
export class FirstPersonController {
  readonly motion: PlayerMotion;
  private baseConfig: MovementConfig;
  private readonly modes = new Map<string, MovementMode>();
  private readonly modifiers = new Map<string, MovementModifier>();
  private mode: MovementMode;
  private safePosition = vec3();
  private readonly support = new SupportTracker();
  /** Distance recovery may still move the body this tick. */
  private recoveryLeft = 0;

  constructor(
    private readonly world: CollisionWorld,
    config: Partial<MovementConfig> = {},
    /** Collision layers that block this body. */
    readonly mask: number = CollisionLayer.All,
  ) {
    this.baseConfig = resolveMovement(config);
    this.motion = {
      position: vec3(),
      velocity: vec3(),
      halfExtents: this.hullExtents(),
      ground: null,
      airTime: 0,
      coyoteRemaining: 0,
      jumpBufferRemaining: 0,
      crouched: false,
      sprinting: false,
      gaitOffset: 0,
      slideTime: null,
      slideCooldownRemaining: 0,
      justLanded: false,
    };
    this.mode = new WalkMode();
    this.registerMode(this.mode);
  }

  get config(): Readonly<MovementConfig> {
    return this.baseConfig;
  }

  /** Applies tuning changes immediately. Hull changes assume there is room. */
  configure(changes: Partial<MovementConfig>): void {
    this.baseConfig = resolveMovement({ ...this.baseConfig, ...changes });
    this.motion.halfExtents = hullHalfExtents(this.baseConfig, this.motion.crouched);
  }

  get modeId(): string {
    return this.mode.id;
  }

  /** Adds a mode, replacing any inactive mode with the same id. */
  registerMode(mode: MovementMode): void {
    this.modes.set(mode.id, mode);
  }

  setMode(id: string): void {
    if (id === this.mode.id) return;
    const next = this.modes.get(id);
    if (!next) throw new EngineError('invalid-config', `Unknown movement mode "${id}"`);
    this.mode.exit?.(this.motion);
    this.mode = next;
    this.support.release();
    // Walking abilities never carry over into another mode.
    this.resetAbilities();
    next.enter?.(this.motion);
    // A mode without collision may have left the body inside a wall.
    if (id === WalkMode.id && !this.settle()) {
      this.motion.position = clone(this.safePosition);
      this.settle();
    }
  }

  /** Modifiers run in the order they were first added. */
  setModifier(id: string, modifier: MovementModifier): void {
    this.modifiers.set(id, modifier);
  }

  removeModifier(id: string): boolean {
    return this.modifiers.delete(id);
  }

  /** False while a mode that passes through geometry is active. */
  get collides(): boolean {
    return this.mode.collides ?? true;
  }

  /** Tells the controller how surfaces move, so that it can ride on them. */
  setSurfaceMotion(provider: SurfaceMotionProvider | null): void {
    this.support.provider = provider;
    this.support.release();
  }

  /** World velocity of the surface being stood on. Zero on still ground and in the air. */
  get surfaceVelocity(): ReadonlyVec3 {
    return this.support.velocity;
  }

  /**
   * Moves the body with the surface it stands on. Call once per tick, after
   * surfaces have moved. The body keeps its place on the surface, and its own
   * velocity and view are untouched.
   */
  followSupport(dt: number): void {
    const { motion } = this;
    if (!motion.ground || !this.collides) return;
    const { collider } = motion.ground;
    const carried = this.support.advance(collider, motion.position);
    if (!carried) return;
    if (lengthOf(carried) > MAX_CARRY_SPEED * dt) {
      this.support.release();
      return;
    }
    this.displace(carried, dt, collider.id);
  }

  /**
   * Frees the body from anything that has moved into it, by a limited distance.
   * `soft` marks colliders that can be pushed aside instead. May be called several
   * times per tick; the calls share one allowance.
   */
  recover(soft?: (collider: Collider) => boolean): Recovery {
    const { world, motion, mask } = this;
    if (!this.collides) return { moved: vec3(), free: true, pinned: [] };
    const settle = (): Recovery => {
      const result = recoverOverlap(world, motion, { mask, soft, maxDistance: this.recoveryLeft });
      this.recoveryLeft = Math.max(0, this.recoveryLeft - lengthOf(result.moved));
      return result;
    };
    const recovery = settle();
    const firm = recovery.pinned.filter(({ collider }) => !soft?.(collider));
    if (firm.length === 0) return recovery;

    // Pressed from above, as by a descending lift: duck before anything else.
    if (!motion.crouched && firm.some(({ normal }) => normal.y < -0.7)) {
      setCrouched(motion, this.baseConfig, true);
      return settle();
    }
    const way = findWayOut(world, motion, recovery.pinned, WAY_OUT_LIMIT, mask);
    if (way) {
      const step = scale(way, Math.min(1, this.recoveryLeft / lengthOf(way)));
      this.recoveryLeft = Math.max(0, this.recoveryLeft - lengthOf(step));
      motion.position = vec3(motion.position.x + step.x, motion.position.y + step.y, motion.position.z + step.z);
    }
    return recovery;
  }

  /** Places the body at rest. `position` is the centre of its feet. */
  teleport(position: ReadonlyVec3): void {
    const { motion } = this;
    motion.position = clone(position);
    motion.velocity = vec3();
    motion.ground = null;
    motion.airTime = 0;
    motion.coyoteRemaining = 0;
    motion.jumpBufferRemaining = 0;
    this.support.release();
    this.resetAbilities();
    this.settle();
    this.safePosition = clone(motion.position);
  }

  tick(command: Readonly<MoveCommand>, dt: number): MoveEvents {
    const config = { ...this.baseConfig };
    for (const modifier of this.modifiers.values()) modifier(config, this.motion, command);

    const events: MoveEvents = { jumped: false, landedSpeed: null, stepped: 0, slideStarted: false };
    this.recoveryLeft = RECOVERY_SPEED * dt;
    this.recover();
    const { motion, world, mask } = this;
    this.mode.tick({ motion, command, config, world, dt, events, mask });
    this.exchangeMomentum(config, dt);
    if (this.motion.ground) this.safePosition = clone(this.motion.position);
    return events;
  }

  /**
   * Velocity on the ground is measured relative to the surface. When the surface
   * changes, the difference between old and new is handed over, so that a jump
   * from a moving platform keeps its speed and a landing on one is not a jolt.
   */
  private exchangeMomentum(config: Readonly<MovementConfig>, dt: number): void {
    const { motion, support } = this;
    const before = clone(support.velocity);
    const heldBefore = support.colliderId;
    support.hold(motion.ground?.collider ?? null, motion.position);
    if (support.colliderId === heldBefore) return;

    const after = support.velocity;
    motion.velocity.x += (before.x - after.x) * config.platformMomentum;
    motion.velocity.z += (before.z - after.z) * config.platformMomentum;
    if (motion.ground) return;
    motion.velocity.y += before.y * config.platformLift;
    // The surface moves on this tick without the body, which must not fall behind.
    this.displace(
      vec3(before.x * config.platformMomentum * dt, before.y * config.platformLift * dt, before.z * config.platformMomentum * dt),
      dt,
      heldBefore,
    );
  }

  /** Moves the body by an offset, sliding along anything in the way. */
  private displace(offset: Vec3, dt: number, ignore: ColliderId | null): void {
    const { motion, world, mask } = this;
    const mover: KinematicBody = {
      position: clone(motion.position),
      velocity: scale(offset, 1 / dt),
      halfExtents: motion.halfExtents,
    };
    const settings = moveSettings(this.baseConfig, mask);
    slideMove(world, mover, dt, { ...settings, ignore: new Set(ignore === null ? [] : [ignore]) }, null);
    motion.position = mover.position;
  }

  private hullExtents(): ReturnType<typeof vec3> {
    return hullHalfExtents(this.baseConfig, false);
  }

  private resetAbilities(): void {
    const { motion } = this;
    motion.sprinting = false;
    motion.gaitOffset = 0;
    motion.slideTime = null;
    motion.slideCooldownRemaining = 0;
    motion.justLanded = false;
    setCrouched(motion, this.baseConfig, false);
  }

  /** Stands if possible, crouches under low ceilings, and leaves solids. */
  private settle(): boolean {
    const { world, motion, baseConfig, mask } = this;
    const crouch =
      !hullFits(world, motion, baseConfig, false, mask) &&
      hullFits(world, motion, baseConfig, true, mask);
    setCrouched(motion, baseConfig, crouch);
    return resolveOverlap(world, motion, mask);
  }
}
