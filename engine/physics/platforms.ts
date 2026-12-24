/**
 * Kinematic mechanisms: lifts, moving platforms, turntables and anything else
 * that travels, turns, or does both.
 *
 * A platform is a kinematic body given a new target each tick. Because the body
 * itself moves, it pushes loose bodies and carries characters without either
 * needing to know that it is a platform. Animating only a mesh does neither.
 */
import { lengthOf, lerpVec3, sub, vec3, type Vec3 } from '../core/math';
import { quatFromAxisAngle, quatMultiply, quatNormalize, type Quat } from '../core/quaternion';
import { Signal } from '../core/Signal';
import type { System } from '../core/System';
import type { PhysicsEvent, PhysicsWorld } from './PhysicsWorld';
import type { Pose } from './backend/types';

export interface PlatformOptions {
  /** Waypoints for the body's origin, in order. Omit for a platform that only turns. */
  path?: readonly Vec3[];
  /** Metres per second between waypoints. */
  speed?: number;
  /** Seconds to wait at each waypoint. */
  dwell?: number;
  /** 'loop' returns to the first point; 'pingpong' reverses. */
  mode?: 'loop' | 'pingpong';
  /** Radians per second about `axis`. Positive turns right, seen from above. */
  spin?: number;
  /** Axis of `spin`, through the body's origin. Defaults to straight up. */
  axis?: Vec3;
  /** Seconds to reach full speed, and to stop again. 0 is immediate. */
  ramp?: number;
  /** Whether the platform moves before anything activates it. */
  startsActive?: boolean;
}

const UP: Vec3 = { x: 0, y: 1, z: 0 };

export class PlatformHandle {
  /** Index of the waypoint the body last reached. */
  private index = 0;
  private direction = 1;
  /** Distance travelled along the current leg. */
  private progress = 0;
  private waiting = 0;
  private active: boolean;
  /** Share of full speed, from 0 to 1. */
  private throttle: number;
  readonly path: readonly Vec3[];
  position: Vec3;
  rotation: Quat;
  /** Radians per second at full speed. May be changed while moving. */
  spin: number;

  constructor(
    readonly bodyId: number,
    private readonly options: PlatformOptions,
    start: Pose,
  ) {
    this.path = (options.path ?? []).map((p) => vec3(p.x, p.y, p.z));
    this.active = options.startsActive ?? true;
    this.throttle = this.active && !options.ramp ? 1 : 0;
    this.position = this.path.length ? { ...this.path[0] } : { ...start.position };
    this.rotation = { ...start.rotation };
    this.spin = options.spin ?? 0;
  }

  get isActive(): boolean {
    return this.active;
  }

  activate(): void {
    this.active = true;
  }

  /** Stops the platform, gradually when it has a ramp. */
  deactivate(): void {
    this.active = false;
  }

  /** Moves one tick along. Returns null when nothing moved, or whether a waypoint was reached. */
  advance(dt: number): { arrived: boolean } | null {
    const { ramp = 0 } = this.options;
    const change = ramp > 0 ? dt / ramp : 1;
    this.throttle = this.active ? Math.min(1, this.throttle + change) : Math.max(0, this.throttle - change);
    if (this.throttle === 0) return null;

    if (this.spin !== 0) {
      const turn = quatFromAxisAngle(this.options.axis ?? UP, this.spin * this.throttle * dt);
      this.rotation = quatNormalize(quatMultiply(turn, this.rotation));
    }
    return { arrived: this.path.length > 1 && this.travel(dt) };
  }

  private travel(dt: number): boolean {
    if (this.waiting > 0) {
      this.waiting = Math.max(0, this.waiting - dt);
      return false;
    }
    const { dwell = 0 } = this.options;
    let budget = (this.options.speed ?? 0) * this.throttle * dt;
    let arrived = false;
    for (let guard = 0; guard < 8 && budget > 1e-9; guard++) {
      const from = this.path[this.index];
      const target = this.targetIndex();
      const length = lengthOf(sub(this.path[target], from));
      if (budget < length - this.progress) {
        this.progress += budget;
        this.position = lerpVec3(from, this.path[target], this.progress / length);
        break;
      }
      budget = dwell > 0 ? 0 : budget - (length - this.progress);
      this.progress = 0;
      this.index = target;
      this.waiting = dwell;
      this.position = { ...this.path[target] };
      arrived = true;
    }
    return arrived;
  }

  /** The waypoint the body is heading for. */
  private targetIndex(): number {
    const { length } = this.path;
    if (this.options.mode === 'loop') return (this.index + 1) % length;
    const next = this.index + this.direction;
    if (next < 0 || next >= length) this.direction *= -1;
    return this.index + this.direction;
  }
}

/** What platforms need from the physics service. */
interface PhysicsAccess {
  readonly world: PhysicsWorld;
}

export class MovingPlatforms implements System {
  readonly id = 'platforms';
  readonly requires = ['physics'];
  /** A platform reached one of its waypoints. */
  readonly onArrived = new Signal<PlatformHandle>();
  private readonly handles: PlatformHandle[] = [];

  constructor(private readonly physics: () => PhysicsAccess) {}

  /** Makes a kinematic body travel, turn or both. The body must already exist. */
  attach(bodyId: number, options: PlatformOptions): PlatformHandle {
    const { world } = this.physics();
    if (world.motionOf(bodyId) !== 'kinematic') {
      throw new Error(`Platform body ${bodyId} must be kinematic`);
    }
    if (options.path && options.path.length < 2) throw new Error('A platform path needs at least two waypoints');
    if (options.path && !(options.speed! > 0)) throw new Error('A platform with a path needs a positive speed');
    if (!options.path && !options.spin) throw new Error('A platform needs a path, a spin, or both');
    const handle = new PlatformHandle(bodyId, options, world.poseOf(bodyId));
    this.handles.push(handle);
    return handle;
  }

  detach(handle: PlatformHandle): void {
    const index = this.handles.indexOf(handle);
    if (index >= 0) this.handles.splice(index, 1);
  }

  get platforms(): readonly PlatformHandle[] {
    return this.handles;
  }

  fixedUpdate(dt: number): void {
    const { world } = this.physics();
    for (const handle of this.handles) {
      if (!world.has(handle.bodyId)) continue;
      const moved = handle.advance(dt);
      if (!moved) continue;
      world.setTarget(handle.bodyId, { position: handle.position, rotation: handle.rotation });
      if (moved.arrived) this.onArrived.emit(handle);
    }
  }

  dispose(): void {
    this.handles.length = 0;
    this.onArrived.clear();
  }
}

/**
 * Connects a trigger to a platform. The first occupant to enter activates it. With
 * `deactivateOnExit`, the last one to leave stops it. The platform's own body never
 * counts, so a pad may cover the platform itself.
 */
export function linkTrigger(
  physics: PhysicsAccess,
  triggerBodyId: number,
  platform: PlatformHandle,
  options: { deactivateOnExit?: boolean } = {},
): () => void {
  const inside = new Set<string>();
  return physics.world.onEvent.subscribe((event: PhysicsEvent) => {
    const isA = event.bodyA === triggerBodyId;
    if (!isA && event.bodyB !== triggerBodyId) return;
    const other = isA ? event.bodyB : event.bodyA;
    if (other === platform.bodyId) return;
    const occupant = `${other}:${isA ? event.entityB : event.entityA}`;
    if (event.kind === 'trigger-enter') {
      inside.add(occupant);
      platform.activate();
    } else if (event.kind === 'trigger-exit') {
      inside.delete(occupant);
      if (options.deactivateOnExit && inside.size === 0) platform.deactivate();
    }
  });
}
