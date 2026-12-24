import { boxShape, transformShape, type ConvexShape } from '../core/ConvexShape';
import { clamp, clone, degToRad, lerpVec3, vec3, type ReadonlyVec3 } from '../core/math';
import { Signal } from '../core/Signal';
import type { FrameInfo, System } from '../core/System';
import type { Entity, EntityManager } from '../entities';
import { ColliderRef, Hull, Transform } from '../entities';
import type { InputSystem } from '../input';
import { CollisionLayer, type ColliderId, type CollisionWorld } from '../physics';
import type { CameraPose } from '../rendering/CameraPose';
import { FirstPersonController } from './FirstPersonController';
import type { MovementConfig } from './MovementConfig';
import { IDLE_COMMAND, type MoveCommand, type MoveEvents } from './MovementMode';
import { NoclipMode } from './NoclipMode';

/** Action ids read by the player system. Bind them, or replace the system. */
export const PlayerAction = {
  Forward: 'move.forward',
  Back: 'move.back',
  Left: 'move.left',
  Right: 'move.right',
  Jump: 'move.jump',
  Sprint: 'move.sprint',
  Crouch: 'move.crouch',
  /** Extra control for modes with vertical movement. Crouch also descends. */
  Descend: 'move.descend',
} as const;

export interface PlayerDependencies {
  input: InputSystem;
  collision: CollisionWorld;
  entities: EntityManager;
}

const MAX_PITCH = degToRad(89);
/** Rate at which the camera catches up after a step, per second. */
const STEP_SMOOTHING = 14;
/** Rate at which the eye moves between standing and crouching, per second. */
const STANCE_SMOOTHING = 16;

/**
 * Connects input, the movement controller and the camera for a local player.
 *
 * View angles follow the mouse every frame; position advances every tick and is
 * interpolated for display. Aiming therefore never waits for the simulation.
 */
export class PlayerSystem implements System {
  readonly id = 'player';
  readonly requires = ['input'];
  readonly onMove = new Signal<MoveEvents>();
  readonly onTeleported = new Signal<ReadonlyVec3>();
  readonly controller: FirstPersonController;
  readonly entity: Entity;
  /** Pose the camera should use for the current frame. */
  readonly view: CameraPose = { position: vec3(), yaw: 0, pitch: 0 };

  readonly colliderId: ColliderId;
  /** The command the player issued on the last tick, before collisions. */
  lastCommand: MoveCommand = { ...IDLE_COMMAND };
  private yaw = 0;
  private pitch = 0;
  private previousPosition = vec3();
  private stepOffset = 0;
  private eye = 0;
  private punch = { pitch: 0, yaw: 0, recovery: 10 };

  constructor(
    private readonly dependencies: PlayerDependencies,
    movement: Partial<MovementConfig> = {},
  ) {
    this.controller = new FirstPersonController(
      dependencies.collision,
      movement,
      CollisionLayer.All & ~CollisionLayer.Player,
    );
    this.controller.registerMode(new NoclipMode());
    this.eye = this.eyeTarget;
    this.entity = dependencies.entities.create('player', ['player']);
    this.entity.set(Transform, { position: vec3(), yaw: 0 });
    // Lets attacks and senses find the player like any other body.
    this.colliderId = dependencies.collision.add(this.hullShape(), {
      name: 'player',
      layer: CollisionLayer.Player,
      entityId: this.entity.id,
    });
    this.entity.set(ColliderRef, { colliderId: this.colliderId });
  }

  get position(): ReadonlyVec3 {
    return this.controller.motion.position;
  }

  get angles(): { readonly yaw: number; readonly pitch: number } {
    return { yaw: this.yaw, pitch: this.pitch };
  }

  /** Where shots and interactions start, and where they point, including recoil. */
  aim(): { origin: ReadonlyVec3; yaw: number; pitch: number } {
    const { x, y, z } = this.position;
    return {
      origin: vec3(x, y + this.eyeTarget, z),
      yaw: this.yaw + this.punch.yaw,
      pitch: clamp(this.pitch + this.punch.pitch, -MAX_PITCH, MAX_PITCH),
    };
  }

  /** Temporarily displaces the view, as recoil does. Angles in radians. */
  kick(pitch: number, yaw: number, recovery = 10): void {
    this.punch = { pitch: this.punch.pitch + pitch, yaw: this.punch.yaw + yaw, recovery };
  }

  teleport(position: ReadonlyVec3, yaw = this.yaw, pitch = 0): void {
    this.controller.teleport(position);
    this.previousPosition = clone(this.position);
    this.stepOffset = 0;
    this.eye = this.eyeTarget;
    this.punch = { pitch: 0, yaw: 0, recovery: 10 };
    this.setAngles(yaw, pitch);
    this.sync();
    this.onTeleported.emit(this.position);
  }

  setAngles(yaw: number, pitch: number): void {
    this.yaw = yaw % (Math.PI * 2);
    this.pitch = clamp(pitch, -MAX_PITCH, MAX_PITCH);
  }

  beginFrame({ paused }: Pick<FrameInfo, 'paused'>): void {
    const look = this.dependencies.input.consumeLook();
    if (!paused) this.setAngles(this.yaw + look.yaw, this.pitch + look.pitch);
  }

  fixedUpdate(dt: number): void {
    this.previousPosition = clone(this.position);
    const decay = Math.exp(-this.punch.recovery * dt);
    this.punch.pitch *= decay;
    this.punch.yaw *= decay;
    const command = this.readCommand();
    this.lastCommand = command;
    const events = this.controller.tick(command, dt);
    // The step is shown entirely through stepOffset, so interpolation must not repeat it.
    this.previousPosition.y += events.stepped;
    this.stepOffset += events.stepped;
    this.sync();
    if (events.jumped || events.slideStarted || events.landedSpeed !== null || events.stepped !== 0) this.onMove.emit(events);
  }

  update({ alpha, delta }: FrameInfo): void {
    // Steps move the body at once; easing the eye afterwards hides the jolt.
    this.stepOffset *= Math.exp(-STEP_SMOOTHING * delta);
    const feet = lerpVec3(this.previousPosition, this.position, alpha);
    this.eye += (this.eyeTarget - this.eye) * (1 - Math.exp(-STANCE_SMOOTHING * delta));
    this.view.position = vec3(feet.x, feet.y + this.eye - this.stepOffset, feet.z);
    this.view.yaw = this.yaw + this.punch.yaw;
    this.view.pitch = clamp(this.pitch + this.punch.pitch, -MAX_PITCH, MAX_PITCH);
  }

  dispose(): void {
    this.dependencies.collision.remove(this.colliderId);
    this.dependencies.entities.destroy(this.entity.id);
    this.onMove.clear();
    this.onTeleported.clear();
  }

  private get eyeTarget(): number {
    const { config, motion } = this.controller;
    return motion.crouched ? config.crouchEyeHeight : config.eyeHeight;
  }

  private readCommand(): MoveCommand {
    const { input } = this.dependencies;
    const jumpHeld = input.isDown(PlayerAction.Jump);
    const crouchHeld = input.isDown(PlayerAction.Crouch);
    const descend = crouchHeld || input.isDown(PlayerAction.Descend);
    return {
      forward: input.axis(PlayerAction.Back, PlayerAction.Forward),
      right: input.axis(PlayerAction.Left, PlayerAction.Right),
      up: Number(jumpHeld) - Number(descend),
      jumpPressed: input.wasPressed(PlayerAction.Jump),
      jumpHeld,
      yaw: this.yaw,
      pitch: this.pitch,
      sprintHeld: input.isDown(PlayerAction.Sprint),
      crouchHeld,
      crouchPressed: input.wasPressed(PlayerAction.Crouch),
    };
  }

  /** Publishes the body's position, after anything has moved it. */
  sync(): void {
    this.entity.set(Transform, { position: clone(this.position), yaw: this.yaw });
    this.entity.set(Hull, { halfExtents: clone(this.controller.motion.halfExtents) });
    this.dependencies.collision.update(this.colliderId, this.hullShape());
  }

  private hullShape(): ConvexShape {
    const { x, y, z } = this.controller.motion.halfExtents;
    return transformShape(boxShape(vec3(x * 2, y * 2, z * 2)), this.position);
  }
}
